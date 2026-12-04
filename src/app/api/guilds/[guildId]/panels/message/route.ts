import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import {
  fetchBotGuildIdSet,
  fetchDiscordMessage,
  fetchGuildDiscordContext,
  verifyGuildAccess,
} from "@/lib/discord";
import { getRoleLogicCollections } from "@/lib/mongodb";
import { parseMessageLink } from "@/lib/panel-rules";

// @route-desc: Look up an existing Discord message so reaction roles can be attached to it.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/**
 * GET ?link=<message link>   or   ?channelId=…&messageId=…
 * Returns what the dashboard needs to confirm "this is the message": who sent it,
 * a short preview, and whether buttons/dropdowns can be added (only to messages the
 * bot sent). Only text/announcement channels of THIS server are accepted.
 */
export async function GET(req: Request, context: { params: Promise<{ guildId: string }> }) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const botGuilds = await fetchBotGuildIdSet();
  if (!botGuilds.has(guildId)) {
    return fail("SSE RoleLogic isn't in this server yet. Invite the bot first.", 404);
  }

  const q = new URL(req.url).searchParams;
  const link = (q.get("link") || "").trim();
  let channelId = (q.get("channelId") || "").trim();
  let messageId = (q.get("messageId") || "").trim();

  if (link) {
    const parsed = parseMessageLink(link);
    if (!parsed) {
      return fail("That doesn't look like a Discord message link. Right-click the message → Copy Message Link.", 400);
    }
    if (parsed.guildId !== guildId) return fail("That message link is from a different server.", 400);
    channelId = parsed.channelId;
    messageId = parsed.messageId;
  }
  if (!/^\d{15,22}$/.test(channelId) || !/^\d{15,22}$/.test(messageId)) {
    return fail("Paste a message link, or provide a channel and message ID.", 400);
  }

  const ctx = await fetchGuildDiscordContext(guildId);
  const channel = ctx.channels.find((c) => c.id === channelId);
  if (!channel) {
    return fail("That message isn't in a regular text or announcement channel of this server.", 400);
  }

  const info = await fetchDiscordMessage(channelId, messageId);
  if (!info) {
    return fail(
      "I couldn't find or read that message. Check the link and that the bot can view and read history in that channel.",
      404
    );
  }

  const { panels } = await getRoleLogicCollections();
  const taken = await panels.findOne({ guild_id: guildId, message_id: messageId });

  return NextResponse.json(
    {
      message: info,
      channelName: channel.name,
      alreadyPanelId: taken ? String(taken.panel_id) : null,
    },
    { headers: NO_STORE }
  );
}
