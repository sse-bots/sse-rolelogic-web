/**
 * Shared Reaction Role panel rules.
 *
 * These mirror what the Python bot (`cogs/reaction_roles.py`) enforces so the
 * website never saves a panel the bot can't publish. Safe to import from both
 * client components and server routes (no Node / DB imports here).
 */

export interface ServerEmoji {
  id: string;
  name: string;
  animated: boolean;
  available?: boolean;
}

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
// `:emoji_name:` shortcodes
// ---------------------------------------------------------------------------

/** Common Discord shortcodes for standard emoji, so `:fire:` works like in Discord. */
export const UNICODE_SHORTCODES: Record<string, string> = {
  smile: "😄", grin: "😁", joy: "😂", heart: "❤️", fire: "🔥", star: "⭐", sparkles: "✨",
  tada: "🎉", thumbsup: "👍", thumbsdown: "👎", clap: "👏", wave: "👋", eyes: "👀", pray: "🙏",
  muscle: "💪", ok_hand: "👌", rocket: "🚀", trophy: "🏆", crown: "👑", gem: "💎", moneybag: "💰",
  video_game: "🎮", headphones: "🎧", art: "🎨", books: "📚", computer: "💻", movie_camera: "🎥",
  musical_note: "🎵", microphone: "🎤", soccer: "⚽", basketball: "🏀", football: "🏈",
  pizza: "🍕", hamburger: "🍔", coffee: "☕", beer: "🍺", cake: "🍰", bell: "🔔", loudspeaker: "📢",
  mega: "📣", bulb: "💡", lock: "🔒", key: "🔑", shield: "🛡️", crossed_swords: "⚔️", dragon: "🐉",
  fox: "🦊", cat: "🐱", dog: "🐶", panda_face: "🐼", unicorn: "🦄", earth_africa: "🌍", moon: "🌙",
  sunny: "☀️", rainbow: "🌈", zap: "⚡", snowflake: "❄️", white_check_mark: "✅", x: "❌",
  warning: "⚠️", question: "❓", exclamation: "❗", information_source: "ℹ️", robot: "🤖",
  ghost: "👻", skull: "💀", alien: "👽", purple_heart: "💜", blue_heart: "💙", green_heart: "💚",
  yellow_heart: "💛", orange_heart: "🧡", black_heart: "🖤", white_heart: "🤍", brain: "🧠",
  mage: "🧙", ninja: "🥷", detective: "🕵️", boom: "💥", 100: "💯", one: "1️⃣", two: "2️⃣",
  three: "3️⃣", four: "4️⃣", five: "5️⃣", flag_in: "🇮🇳", flag_us: "🇺🇸", flag_gb: "🇬🇧",
};

const SHORTCODE = /^:([A-Za-z0-9_]{2,32}):$/;

/**
 * Accepts everything `checkEmoji` does, plus `:emoji_name:`:
 *  - a custom emoji of THIS server (case-insensitive) becomes `<:name:id>` / `<a:name:id>`;
 *  - otherwise a standard shortcode such as `:fire:` becomes the unicode emoji.
 */
export function resolveEmojiInput(
  raw: string,
  serverEmojis: ReadonlyArray<ServerEmoji> = []
): EmojiCheck {
  const value = (raw || "").trim();
  if (!value) return { ok: false, error: "Emoji is required." };

  const m = SHORTCODE.exec(value);
  if (m) {
    const wanted = m[1].toLowerCase();
    const custom = serverEmojis.find(
      (e) => e.name.toLowerCase() === wanted && e.available !== false
    );
    if (custom) {
      return { ok: true, value: `<${custom.animated ? "a" : ""}:${custom.name}:${custom.id}>` };
    }
    const unicode = UNICODE_SHORTCODES[wanted];
    if (unicode) return { ok: true, value: unicode };
    return {
      ok: false,
      error: `This server has no emoji named :${m[1]}:. Pick one from the list or type the emoji itself.`,
    };
  }
  return checkEmoji(value);
}

/** Turn a stored emoji into an image URL for custom emoji (null for unicode). */
export function customEmojiUrl(value: string): string | null {
  const m = /^<(a?):[A-Za-z0-9_]{2,32}:(\d{15,22})>$/.exec(value || "");
  return m ? `https://cdn.discordapp.com/emojis/${m[2]}.${m[1] ? "gif" : "png"}?size=48` : null;
}

// ---------------------------------------------------------------------------
// Duplicate emoji in labels ("🎮 🎮 Gamer")
// ---------------------------------------------------------------------------

const ANY_EMOJI =
  String.raw`(?:<a?:[A-Za-z0-9_]{2,32}:\d{15,22}>|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|` +
  String.raw`\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*` +
  String.raw`(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*[\u{E0020}-\u{E007F}]*)`;
const SEP = String.raw`[\s\-|·:–—]*`;
const LEADING = new RegExp(`^\\s*(${ANY_EMOJI})${SEP}`, "u");
const TRAILING = new RegExp(`${SEP}(${ANY_EMOJI})\\s*$`, "u");
const normEmoji = (v: string) => (v || "").replace(/\uFE0F/g, "").trim();

/**
 * Mirrors the bot's `clean_label`. A role named "🎮 Gamer" with the option emoji 🎮 used to
 * render "🎮 🎮 Gamer". When an option emoji is set: a label that is just the role name
 * loses ANY leading emoji; a label the admin typed only loses an identical emoji.
 * Never returns an empty string.
 */
export function cleanLabel(label: string, emoji: string, roleName?: string | null): string {
  let text = (label || "").trim();
  const opt = (emoji || "").trim();
  if (!text || !opt) return text;
  const derived = roleName != null && text === roleName;

  const lead = LEADING.exec(text);
  if (lead && (derived || normEmoji(lead[1]) === normEmoji(opt))) {
    const rest = text.slice(lead[0].length).trim();
    if (rest) text = rest;
  }
  const trail = TRAILING.exec(text);
  if (trail && normEmoji(trail[1]) === normEmoji(opt)) {
    const rest = text.slice(0, trail.index).trim();
    if (rest) text = rest;
  }
  return text;
}

// ---------------------------------------------------------------------------
// Minimum / maximum per group and the heading hint
// ---------------------------------------------------------------------------

/** `default` -> `Default` (stored group keys are lower-case). */
export function groupDisplay(key: string): string {
  const k = (key || "default").trim();
  return k.charAt(0).toUpperCase() + k.slice(1);
}

/** Mirrors the bot's `limit_hint`: null when the group is unrestricted. */
export function limitHint(
  mode: GroupMode,
  minimum: number,
  maximum: number,
  optionCount: number
): string | null {
  if (mode === "exclusive") return minimum >= 1 ? "Choose one (required)" : "Choose one";
  const capped = maximum < optionCount;
  if (minimum <= 0) return capped ? `Choose up to ${maximum}` : null;
  if (!capped) return `Choose at least ${minimum}`;
  return minimum === maximum ? `Choose exactly ${maximum}` : `Choose ${minimum}–${maximum}`;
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
  min_select?: number;
}

export function estimatePanelTextLength(args: {
  messageType: MessageType;
  title: string;
  description: string;
  options: MinimalOption[];
  /** false = the automatic role list is removed, so only the description counts. */
  showRoleList?: boolean;
}): number {
  if (args.showRoleList === false) {
    return args.messageType === "plain"
      ? (`**${args.title.slice(0, 200)}**\n` + args.description.slice(0, PLAIN_DESCRIPTION_LIMIT)).length
      : args.description.length;
  }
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
    const hint = limitHint(first.group_mode, first.min_select || 0, limit, items.length);
    lines.push(`**${groupDisplay(name)}**${hint ? ` · ${hint}` : ""}`);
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

/** Parse a Discord message link into its ids (works for discord.com, ptb. and canary.). */
export function parseMessageLink(
  raw: string
): { guildId: string; channelId: string; messageId: string } | null {
  const m = /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/.exec(
    raw || ""
  );
  return m ? { guildId: m[1], channelId: m[2], messageId: m[3] } : null;
}

export function textLimitFor(messageType: MessageType): number {
  return messageType === "plain" ? PLAIN_TEXT_LIMIT : EMBED_TEXT_LIMIT;
}
