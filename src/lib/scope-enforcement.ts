import { NextResponse } from "next/server";
import {
  getAccountsBaseUrl,
  getOAuthClientId,
  type StoredRoleLogicSession,
} from "./auth";
import {
  isRoleLogicEndpointPattern,
  matchEndpointPattern,
} from "./auto-route-finder";

export interface RemoteScopeDefinition {
  slug: string;
  title: string;
  description?: string;
  endpoints: string[];
  enabled: boolean;
}

interface CachedPolicy {
  scopes: RemoteScopeDefinition[];
  clientAllowedScopes: string[] | null;
  fetchedAt: number;
  expiresAt: number;
}

const POLICY_TTL_MS = 30_000;
const BASE_OAUTH_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "sse:servers",
  "sse:roles",
];

declare global {
  // eslint-disable-next-line no-var
  var _sseRoleLogicScopePolicyCache: CachedPolicy | undefined;
}

export async function fetchLiveScopePolicy(
  forceRefresh = false
): Promise<CachedPolicy | null> {
  const cached = globalThis._sseRoleLogicScopePolicyCache;
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return cached;
  }

  const accountsBase = getAccountsBaseUrl();
  const clientId = getOAuthClientId();
  const url = new URL(`${accountsBase}/api/scopes`);
  if (clientId) {
    url.searchParams.set("client_id", clientId);
  }

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      return cached || null;
    }
    const data = (await res.json()) as {
      scopes?: Array<{
        slug?: string;
        title?: string;
        description?: string;
        endpoints?: unknown;
        enabled?: boolean;
      }>;
      clientAllowedScopes?: unknown;
    };

    const scopes: RemoteScopeDefinition[] = Array.isArray(data.scopes)
      ? data.scopes
          .filter((s) => typeof s?.slug === "string" && s.slug.trim())
          .map((s) => ({
            slug: String(s.slug).trim(),
            title: String(s.title || s.slug || ""),
            description:
              typeof s.description === "string" ? s.description : undefined,
            endpoints: Array.isArray(s.endpoints)
              ? s.endpoints.map(String).filter(Boolean)
              : [],
            enabled: s.enabled !== false,
          }))
      : [];

    const clientAllowedScopes = Array.isArray(data.clientAllowedScopes)
      ? data.clientAllowedScopes.map(String).filter(Boolean)
      : null;

    const next: CachedPolicy = {
      scopes,
      clientAllowedScopes,
      fetchedAt: Date.now(),
      expiresAt: Date.now() + POLICY_TTL_MS,
    };
    globalThis._sseRoleLogicScopePolicyCache = next;
    return next;
  } catch {
    return cached || null;
  }
}

/**
 * Dynamically resolves which OAuth scopes SSE RoleLogic requests on login:
 * base OIDC/Discord scopes + any active SSE Accounts scope mapped to any
 * auto-discovered RoleLogic endpoint (or starting with `sse:rolelogic`),
 * intersected with this OAuth client's allowed scopes.
 */
export async function getLoginScopesForRoleLogic(): Promise<string[]> {
  const policy = await fetchLiveScopePolicy(true);
  if (!policy) return [...BASE_OAUTH_SCOPES];

  const desired = new Set<string>(BASE_OAUTH_SCOPES);
  for (const sc of policy.scopes) {
    if (!sc.enabled) continue;
    const isRoleLogicSlug = sc.slug.startsWith("sse:rolelogic");
    const mapsToRoleLogic = sc.endpoints.some(isRoleLogicEndpointPattern);
    if (isRoleLogicSlug || mapsToRoleLogic) {
      desired.add(sc.slug);
    }
  }

  if (policy.clientAllowedScopes && policy.clientAllowedScopes.length > 0) {
    const allowedSet = new Set(policy.clientAllowedScopes);
    const filtered = Array.from(desired).filter((s) => allowedSet.has(s));
    if (filtered.length > 0) return filtered;
  }

  return Array.from(desired);
}

/**
 * Enforces live SSE Accounts Scope Studio endpoint rules on any RoleLogic API route.
 * - If no active SSE Accounts scope maps to this METHOD + pathname, the request passes.
 * - If 1+ active scopes map to this METHOD + pathname, the user's granted session
 *   MUST include at least one matching scope that is also still allowed on this
 *   OAuth client in SSE Accounts, else 403.
 */
export async function enforceRoleLogicEndpointScope(
  req: Request,
  session: StoredRoleLogicSession | null
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const method = (req.method || "GET").toUpperCase();
  let pathname = "/";
  try {
    pathname = new URL(req.url).pathname;
  } catch {
    return { ok: true };
  }

  // Never gate core auth, discovery, or launcher routes
  if (
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/endpoints" ||
    pathname === "/api/ecosystem-apps" ||
    pathname === "/api/health"
  ) {
    return { ok: true };
  }

  const policy = await fetchLiveScopePolicy(false);
  if (!policy || policy.scopes.length === 0) {
    return { ok: true };
  }

  const matchingScopes = policy.scopes.filter(
    (sc) =>
      sc.enabled &&
      sc.endpoints.some((ep) => matchEndpointPattern(ep, method, pathname))
  );

  if (matchingScopes.length === 0) {
    return { ok: true };
  }

  const requiredSlugs = matchingScopes.map((s) => s.slug);

  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Authentication required for ${method} ${pathname} (protected by SSE Accounts scope: ${requiredSlugs.join(" or ")}).`,
          code: "AUTH_REQUIRED_FOR_SCOPE",
          endpoint: `${method} ${pathname}`,
          requiredScopes: requiredSlugs,
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  const grantedSet = new Set(
    Array.isArray(session.scopes) && session.scopes.length > 0
      ? session.scopes
      : BASE_OAUTH_SCOPES
  );
  const clientAllowedSet =
    policy.clientAllowedScopes && policy.clientAllowedScopes.length > 0
      ? new Set(policy.clientAllowedScopes)
      : null;

  const satisfied = requiredSlugs.some(
    (slug) =>
      grantedSet.has(slug) &&
      (!clientAllowedSet || clientAllowedSet.has(slug))
  );

  if (satisfied) {
    return { ok: true };
  }

  const blockedByClientConfig =
    clientAllowedSet !== null &&
    !requiredSlugs.some((slug) => clientAllowedSet.has(slug));

  return {
    ok: false,
    response: NextResponse.json(
      {
        error: blockedByClientConfig
          ? `Access to ${method} ${pathname} is disabled on the SSE RoleLogic OAuth app in SSE Accounts (missing client scope: ${requiredSlugs.join(" or ")}).`
          : `Missing required SSE Accounts OAuth scope (${requiredSlugs.join(" or ")}) for ${method} ${pathname}. Please sign out and sign in again to refresh permissions.`,
        code: "INSUFFICIENT_SCOPE",
        endpoint: `${method} ${pathname}`,
        requiredScopes: requiredSlugs,
        grantedScopes: Array.from(grantedSet),
        reauthRequired: !blockedByClientConfig,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    ),
  };
}
