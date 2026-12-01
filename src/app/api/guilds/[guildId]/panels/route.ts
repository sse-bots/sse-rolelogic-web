import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import {
  fetchBotGuildIdSet,
  fetchGuildDiscordContext,
  verifyGuildAccess,
} from "@/lib/discord";
import { enqueueBotSyncJob, getRoleLogicCollections } from "@/lib/mongodb";
import {
  channelIsUsable,
  mapPanelDoc,
  optionSchema,
  validatePanel,
} from "@/lib/panels";
import { PLAIN_DESCRIPTION_LIMIT } from "@/lib/panel-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const createPanelSchema = z.object({
  channelId: z.string().trim().regex(/^\d{15,22}$/, "Select a Discord channel."),
  title: z.string().trim().min(1, "Panel title is required.").max(256, "Title can be at most 256 characters."),
  description: z.string().trim().min(1, "Panel description is required.").max(3000, "Description can be at most 3,000 characters."),
  mode: z.enum(["reaction", "buttons", "dropdown"]),
  messageType: z.enum(["embed", "plain"]).optional().default("embed"),
  options: z.array(optionSchema).max(25).optional().default([]),
});

const patchPanelSchema = z.object({
  panelId: z.string().trim().min(1),
  action: z.enum(["update", "duplicate"]).optional().default("update"),
  targetChannelId: z.string().trim().regex(/^\d{15,22}$/).optional(),
  title: z.string().trim().min(1, "Panel title is required.").max(256).optional(),
  description: z.string().trim().min(1, "Panel description is required.").max(3000).optional(),
  messageType: z.enum(["embed", "plain"]).optional(),
  options: z.array(optionSchema).max(25).optional(),
});

type Ctx = { params: Promise<{ guildId: string }> };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/**
 * GET — everything the Create/Edit pages need in one light request:
 * live roles, channels, bot permissions and the panel(s).
 * `?panelId=...` additionally returns that single panel as `panel`.
 */
export async function GET(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const botGuilds = await fetchBotGuildIdSet();
  if (!botGuilds.has(guildId)) {
    return fail("SSE RoleLogic isn't in this server yet. Invite the bot first.", 404);
  }

  const panelId = (new URL(req.url).searchParams.get("panelId") || "").trim();
  const { panels } = await getRoleLogicCollections();

  const [discordCtx, docs] = await Promise.all([
    fetchGuildDiscordContext(guildId),
    panelId
      ? panels.find({ guild_id: guildId, panel_id: panelId }).limit(1).toArray()
      : panels.find({ guild_id: guildId }).sort({ created_at: 1 }).toArray(),
  ]);

  if (panelId && docs.length === 0) return fail("Panel not found.", 404);
  if (discordCtx.roles.length === 0) {
    return fail(
      "Couldn't read this server's roles from Discord. Check the bot is in the server and try again.",
      502
    );
  }

  const mapped = docs.map((d) => mapPanelDoc(d, guildId));
  return NextResponse.json(
    {
      guild: discordCtx.guild || { id: guildId, name: access.guildName, iconUrl: null },
      roles: discordCtx.roles,
      channels: discordCtx.channels,
      botCheck: discordCtx.botCheck,
      panels: mapped,
      panel: panelId ? mapped[0] : null,
    },
    { headers: NO_STORE }
  );
}

export async function POST(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = createPanelSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid panel data.", 400);
  }
  const d = parsed.data;

  // Validate against the REAL server so a crafted request can't post into
  // another server's channel or hand out roles that don't exist here.
  const ctx = await fetchGuildDiscordContext(guildId);
  if (ctx.roles.length === 0) {
    return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
  }
  if (!channelIsUsable(d.channelId, ctx.channels)) {
    return fail("That channel isn't a text channel in this server.", 400);
  }
  const checked = validatePanel({
    mode: d.mode,
    messageType: d.messageType,
    title: d.title,
    description: d.description,
    options: d.options,
    roles: ctx.roles,
    botTopRoleName: ctx.botCheck.botTopRoleName,
  });
  if (!checked.ok) return fail(checked.error, 400);

  const panelId = crypto.randomBytes(6).toString("hex");
  const now = new Date();
  const { panels } = await getRoleLogicCollections();

  // Unique pending placeholder avoids a clash on the (guild_id, message_id) index
  await panels.insertOne({
    panel_id: panelId,
    guild_id: guildId,
    channel_id: d.channelId,
    message_id: `pending_${panelId}`,
    title: d.title,
    description: d.description,
    mode: d.mode,
    message_type: d.messageType,
    options: checked.value,
    created_by: sess.user.discordId || sess.user.sub,
    created_at: now,
    updated_at: now,
  });

  const syncJobId = await enqueueBotSyncJob({
    guildId,
    action: "panel_create",
    panelId,
    channelId: d.channelId,
    requestedBy: sess.user.discordId || sess.user.sub,
  });

  return NextResponse.json({ ok: true, panelId, syncJobId }, { status: 201, headers: NO_STORE });
}

export async function PATCH(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = patchPanelSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid panel update.", 400);
  }

  const d = parsed.data;
  const { panels } = await getRoleLogicCollections();
  const existing = await panels.findOne({ guild_id: guildId, panel_id: d.panelId });
  if (!existing) return fail("Panel not found.", 404);

  const requestedBy = sess.user.discordId || sess.user.sub;

  if (d.action === "duplicate") {
    const ctx = await fetchGuildDiscordContext(guildId);
    const targetCh = d.targetChannelId || String(existing.channel_id);
    if (ctx.channels.length > 0 && !channelIsUsable(targetCh, ctx.channels)) {
      return fail("That channel isn't a text channel in this server.", 400);
    }
    const newPanelId = crypto.randomBytes(6).toString("hex");
    const now = new Date();
    await panels.insertOne({
      panel_id: newPanelId,
      guild_id: guildId,
      channel_id: targetCh,
      message_id: `pending_${newPanelId}`,
      title: `${String(existing.title || "Panel").slice(0, 240)} (Copy)`,
      description: String(existing.description || ""),
      mode: existing.mode || "buttons",
      message_type: existing.message_type || "embed",
      options: Array.isArray(existing.options) ? existing.options : [],
      created_by: requestedBy,
      created_at: now,
      updated_at: now,
    });
    const syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_create",
      panelId: newPanelId,
      channelId: targetCh,
      requestedBy,
    });
    return NextResponse.json({ ok: true, panelId: newPanelId, syncJobId }, { headers: NO_STORE });
  }

  const mode: "reaction" | "buttons" | "dropdown" =
    existing.mode === "reaction" || existing.mode === "dropdown"
      ? existing.mode
      : "buttons";
  const nextMessageType: "embed" | "plain" =
    d.messageType ?? (existing.message_type === "plain" ? "plain" : "embed");
  const nextTitle = d.title ?? String(existing.title || "");
  const nextDescription = d.description ?? String(existing.description || "");

  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (d.title !== undefined) updates.title = d.title;
  if (d.description !== undefined) updates.description = d.description;
  if (d.messageType !== undefined) updates.message_type = d.messageType;

  // Re-validate whenever anything that affects the rendered message changes.
  if (d.options !== undefined) {
    const ctx = await fetchGuildDiscordContext(guildId);
    if (ctx.roles.length === 0) {
      return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
    }
    const checked = validatePanel({
      mode,
      messageType: nextMessageType,
      title: nextTitle,
      description: nextDescription,
      options: d.options,
      roles: ctx.roles,
      botTopRoleName: ctx.botCheck.botTopRoleName,
    });
    if (!checked.ok) return fail(checked.error, 400);
    updates.options = checked.value;
  } else if (
    nextMessageType === "plain" &&
    nextDescription.length > PLAIN_DESCRIPTION_LIMIT
  ) {
    return fail(
      `Plain messages show only the first ${PLAIN_DESCRIPTION_LIMIT} characters of the description.`,
      400
    );
  }

  await panels.updateOne({ guild_id: guildId, panel_id: d.panelId }, { $set: updates });

  const syncJobId = await enqueueBotSyncJob({
    guildId,
    action: "panel_refresh",
    panelId: d.panelId,
    channelId: String(existing.channel_id || ""),
    requestedBy,
  });

  return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
}

export async function DELETE(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const panelId = (new URL(req.url).searchParams.get("panelId") || "").trim();
  if (!panelId) return fail("panelId is required.", 400);

  const { panels, panelAssignments } = await getRoleLogicCollections();
  const removed = await panels.findOneAndDelete({
    guild_id: guildId,
    panel_id: panelId,
  });
  if (!removed) return fail("Panel not found (it may already be deleted).", 404);
  await panelAssignments.deleteMany({ guild_id: guildId, panel_id: panelId });

  let syncJobId: string | null = null;
  if (removed.message_id && !String(removed.message_id).startsWith("pending")) {
    syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_delete",
      panelId,
      channelId: String(removed.channel_id || ""),
      messageId: String(removed.message_id || ""),
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  }

  return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
}
