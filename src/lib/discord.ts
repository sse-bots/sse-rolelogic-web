import { getAccountsBaseUrl, type StoredRoleLogicSession } from "./auth";
import type {
  BotPermissionsCheck,
  DiscordChannelDTO,
  DiscordEmojiDTO,
  DiscordRoleDTO,
} from "./types";

const DISCORD_API = "https://discord.com/api/v10";

// Discord permission bitflags (BigInt to avoid 32-bit overflow)
const PERM_ADMINISTRATOR = BigInt(0x8);
const PERM_MANAGE_GUILD = BigInt(0x20);
const PERM_ADD_REACTIONS = BigInt(0x40);
const PERM_VIEW_CHANNEL = BigInt(0x400);
const PERM_SEND_MESSAGES = BigInt(0x800);
const PERM_EMBED_LINKS = BigInt(0x4000);
const PERM_READ_HISTORY = BigInt(0x10000);
const PERM_MANAGE_ROLES = BigInt(0x10000000);

function getBotToken(): string {
  return (process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || "").trim();
}

export function getDiscordBotClientId(): string {
  return (
    process.env.DISCORD_CLIENT_ID ||
    process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ||
    ""
  ).trim();
}

export function buildBotInviteUrl(guildId?: string): string {
  const clientId = getDiscordBotClientId();
  if (!clientId) return "";
  // Manage Roles + View Channels + Send Messages + Embed Links + Read Message History + Add Reactions
  const permissions = "268520512";
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("scope", "bot applications.commands");
  url.searchParams.set("permissions", permissions);
  if (guildId) {
    url.searchParams.set("guild_id", guildId);
    url.searchParams.set("disable_guild_select", "true");
  }
  return url.toString();
}

export function guildIconUrl(guildId: string, icon: string | null | undefined): string | null {
  if (!icon) return null;
  const ext = icon.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${ext}?size=128`;
}

export function roleIntToHex(color: number): string {
  if (!color || color <= 0) return "#94a3b8";
  return `#${color.toString(16).padStart(6, "0")}`;
}

export function canUserManageGuild(guild: {
  owner?: boolean;
  permissions?: string | number;
}): boolean {
  if (guild.owner) return true;
  try {
    const bits = BigInt(guild.permissions || "0");
    return (
      (bits & PERM_ADMINISTRATOR) === PERM_ADMINISTRATOR ||
      (bits & PERM_MANAGE_ROLES) === PERM_MANAGE_ROLES ||
      (bits & PERM_MANAGE_GUILD) === PERM_MANAGE_GUILD
    );
  } catch {
    return false;
  }
}

export interface RawSseGuild {
  id: string;
  name: string;
  icon?: string | null;
  owner?: boolean;
  permissions?: string;
}

/** Thrown when SSE Accounts rejects the stored access token (expired/revoked). */
export class SessionExpiredError extends Error {
  constructor() {
    super("Your SSE session expired. Please sign in again.");
    this.name = "SessionExpiredError";
  }
}

export async function fetchUserManageableGuilds(
  session: StoredRoleLogicSession
): Promise<RawSseGuild[]> {
  let res: Response;
  try {
    res = await fetch(`${getAccountsBaseUrl()}/api/sso/discord/guilds`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    return [];
  }
  // A dead token used to look exactly like "you have no permissions".
  if (res.status === 401) throw new SessionExpiredError();
  if (!res.ok) return [];
  try {
    const data = (await res.json()) as { guilds?: RawSseGuild[] };
    const list = Array.isArray(data.guilds) ? data.guilds : [];
    return list.filter(canUserManageGuild);
  } catch {
    return [];
  }
}

async function discordBotFetch<T>(path: string, attempt = 0): Promise<T | null> {
  const token = getBotToken();
  if (!token) return null;
  try {
    const res = await fetch(`${DISCORD_API}${path}`, {
      headers: {
        Authorization: `Bot ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    // Discord rate limit: wait the requested time (max 2s) and try once more
    // instead of silently returning "no data" (which looked like an empty server).
    if (res.status === 429 && attempt < 1) {
      const retryAfter = Number(res.headers.get("retry-after")) || 1;
      await new Promise((r) => setTimeout(r, Math.min(2000, Math.max(250, retryAfter * 1000))));
      return discordBotFetch<T>(path, attempt + 1);
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// Short in-memory cache (15s) to prevent Discord rate limits when navigating tabs
const botGuildIdsCache: { ids: Set<string>; expiresAt: number } = {
  ids: new Set(),
  expiresAt: 0,
};

export async function fetchBotGuildIdSet(): Promise<Set<string>> {
  if (Date.now() < botGuildIdsCache.expiresAt && botGuildIdsCache.ids.size > 0) {
    return botGuildIdsCache.ids;
  }
  // Discord returns at most 200 guilds per request, so page through them all.
  const set = new Set<string>();
  let after = "";
  for (let page = 0; page < 25; page++) {
    const batch = await discordBotFetch<Array<{ id: string }>>(
      `/users/@me/guilds?limit=200${after ? `&after=${after}` : ""}`
    );
    // On failure keep serving the last good list rather than reporting "bot not installed".
    if (!Array.isArray(batch)) return botGuildIdsCache.ids;
    for (const g of batch) set.add(String(g.id));
    if (batch.length < 200) break;
    after = String(batch[batch.length - 1].id);
  }
  botGuildIdsCache.ids = set;
  botGuildIdsCache.expiresAt = Date.now() + 15_000;
  return set;
}

let cachedBotUserId: string | null = null;

async function getBotUserId(): Promise<string | null> {
  const envId = getDiscordBotClientId();
  if (envId) return envId;
  if (cachedBotUserId) return cachedBotUserId;
  const me = await discordBotFetch<{ id?: string }>("/users/@me");
  if (me?.id) {
    cachedBotUserId = String(me.id);
    return cachedBotUserId;
  }
  return null;
}

interface RawDiscordRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  permissions: string;
}

interface RawDiscordChannel {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id?: string | null;
}

export async function fetchGuildDiscordContext(guildId: string): Promise<{
  guild: { id: string; name: string; iconUrl: string | null } | null;
  roles: DiscordRoleDTO[];
  channels: DiscordChannelDTO[];
  emojis: DiscordEmojiDTO[];
  botCheck: BotPermissionsCheck;
}> {
  const botUserId = await getBotUserId();

  const [rawGuild, rawRoles, rawChannels, rawBotMember, rawEmojis] = await Promise.all([
    discordBotFetch<{ id: string; name: string; icon?: string | null; owner_id?: string }>(
      `/guilds/${guildId}`
    ),
    discordBotFetch<RawDiscordRole[]>(`/guilds/${guildId}/roles`),
    discordBotFetch<RawDiscordChannel[]>(`/guilds/${guildId}/channels`),
    botUserId
      ? discordBotFetch<{ roles?: string[] }>(`/guilds/${guildId}/members/${botUserId}`)
      : Promise.resolve(null),
    discordBotFetch<Array<{ id: string; name: string; animated?: boolean; available?: boolean }>>(
      `/guilds/${guildId}/emojis`
    ),
  ]);

  // Custom emoji: lets members type :name: and pick from a list (never fatal if it fails).
  const emojis: DiscordEmojiDTO[] = (Array.isArray(rawEmojis) ? rawEmojis : [])
    .filter((e) => e && e.id && e.name)
    .map((e) => ({
      id: String(e.id),
      name: String(e.name),
      animated: Boolean(e.animated),
      available: e.available !== false,
      imageUrl: `https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? "gif" : "png"}?size=48`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const roleList = Array.isArray(rawRoles) ? rawRoles : [];
  const botRoleIds = new Set(Array.isArray(rawBotMember?.roles) ? rawBotMember.roles : []);

  // Compute bot's effective permissions and top role position (Hierarchy Ceiling)
  let botTopRole: RawDiscordRole | null = null;
  let combinedPerms = BigInt(0);

  for (const r of roleList) {
    const isEveryone = r.id === guildId;
    if (isEveryone || botRoleIds.has(r.id)) {
      try {
        combinedPerms |= BigInt(r.permissions || "0");
      } catch {
        /* ignore */
      }
      if (!isEveryone && (!botTopRole || r.position > botTopRole.position)) {
        botTopRole = r;
      }
    }
  }

  const isBotAdmin = (combinedPerms & PERM_ADMINISTRATOR) === PERM_ADMINISTRATOR;
  const botTopPos = botTopRole?.position ?? 0;

  const roles: DiscordRoleDTO[] = roleList
    .map((r) => {
      const isDefault = r.id === guildId || r.name === "@everyone";
      const aboveBotCeiling = !isDefault && botTopPos > 0 && r.position >= botTopPos;
      const assignableByBot = !isDefault && !r.managed && !aboveBotCeiling;
      return {
        id: r.id,
        name: r.name,
        color: r.color || 0,
        hexColor: roleIntToHex(r.color || 0),
        position: r.position,
        managed: Boolean(r.managed),
        isDefault,
        assignableByBot,
        aboveBotCeiling,
      };
    })
    .sort((a, b) => b.position - a.position);

  // Text (0) & Announcement (5) channels where panels can be posted
  const channels: DiscordChannelDTO[] = (Array.isArray(rawChannels) ? rawChannels : [])
    .filter((ch) => ch.type === 0 || ch.type === 5)
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      type: ch.type,
      position: ch.position,
      parentId: ch.parent_id || null,
    }))
    .sort((a, b) => a.position - b.position);

  const hasPerm = (bit: bigint) => isBotAdmin || (combinedPerms & bit) === bit;

  return {
    guild: rawGuild
      ? {
          id: rawGuild.id,
          name: rawGuild.name,
          iconUrl: guildIconUrl(rawGuild.id, rawGuild.icon),
        }
      : null,
    roles,
    channels,
    emojis,
    botCheck: {
      hasManageRoles: hasPerm(PERM_MANAGE_ROLES),
      hasViewChannel: hasPerm(PERM_VIEW_CHANNEL),
      hasSendMessages: hasPerm(PERM_SEND_MESSAGES),
      hasEmbedLinks: hasPerm(PERM_EMBED_LINKS),
      hasReadHistory: hasPerm(PERM_READ_HISTORY),
      hasAddReactions: hasPerm(PERM_ADD_REACTIONS),
      botTopRoleId: botTopRole?.id || null,
      botTopRoleName: botTopRole?.name || null,
      botTopRolePosition: botTopPos,
    },
  };
}

export async function verifyGuildAccess(
  session: StoredRoleLogicSession,
  guildId: string
): Promise<
  | { ok: true; guildName: string }
  | { ok: false; error: string; status: 400 | 401 | 403 }
> {
  if (!/^\d{15,22}$/.test(guildId)) {
    return { ok: false, error: "Invalid Discord server ID.", status: 400 };
  }
  let guilds: RawSseGuild[];
  try {
    guilds = await fetchUserManageableGuilds(session);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      return { ok: false, error: err.message, status: 401 };
    }
    throw err;
  }
  const found = guilds.find((g) => g.id === guildId);
  if (!found) {
    // Allow SSE Admins/Heads if bot is present in that guild
    const isSseAdmin =
      session.user.sseRole === "admin" ||
      session.user.sseRole === "head" ||
      session.user.ssePermissions.includes("*");
    if (isSseAdmin) {
      const botGuilds = await fetchBotGuildIdSet();
      if (botGuilds.has(guildId)) {
        return { ok: true, guildName: `Server ${guildId}` };
      }
    }
    return {
      ok: false,
      error: "You need Administrator or Manage Roles permission in this server.",
      status: 403,
    };
  }
  return { ok: true, guildName: found.name };
}

export interface DiscordMessageInfo {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorIsBot: boolean;
  /** True when THIS bot wrote the message (required for buttons and dropdowns). */
  sentByThisBot: boolean;
  contentPreview: string;
  hasEmbeds: boolean;
  hasComponents: boolean;
  /** Emoji already on the message (unicode or `<:name:id>`), for the 20-reaction limit. */
  reactions: string[];
}

/**
 * Fetches a message with the bot token so the dashboard can show what is being
 * attached to. Returns null when the message or channel can't be read.
 */
export async function fetchDiscordMessage(
  channelId: string,
  messageId: string
): Promise<DiscordMessageInfo | null> {
  if (!/^\d{15,22}$/.test(channelId) || !/^\d{15,22}$/.test(messageId)) return null;
  const botUserId = await getBotUserId();
  const raw = await discordBotFetch<{
    id: string;
    channel_id: string;
    content?: string;
    author?: { id: string; username?: string; global_name?: string | null; bot?: boolean };
    embeds?: Array<{ title?: string; description?: string }>;
    components?: unknown[];
    reactions?: Array<{ emoji: { id: string | null; name: string | null; animated?: boolean } }>;
  }>(`/channels/${channelId}/messages/${messageId}`);
  if (!raw || !raw.id) return null;

  const firstEmbed = raw.embeds?.[0];
  const text = (raw.content || firstEmbed?.title || firstEmbed?.description || "").trim();
  return {
    id: raw.id,
    channelId: raw.channel_id || channelId,
    authorId: raw.author?.id || "",
    authorName: raw.author?.global_name || raw.author?.username || "Unknown",
    authorIsBot: Boolean(raw.author?.bot),
    sentByThisBot: Boolean(botUserId && raw.author?.id === botUserId),
    contentPreview: text.length > 220 ? `${text.slice(0, 217)}…` : text,
    hasEmbeds: Boolean(raw.embeds && raw.embeds.length > 0),
    hasComponents: Boolean(raw.components && raw.components.length > 0),
    reactions: (raw.reactions || []).map((r) =>
      r.emoji.id
        ? `<${r.emoji.animated ? "a" : ""}:${r.emoji.name}:${r.emoji.id}>`
        : String(r.emoji.name || "")
    ),
  };
}
