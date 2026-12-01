/**
 * Shared Reaction Role panel rules.
 *
 * These mirror what the Python bot (`cogs/reaction_roles.py`) enforces so the
 * website never saves a panel the bot can't publish. Safe to import from both
 * client components and server routes (no Node / DB imports here).
 */

export type PanelMode = "reaction" | "buttons" | "dropdown";
export type MessageType = "embed" | "plain";
export type GroupMode = "exclusive" | "multi";

/** Discord allows at most 20 unique reactions on one message. */
export const MAX_OPTIONS: Record<PanelMode, number> = {
  reaction: 20,
  buttons: 25, // 5 rows x 5 buttons
  dropdown: 25,
};

/** Dropdown panels use one select menu per group; Discord allows 5 rows. */
export const MAX_DROPDOWN_GROUPS = 5;

/** The bot shows only the first 700 chars of the description in plain mode. */
export const PLAIN_DESCRIPTION_LIMIT = 700;
export const EMBED_TEXT_LIMIT = 3900; // Discord embed description cap is 4000
export const PLAIN_TEXT_LIMIT = 1990; // Discord message cap is 2000

export const MODE_META: Record<
  PanelMode,
  { label: string; short: string; blurb: string }
> = {
  reaction: {
    label: "Emoji reactions",
    short: "Emoji",
    blurb: "Members react to the message with an emoji to get or drop a role.",
  },
  buttons: {
    label: "Buttons",
    short: "Buttons",
    blurb: "Every role is a button. Clicking toggles the role.",
  },
  dropdown: {
    label: "Dropdown menus",
    short: "Dropdown",
    blurb: "Roles live in select menus. Each group becomes its own menu.",
  },
};

/** Same normalisation as the bot's `_group_key`. */
export function groupKey(value: string | null | undefined): string {
  return (value || "default").trim().toLowerCase().slice(0, 40) || "default";
}

// ---------------------------------------------------------------------------
// Emoji validation
// ---------------------------------------------------------------------------

const CUSTOM_EMOJI = /^<a?:[A-Za-z0-9_]{2,32}:\d{15,22}>$/;
const KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;
const PICTOGRAPH = /\p{Extended_Pictographic}/u;
const FLAG = /^\p{Regional_Indicator}{2}$/u;

function splitGraphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(value), (s) => s.segment);
  }
  return Array.from(value);
}

export type EmojiCheck =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Accepts exactly one unicode emoji (including skin tones, flags, keycaps and
 * ZWJ sequences) or one Discord custom emoji such as `<:name:123456789012345678>`.
 */
export function checkEmoji(raw: string): EmojiCheck {
  const value = (raw || "").trim();
  if (!value) return { ok: false, error: "Emoji is required." };

  if (value.startsWith("<")) {
    return CUSTOM_EMOJI.test(value)
      ? { ok: true, value }
      : {
          ok: false,
          error:
            "Custom emoji must look like <:name:123456789012345678> (copy it from Discord).",
        };
  }

  const parts = splitGraphemes(value);
  if (parts.length !== 1) {
    return { ok: false, error: "Use exactly one emoji." };
  }
  const g = parts[0];
  if (PICTOGRAPH.test(g) || FLAG.test(g) || KEYCAP.test(g)) {
    return { ok: true, value: g };
  }
  return { ok: false, error: "That doesn't look like an emoji." };
}

// ---------------------------------------------------------------------------
// Text length estimate (mirrors ReactionRoles._embed / _plain_content)
// ---------------------------------------------------------------------------

export interface MinimalOption {
  role_id: string;
  emoji: string;
  label: string;
  group: string;
  group_mode: GroupMode;
  max_select: number;
}

export function estimatePanelTextLength(args: {
  messageType: MessageType;
  title: string;
  description: string;
  options: MinimalOption[];
}): number {
  const groups = new Map<string, MinimalOption[]>();
  for (const o of args.options) {
    const k = groupKey(o.group);
    const list = groups.get(k) || [];
    list.push(o);
    groups.set(k, list);
  }

  const lines: string[] = [];
  for (const [name, items] of groups) {
    const first = items[0];
    const limit =
      first.group_mode === "exclusive"
        ? 1
        : Math.max(1, Math.min(25, first.max_select || 25));
    lines.push(
      `**${name}** · ${first.group_mode === "exclusive" ? "Choose one" : `Choose up to ${limit}`}`
    );
    for (const o of items) {
      const emoji = o.emoji ? `${o.emoji} ` : "";
      // "<@&" + 19-digit id + ">" is 23 chars
      lines.push(`${emoji}**${o.label || "Role"}** — <@&${"0".repeat(19)}>`);
    }
  }

  if (args.messageType === "plain") {
    const desc = args.description.slice(0, PLAIN_DESCRIPTION_LIMIT);
    return (
      `**${args.title.slice(0, 200)}**\n${desc}\n` + lines.join("\n")
    ).length;
  }
  return (args.description + "\n\n" + lines.join("\n")).length;
}

export function textLimitFor(messageType: MessageType): number {
  return messageType === "plain" ? PLAIN_TEXT_LIMIT : EMBED_TEXT_LIMIT;
}
