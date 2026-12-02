import crypto from "crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "sse_rolelogic_session";
export const OAUTH_STATE_COOKIE = "sse_rolelogic_oauth_state";

export interface RoleLogicUser {
  sub: string;
  name: string;
  username: string | null;
  email: string;
  image: string | null;
  discordId: string | null;
  sseRole: string;
  sseRoles: string[];
  ssePermissions: string[];
}

export interface StoredRoleLogicSession {
  user: RoleLogicUser;
  accessToken: string;
  refreshToken?: string | null;
  scopes?: string[];
  expiresAt: number;
}

function normalizeUrl(raw?: string | null): string {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  if (!cleaned) return "";
  return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
}

/**
 * Only allow same-site relative paths. Rejects `//host`, `/\\host` (browsers
 * treat backslash as a slash) and control characters.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.includes("\\") || /[\u0000-\u001f]/.test(raw)) return fallback;
  return raw;
}

export function getAccountsBaseUrl(): string {
  return (
    normalizeUrl(process.env.SSE_ISSUER_URL) ||
    normalizeUrl(process.env.SSE_ACCOUNTS_URL) ||
    normalizeUrl(process.env.NEXT_PUBLIC_SSE_ACCOUNTS_URL) ||
    "https://sse-account.vercel.app"
  );
}

export function getAppBaseUrl(): string {
  return (
    normalizeUrl(process.env.NEXT_PUBLIC_APP_URL) ||
    normalizeUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeUrl(process.env.VERCEL_URL) ||
    "http://localhost:3000"
  );
}

export function getOAuthClientId(): string {
  return (
    process.env.SSE_CLIENT_ID ||
    process.env.SSE_OAUTH_CLIENT_ID ||
    ""
  ).trim();
}

export function getOAuthClientSecret(): string {
  return (
    process.env.SSE_CLIENT_SECRET ||
    process.env.SSE_OAUTH_CLIENT_SECRET ||
    ""
  ).trim();
}

function getSessionSecret(): Buffer {
  const raw =
    (process.env.SESSION_SECRET || "").trim() ||
    (process.env.BETTER_AUTH_SECRET || "").trim();
  if (!raw || raw.length < 32 || /^(CHANGE_ME|GENERATE_|REPLACE_)/i.test(raw)) {
    throw new Error("SESSION_SECRET must be a real, randomly generated secret with at least 32 characters.");
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function encryptCookiePayload(data: unknown): string {
  const key = getSessionSecret();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptCookiePayload<T>(token: string): T | null {
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getSessionSecret(), iv);
    decipher.setAuthTag(tag);
    const out = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(out.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier, "utf8")
    .digest("base64url");
  return { verifier, challenge };
}

export function getCookieSecurityOptions(maxAgeSeconds: number) {
  const isHttps =
    getAppBaseUrl().startsWith("https://") ||
    process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

async function refreshSessionToken(
  session: StoredRoleLogicSession
): Promise<StoredRoleLogicSession | null> {
  if (!session.refreshToken) return null;
  const clientId = getOAuthClientId();
  if (!clientId) return null;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
    client_id: clientId,
  });
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  const secret = getOAuthClientSecret();
  if (secret) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;
  }
  try {
    const response = await fetch(`${getAccountsBaseUrl()}/api/auth/oauth2/token`, {
      method: "POST",
      headers,
      body: body.toString(),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    const nextScopes =
      typeof data.scope === "string" && data.scope.trim()
        ? data.scope.trim().split(/\s+/).filter(Boolean)
        : session.scopes;
    return {
      ...session,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      ...(nextScopes ? { scopes: nextScopes } : {}),
      expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<StoredRoleLogicSession | null> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  let session = decryptCookiePayload<StoredRoleLogicSession>(raw);
  if (!session?.user?.sub || !session.accessToken) return null;

  // Refresh shortly before expiry so API requests do not fail mid-session.
  if (session.expiresAt && session.expiresAt <= Date.now() + 60_000) {
    const refreshed = await refreshSessionToken(session);
    if (!refreshed) {
      if (session.expiresAt <= Date.now()) return null;
      return session; // Keep a still-valid token during a temporary Accounts outage.
    }
    session = refreshed;
    try {
      jar.set(
        SESSION_COOKIE,
        encryptCookiePayload(session),
        getCookieSecurityOptions(session.refreshToken ? 60 * 60 * 24 * 30 : Math.max(60, Math.floor((session.expiresAt - Date.now()) / 1000)))
      );
    } catch {
      // Server Components cannot write cookies. The refreshed token remains valid
      // for this request; Route Handler calls persist it for subsequent requests.
    }
  }
  if (session.expiresAt && Date.now() >= session.expiresAt) return null;
  return session;
}
