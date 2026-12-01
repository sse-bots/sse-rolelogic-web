import { z } from "zod";
import type { Document } from "mongodb";
import { snowflakeToString } from "./mongodb";
import {
  MAX_DROPDOWN_GROUPS,
  MAX_OPTIONS,
  PLAIN_DESCRIPTION_LIMIT,
  checkEmoji,
  estimatePanelTextLength,
  groupKey,
  textLimitFor,
  type GroupMode,
  type MessageType,
  type PanelMode,
} from "./panel-rules";
import type {
  DiscordChannelDTO,
  DiscordRoleDTO,
  ReactionRoleOptionDTO,
  ReactionRolePanelDTO,
} from "./types";

export const optionSchema = z.object({
  role_id: z.string().trim().regex(/^\d{15,22}$/, "Invalid role ID."),
  emoji: z.string().trim().max(64).optional().default(""),
  label: z.string().trim().max(80).optional().default(""),
  description: z.string().trim().max(100).optional().default(""),
  group: z.string().trim().max(40).optional().default("default"),
  group_mode: z.enum(["exclusive", "multi"]).optional().default("multi"),
  max_select: z.number().int().min(1).max(25).optional().default(25),
});

export type OptionInput = z.infer<typeof optionSchema>;

/** Converts a raw `reaction_role_panels` document into the DTO the UI uses. */
export function mapPanelDoc(p: Document, guildId: string): ReactionRolePanelDTO {
  const msgId = String(p.message_id || "");
  const rawOptions: Array<Record<string, unknown>> = Array.isArray(p.options)
    ? p.options
    : [];
  const options: ReactionRoleOptionDTO[] = rawOptions.map((opt) => ({
    role_id: snowflakeToString(opt.role_id),
    emoji: typeof opt.emoji === "string" ? opt.emoji : "",
    label: typeof opt.label === "string" ? opt.label : "Role",
    description: typeof opt.description === "string" ? opt.description : "",
    group: typeof opt.group === "string" ? opt.group : "default",
    group_mode: opt.group_mode === "exclusive" ? "exclusive" : "multi",
    max_select: Math.max(1, Math.min(25, Number(opt.max_select || 25))),
  }));
  return {
    panelId: String(p.panel_id || ""),
    guildId: String(p.guild_id || guildId),
    channelId: snowflakeToString(p.channel_id),
    messageId: msgId,
    pendingSync: msgId.startsWith("pending"),
    title: String(p.title || "Choose your roles"),
    description: String(p.description || ""),
    mode: p.mode === "reaction" || p.mode === "dropdown" ? p.mode : "buttons",
    messageType: p.message_type === "plain" ? "plain" : "embed",
    options,
    createdBy: p.created_by ? String(p.created_by) : null,
    createdAt: p.created_at
      ? new Date(p.created_at as string | Date).toISOString()
      : null,
    updatedAt: p.updated_at
      ? new Date(p.updated_at as string | Date).toISOString()
      : null,
  };
}

export interface StoredOption {
  role_id: string;
  emoji: string;
  label: string;
  description: string;
  group: string;
  group_mode: GroupMode;
  max_select: number;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function unusableRoleReason(role: DiscordRoleDTO, ceilingName: string | null): string {
  if (role.isDefault) return "@everyone can't be given out by a panel.";
  if (role.managed)
    return `@${role.name} is managed by an integration and can't be assigned.`;
  if (role.aboveBotCeiling)
    return `@${role.name} is above the bot's highest role${ceilingName ? ` (@${ceilingName})` : ""}. Move the bot's role higher in Server Settings → Roles.`;
  return `@${role.name} can't be assigned by the bot.`;
}

/**
 * Validates a whole panel against the *real* server (roles + channels) and the
 * bot's own rules, and returns the normalised options to store.
 */
export function validatePanel(args: {
  mode: PanelMode;
  messageType: MessageType;
  title: string;
  description: string;
  options: OptionInput[];
  roles: DiscordRoleDTO[];
  botTopRoleName: string | null;
}): Result<StoredOption[]> {
  const { mode, messageType, options, roles } = args;
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  if (options.length === 0) {
    return { ok: false, error: "Add at least one role to the panel." };
  }
  const max = MAX_OPTIONS[mode];
  if (options.length > max) {
    return {
      ok: false,
      error:
        mode === "reaction"
          ? "Discord allows at most 20 reactions on one message. Remove a role or use buttons/dropdowns."
          : `A panel can hold at most ${max} roles.`,
    };
  }

  if (messageType === "plain" && args.description.length > PLAIN_DESCRIPTION_LIMIT) {
    return {
      ok: false,
      error: `Plain messages show only the first ${PLAIN_DESCRIPTION_LIMIT} characters of the description. Shorten it or use the Embed style.`,
    };
  }

  const seenRoles = new Set<string>();
  const seenEmoji = new Set<string>();
  const groupSettings = new Map<string, { mode: GroupMode; max: number }>();
  const out: StoredOption[] = [];

  for (const opt of options) {
    const role = roleMap.get(opt.role_id);
    if (!role) {
      return {
        ok: false,
        error:
          "A selected role no longer exists in this server. Remove it from the panel and try again.",
      };
    }
    if (!role.assignableByBot) {
      return { ok: false, error: unusableRoleReason(role, args.botTopRoleName) };
    }
    if (seenRoles.has(opt.role_id)) {
      return { ok: false, error: `@${role.name} is added twice. Each role can appear once per panel.` };
    }
    seenRoles.add(opt.role_id);

    let emoji = "";
    if (mode === "reaction" || opt.emoji.trim()) {
      const check = checkEmoji(opt.emoji);
      if (!check.ok) {
        return { ok: false, error: `@${role.name}: ${check.error}` };
      }
      emoji = check.value;
    }
    if (mode === "reaction") {
      if (seenEmoji.has(emoji)) {
        return { ok: false, error: `${emoji} is used twice. Each role needs its own emoji.` };
      }
      seenEmoji.add(emoji);
    }

    const gKey = groupKey(opt.group);
    const gMode: GroupMode = opt.group_mode;
    const gMax = gMode === "exclusive" ? 1 : Math.max(1, Math.min(25, opt.max_select));
    const existing = groupSettings.get(gKey);
    if (!existing) {
      groupSettings.set(gKey, { mode: gMode, max: gMax });
    } else if (existing.mode !== gMode || existing.max !== gMax) {
      return {
        ok: false,
        error: `All roles in the "${gKey}" group must share the same selection mode and limit.`,
      };
    }

    out.push({
      role_id: opt.role_id,
      emoji,
      label: (opt.label.trim() || role.name).slice(0, 80),
      description: (opt.description.trim() || role.name).slice(0, 100),
      group: gKey,
      group_mode: gMode,
      max_select: gMax,
    });
  }

  if (mode === "dropdown" && groupSettings.size > MAX_DROPDOWN_GROUPS) {
    return {
      ok: false,
      error: `Dropdown panels support at most ${MAX_DROPDOWN_GROUPS} groups (one menu per Discord row).`,
    };
  }

  const length = estimatePanelTextLength({
    messageType,
    title: args.title,
    description: args.description,
    options: out,
  });
  if (length > textLimitFor(messageType)) {
    return {
      ok: false,
      error: `The panel text is too long for a Discord ${messageType === "plain" ? "message" : "embed"} (${length} characters). Shorten the description or labels.`,
    };
  }

  return { ok: true, value: out };
}

export function channelIsUsable(
  channelId: string,
  channels: DiscordChannelDTO[]
): boolean {
  return channels.some((c) => c.id === channelId);
}
