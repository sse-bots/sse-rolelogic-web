import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { verifyGuildAccess } from "@/lib/discord";
import { enqueueBotSyncJob, getRoleLogicCollections } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const optionSchema = z.object({
  role_id: z.string().trim().regex(/^\d{15,22}$/, "Invalid role ID."),
  emoji: z.string().trim().max(64).optional().default(""),
  label: z.string().trim().min(1).max(80),
  description: z.string().trim().max(100).optional().default(""),
  group: z.string().trim().min(1).max(40).optional().default("default"),
  group_mode: z.enum(["exclusive", "multi"]).optional().default("multi"),
  max_select: z.number().int().min(1).max(25).optional().default(25),
});

const createPanelSchema = z.object({
  channelId: z.string().trim().regex(/^\d{15,22}$/, "Select a Discord channel."),
  title: z.string().trim().min(1, "Panel title is required.").max(256),
  description: z.string().trim().min(1, "Panel description is required.").max(3000),
  mode: z.enum(["reaction", "buttons", "dropdown"]),
  messageType: z.enum(["embed", "plain"]).optional().default("embed"),
  options: z.array(optionSchema).max(25).optional().default([]),
});

const patchPanelSchema = z.object({
  panelId: z.string().trim().min(1),
  action: z.enum(["update", "duplicate"]).optional().default("update"),
  targetChannelId: z.string().trim().regex(/^\d{15,22}$/).optional(),
  title: z.string().trim().min(1).max(256).optional(),
  description: z.string().trim().min(1).max(3000).optional(),
  messageType: z.enum(["embed", "plain"]).optional(),
  options: z.array(optionSchema).max(25).optional(),
});

function validateOptions(
  mode: "reaction" | "buttons" | "dropdown",
  options: z.infer<typeof optionSchema>[]
): string | null {
  const seenRoles = new Set<string>();
  const seenEmojis = new Set<string>();
  const groupSettings = new Map<string, { group_mode: string; max_select: number }>();

  for (const opt of options) {
    if (seenRoles.has(opt.role_id)) {
      return "Each role can only appear once per panel.";
    }
    seenRoles.add(opt.role_id);

    const gKey = opt.group.trim().toLowerCase() || "default";
    if (!groupSettings.has(gKey)) {
      groupSettings.set(gKey, {
        group_mode: opt.group_mode,
        max_select: opt.group_mode === "exclusive" ? 1 : opt.max_select,
      });
    }

    if (mode === "reaction") {
      if (!opt.emoji.trim()) {
        return "Emoji reactions mode requires a unique emoji for every role option.";
      }
      if (seenEmojis.has(opt.emoji.trim())) {
        return `Duplicate emoji "${opt.emoji.trim()}" in reaction panel.`;
      }
      seenEmojis.add(opt.emoji.trim());
    }
  }

  if (mode === "dropdown" && groupSettings.size > 5) {
    return "Dropdown panels support at most 5 groups (Discord's 5-row limit).";
  }

  return null;
}

function normalizeOptions(options: z.infer<typeof optionSchema>[]) {
  // Ensure every option in the same group shares identical group_mode & max_select
  const groupConfig = new Map<string, { group_mode: "exclusive" | "multi"; max_select: number }>();
  return options.map((opt) => {
    const gKey = opt.group.trim().toLowerCase() || "default";
    if (!groupConfig.has(gKey)) {
      groupConfig.set(gKey, {
        group_mode: opt.group_mode,
        max_select: opt.group_mode === "exclusive" ? 1 : Math.max(1, Math.min(25, opt.max_select)),
      });
    }
    const cfg = groupConfig.get(gKey)!;
    return {
      role_id: opt.role_id,
      emoji: opt.emoji.trim(),
      label: opt.label.trim().slice(0, 80),
      description: (opt.description || opt.label).trim().slice(0, 100),
      group: gKey,
      group_mode: cfg.group_mode,
      max_select: cfg.max_select,
    };
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = createPanelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid panel data." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const optErr = validateOptions(d.mode, d.options);
  if (optErr) {
    return NextResponse.json({ error: optErr }, { status: 400 });
  }

  const panelId = crypto.randomBytes(6).toString("hex");
  const now = new Date();
  const { panels } = await getRoleLogicCollections();

  // Unique pending placeholder prevents collision on (guild_id, message_id) unique index
  await panels.insertOne({
    panel_id: panelId,
    guild_id: guildId,
    channel_id: d.channelId,
    message_id: `pending_${panelId}`,
    title: d.title.trim(),
    description: d.description.trim(),
    mode: d.mode,
    message_type: d.messageType,
    options: normalizeOptions(d.options),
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

  return NextResponse.json({ ok: true, panelId, syncJobId }, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = patchPanelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid panel update." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const { panels } = await getRoleLogicCollections();
  const existing = await panels.findOne({ guild_id: guildId, panel_id: d.panelId });
  if (!existing) {
    return NextResponse.json({ error: "Panel not found." }, { status: 404 });
  }

  if (d.action === "duplicate") {
    const newPanelId = crypto.randomBytes(6).toString("hex");
    const targetCh = d.targetChannelId || String(existing.channel_id);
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
      created_by: sess.user.discordId || sess.user.sub,
      created_at: now,
      updated_at: now,
    });
    const syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_create",
      panelId: newPanelId,
      channelId: targetCh,
      requestedBy: sess.user.discordId || sess.user.sub,
    });
    return NextResponse.json({ ok: true, panelId: newPanelId, syncJobId });
  }

  const mode: "reaction" | "buttons" | "dropdown" =
    existing.mode === "reaction" || existing.mode === "dropdown"
      ? existing.mode
      : "buttons";

  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (d.title !== undefined) updates.title = d.title.trim();
  if (d.description !== undefined) updates.description = d.description.trim();
  if (d.messageType !== undefined) updates.message_type = d.messageType;

  if (d.options !== undefined) {
    const optErr = validateOptions(mode, d.options);
    if (optErr) {
      return NextResponse.json({ error: optErr }, { status: 400 });
    }
    updates.options = normalizeOptions(d.options);
  }

  await panels.updateOne(
    { guild_id: guildId, panel_id: d.panelId },
    { $set: updates }
  );

  const syncJobId = await enqueueBotSyncJob({
    guildId,
    action: "panel_refresh",
    panelId: d.panelId,
    channelId: String(existing.channel_id || ""),
    requestedBy: sess.user.discordId || sess.user.sub,
  });

  return NextResponse.json({ ok: true, syncJobId });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const panelId = (searchParams.get("panelId") || "").trim();
  if (!panelId) {
    return NextResponse.json({ error: "panelId is required." }, { status: 400 });
  }

  const { panels, panelAssignments } = await getRoleLogicCollections();
  const removed = await panels.findOneAndDelete({
    guild_id: guildId,
    panel_id: panelId,
  });
  await panelAssignments.deleteMany({ guild_id: guildId, panel_id: panelId });

  let syncJobId: string | null = null;
  if (removed && removed.message_id && !String(removed.message_id).startsWith("pending")) {
    syncJobId = await enqueueBotSyncJob({
      guildId,
      action: "panel_delete",
      panelId,
      channelId: String(removed.channel_id || ""),
      messageId: String(removed.message_id || ""),
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  }

  return NextResponse.json({ ok: true, syncJobId });
}
