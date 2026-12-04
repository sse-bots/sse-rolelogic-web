import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import {
  fetchBotGuildIdSet,
  fetchDiscordMessage,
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
import { MAX_OPTIONS, PLAIN_DESCRIPTION_LIMIT } from "@/lib/panel-rules";

// @route-desc: Read, create, edit, send, resend, pause and delete reaction role panels.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const snowflake = z.string().trim().regex(/^\d{15,22}$/, "Invalid Discord ID.");

const createPanelSchema = z.object({
  /** Where a NEW message is posted. Ignored when `attach` is used. */
  channelId: snowflake.optional(),
  title: z.string().trim().max(256, "Title can be at most 256 characters.").optional().default(""),
  description: z.string().trim().max(3000, "Description can be at most 3,000 characters.").optional().default(""),
  mode: z.enum(["reaction", "buttons", "dropdown"]),
  messageType: z.enum(["embed", "plain"]).optional().default("embed"),
  /** Show the automatic "Default / role list" in the message. */
  showRoleList: z.boolean().optional().default(true),
  /** false = save as a draft and post later. */
  sendNow: z.boolean().optional().default(true),
  /** Add the roles to a message that already exists instead of posting a new one. */
  attach: z.object({ channelId: snowflake, messageId: snowflake }).optional(),
  options: z.array(optionSchema).max(25).optional().default([]),
});

const patchPanelSchema = z.object({
  panelId: z.string().trim().min(1),
  action: z
    .enum(["update", "duplicate", "send", "resend", "set_active", "set_active_all"])
    .optional()
    .default("update"),
  targetChannelId: snowflake.optional(),
  title: z.string().trim().min(1, "Panel title is required.").max(256).optional(),
  description: z.string().trim().min(1, "Panel description is required.").max(3000).optional(),
  messageType: z.enum(["embed", "plain"]).optional(),
  showRoleList: z.boolean().optional(),
  options: z.array(optionSchema).max(25).optional(),
  /** update on a draft: true = send it now. */
  sendNow: z.boolean().optional(),
  active: z.boolean().optional(),
  deleteOld: z.boolean().optional(),
});

type Ctx = { params: Promise<{ guildId: string }> };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

const isPending = (messageId: unknown) => String(messageId || "").startsWith("pending");

/**
 * GET — everything the Create/Edit pages need in one light request:
 * live roles, channels, server emojis, bot permissions and the panel(s).
 * `?panelId=...` additionally returns that single panel as `panel`.
 */
export async function GET(req: Request, context: Ctx) {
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
      emojis: discordCtx.emojis,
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
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = createPanelSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid panel data.", 400);
  }
  const d = parsed.data;
  const attached = Boolean(d.attach);
  const channelId = d.attach?.channelId ?? d.channelId;

  if (!channelId) return fail("Select a Discord channel.", 400);
  if (!attached) {
    if (!d.title) return fail("Panel title is required.", 400);
    if (!d.description) return fail("Panel description is required.", 400);
  }

  // Validate against the REAL server so a crafted request can't post into
  // another server's channel or hand out roles that don't exist here.
  const ctx = await fetchGuildDiscordContext(guildId);
  if (ctx.roles.length === 0) {
    return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
  }
  if (!channelIsUsable(channelId, ctx.channels)) {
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
    emojis: ctx.emojis,
    showRoleList: d.showRoleList,
    attached,
  });
  if (!checked.ok) return fail(checked.error, 400);

  const { panels } = await getRoleLogicCollections();

  // Attaching: the message must exist, be readable, and be usable for this panel type.
  if (d.attach) {
    const info = await fetchDiscordMessage(d.attach.channelId, d.attach.messageId);
    if (!info) {
      return fail(
        "I couldn't read that message. Check the link and that the bot can view and read history in that channel.",
        400
      );
    }
    if (d.mode !== "reaction" && !info.sentByThisBot) {
      return fail(
        "Buttons and dropdowns can only be added to messages the bot sent. Use emoji reactions for this message, or create a new panel.",
        400
      );
    }
    if (d.mode === "reaction") {
      const ours = new Set(checked.value.map((o) => o.emoji));
      const others = info.reactions.filter((r) => !ours.has(r));
      if (others.length + ours.size > MAX_OPTIONS.reaction) {
        return fail(
          `That message already has ${others.length} different reactions; Discord allows 20 per message in total.`,
          400
        );
      }
    }
    const taken = await panels.findOne({ guild_id: guildId, message_id: d.attach.messageId });
    if (taken) return fail("That message already has a role panel.", 409);
  }

  const panelId = crypto.randomBytes(6).toString("hex");
  const now = new Date();
  const draft = !d.sendNow;

  try {
    await panels.insertOne({
      panel_id: panelId,
      guild_id: guildId,
      channel_id: channelId,
      // Unique placeholder avoids a clash on the (guild_id, message_id) index
      message_id: d.attach ? d.attach.messageId : `pending_${panelId}`,
      title: d.title || (attached ? "Existing message" : ""),
      description: d.description,
      mode: d.mode,
      message_type: d.messageType,
      show_role_list: d.showRoleList,
      attached,
      active: true,
      draft,
      options: checked.value,
      created_by: sess.user.discordId || sess.user.sub,
      created_at: now,
      updated_at: now,
    });
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: number }).code === 11000) {
      return fail("That message already has a role panel.", 409);
    }
    throw error;
  }

  // A draft is only stored: nothing is posted until someone presses Send.
  let syncJobId: string | null = null;
  if (!draft) {
    syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_create",
      panelId,
      channelId,
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  }

  return NextResponse.json(
    { ok: true, panelId, syncJobId, draft },
    { status: 201, headers: NO_STORE }
  );
}

export async function PATCH(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = patchPanelSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid panel update.", 400);
  }

  const d = parsed.data;
  const requestedBy = sess.user.discordId || sess.user.sub;
  const { panels } = await getRoleLogicCollections();

  // ---- Pause / resume EVERY panel in the server --------------------------------
  if (d.action === "set_active_all") {
    if (d.active === undefined) return fail("`active` is required.", 400);
    const all = await panels.find({ guild_id: guildId }).toArray();
    await panels.updateMany(
      { guild_id: guildId },
      { $set: { active: d.active, updated_at: new Date() } }
    );
    let queued = 0;
    for (const p of all) {
      // Drafts and unsent panels have no Discord message to refresh yet.
      if (p.draft || isPending(p.message_id)) continue;
      await enqueueBotSyncJob({
        guildId,
        action: "panel_refresh",
        panelId: String(p.panel_id),
        channelId: String(p.channel_id || ""),
        requestedBy,
      });
      queued += 1;
    }
    return NextResponse.json({ ok: true, count: all.length, queued }, { headers: NO_STORE });
  }

  const existing = await panels.findOne({ guild_id: guildId, panel_id: d.panelId });
  if (!existing) return fail("Panel not found.", 404);
  const isDraft = Boolean(existing.draft);
  const isAttached = Boolean(existing.attached);

  // ---- Pause / resume one panel --------------------------------------------------
  if (d.action === "set_active") {
    if (d.active === undefined) return fail("`active` is required.", 400);
    await panels.updateOne(
      { guild_id: guildId, panel_id: d.panelId },
      { $set: { active: d.active, updated_at: new Date() } }
    );
    let syncJobId: string | null = null;
    if (!isDraft && !isPending(existing.message_id)) {
      syncJobId = await enqueueBotSyncJob({
        guildId,
        action: "panel_refresh",
        panelId: d.panelId,
        channelId: String(existing.channel_id || ""),
        requestedBy,
      });
    }
    return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
  }

  // ---- Send again: new message, the old one stops working ------------------------
  if (d.action === "resend") {
    if (isAttached) return fail("A panel attached to an existing message can't be sent again.", 400);
    if (isDraft) return fail("This panel is a draft. Use Send instead.", 400);
    if (isPending(existing.message_id)) {
      return fail("This panel hasn't been posted yet. Wait for the first send to finish.", 409);
    }
    const target = d.targetChannelId || String(existing.channel_id);
    const ctx = await fetchGuildDiscordContext(guildId);
    if (ctx.channels.length > 0 && !channelIsUsable(target, ctx.channels)) {
      return fail("That channel isn't a text channel in this server.", 400);
    }
    const syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_resend",
      panelId: d.panelId,
      channelId: target,
      deleteOld: d.deleteOld,
      requestedBy,
    });
    return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
  }

  // ---- Send a draft ---------------------------------------------------------------
  if (d.action === "send") {
    if (!isDraft) return fail("This panel has already been sent.", 400);
    const ctx = await fetchGuildDiscordContext(guildId);
    if (ctx.roles.length === 0) {
      return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
    }
    // Roles may have changed since the draft was saved: re-check before posting.
    const stale = validatePanel({
      mode: existing.mode,
      messageType: existing.message_type === "plain" ? "plain" : "embed",
      title: String(existing.title || ""),
      description: String(existing.description || ""),
      options: (Array.isArray(existing.options) ? existing.options : []).map((o: unknown) =>
        optionSchema.parse(o)
      ),
      roles: ctx.roles,
      botTopRoleName: ctx.botCheck.botTopRoleName,
      emojis: ctx.emojis,
      showRoleList: existing.show_role_list !== false,
      attached: isAttached,
    });
    if (!stale.ok) return fail(`Fix the draft before sending: ${stale.error}`, 400);

    await panels.updateOne(
      { guild_id: guildId, panel_id: d.panelId },
      { $set: { draft: false, updated_at: new Date() } }
    );
    const syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_create",
      panelId: d.panelId,
      channelId: String(existing.channel_id || ""),
      requestedBy,
    });
    return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
  }

  // ---- Duplicate --------------------------------------------------------------------
  if (d.action === "duplicate") {
    if (isAttached) {
      return fail("A panel attached to an existing message can't be duplicated. Create a new panel instead.", 400);
    }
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
      show_role_list: existing.show_role_list !== false,
      attached: false,
      active: true,
      // A copy of a draft is still a draft: it must not be posted until someone presses Send.
      draft: isDraft,
      options: Array.isArray(existing.options) ? existing.options : [],
      created_by: requestedBy,
      created_at: now,
      updated_at: now,
    });
    const syncJobId = isDraft
      ? null
      : await enqueueBotSyncJob({
          guildId,
          action: "panel_create",
          panelId: newPanelId,
          channelId: targetCh,
          requestedBy,
        });
    return NextResponse.json({ ok: true, panelId: newPanelId, syncJobId }, { headers: NO_STORE });
  }

  // ---- Update -------------------------------------------------------------------------
  const mode: "reaction" | "buttons" | "dropdown" =
    existing.mode === "reaction" || existing.mode === "dropdown" ? existing.mode : "buttons";
  const nextMessageType: "embed" | "plain" =
    d.messageType ?? (existing.message_type === "plain" ? "plain" : "embed");
  const nextTitle = d.title ?? String(existing.title || "");
  const nextDescription = d.description ?? String(existing.description || "");
  const nextShowList = d.showRoleList ?? existing.show_role_list !== false;

  const updates: Record<string, unknown> = { updated_at: new Date() };
  // An attached panel never writes message text, so these only matter for panels we posted.
  if (!isAttached) {
    if (d.title !== undefined) updates.title = d.title;
    if (d.description !== undefined) updates.description = d.description;
    if (d.messageType !== undefined) updates.message_type = d.messageType;
    if (d.showRoleList !== undefined) updates.show_role_list = d.showRoleList;
  }

  // Re-validate whenever anything that affects the rendered message changes.
  const ctx = await fetchGuildDiscordContext(guildId);
  if (ctx.roles.length === 0) {
    return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
  }
  const optionsToCheck =
    d.options ??
    (Array.isArray(existing.options) ? existing.options : []).map((o: unknown) =>
      optionSchema.parse(o)
    );
  const checked = validatePanel({
    mode,
    messageType: nextMessageType,
    title: nextTitle,
    description: nextDescription,
    options: optionsToCheck,
    roles: ctx.roles,
    botTopRoleName: ctx.botCheck.botTopRoleName,
    emojis: ctx.emojis,
    showRoleList: nextShowList,
    attached: isAttached,
  });
  if (!checked.ok) return fail(checked.error, 400);
  if (d.options !== undefined) updates.options = checked.value;
  if (!isAttached && nextMessageType === "plain" && nextDescription.length > PLAIN_DESCRIPTION_LIMIT) {
    return fail(
      `Plain messages show only the first ${PLAIN_DESCRIPTION_LIMIT} characters of the description.`,
      400
    );
  }

  const sendDraftNow = isDraft && d.sendNow === true;
  if (sendDraftNow) updates.draft = false;

  await panels.updateOne({ guild_id: guildId, panel_id: d.panelId }, { $set: updates });

  // Saving a draft changes only the stored copy: nothing is on Discord to refresh.
  let syncJobId: string | null = null;
  if (!isDraft || sendDraftNow) {
    syncJobId = await enqueueBotSyncJob({
      guildId,
      action: sendDraftNow ? "panel_create" : "panel_refresh",
      panelId: d.panelId,
      channelId: String(existing.channel_id || ""),
      requestedBy,
    });
  }

  return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
}

export async function DELETE(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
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

  // Nothing to clean up in Discord for drafts or panels that were never posted.
  let syncJobId: string | null = null;
  if (removed.message_id && !isPending(removed.message_id) && !removed.draft) {
    syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_delete",
      panelId,
      channelId: String(removed.channel_id || ""),
      messageId: String(removed.message_id || ""),
      // An attached panel sits on an existing message: only strip our buttons/reactions.
      attached: Boolean(removed.attached),
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  }

  return NextResponse.json({ ok: true, syncJobId }, { headers: NO_STORE });
}
