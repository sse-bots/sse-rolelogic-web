import fs from "node:fs";
import path from "node:path";
import generatedManifest from "./generated-api-routes.json";

export type RoleLogicHttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface DiscoveredRouteEndpoint {
  method: RoleLogicHttpMethod;
  path: string;
  service: string;
  description: string;
  protected: boolean;
}

export interface GroupedRouteItem {
  path: string;
  methods: RoleLogicHttpMethod[];
  protected: boolean;
  description: string;
}

const SERVICE_NAME = "SSE RoleLogic";
const HTTP_METHODS: RoleLogicHttpMethod[] = [
  "GET",
  "POST",
  "PATCH",
  "PUT",
  "DELETE",
];
const PUBLIC_PREFIXES = [
  "/api/auth/",
  "/api/endpoints",
  "/api/ecosystem-apps",
  "/api/health",
];

function walkRouteFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRouteFiles(full, acc);
    } else if (/^route\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function filePathToApiRoute(apiRoot: string, filePath: string): string {
  const relDir = path.relative(apiRoot, path.dirname(filePath));
  const segments = relDir
    .split(path.sep)
    .filter(Boolean)
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")));
  return segments.length > 0 ? `/api/${segments.join("/")}` : "/api";
}

function extractExportedMethods(source: string): RoleLogicHttpMethod[] {
  const found = new Set<RoleLogicHttpMethod>();
  for (const m of HTTP_METHODS) {
    const fnRe = new RegExp(`export\\s+(?:async\\s+)?function\\s+${m}\\b`);
    const varRe = new RegExp(`export\\s+(?:const|let|var)\\s+${m}\\b`);
    const namedRe = new RegExp(`export\\s*\\{[^}]*\\b${m}\\b[^}]*\\}`);
    if (fnRe.test(source) || varRe.test(source) || namedRe.test(source)) {
      found.add(m);
    }
  }
  return HTTP_METHODS.filter((m) => found.has(m));
}

function humanizeDescription(
  method: RoleLogicHttpMethod,
  routePath: string
): string {
  const verbMap: Record<RoleLogicHttpMethod, string> = {
    GET: "Read",
    POST: "Create / trigger",
    PATCH: "Update",
    PUT: "Replace / save",
    DELETE: "Delete",
  };
  const cleanSegs = routePath
    .replace(/^\/api\/?/, "")
    .split("/")
    .filter(Boolean)
    .map((s) =>
      /^\[[^\]]+\]$/.test(s)
        ? s.slice(1, -1).replace(/^\.\.\./, "")
        : s.replace(/[-_]+/g, " ")
    );
  const label = cleanSegs.length > 0 ? cleanSegs.join(" / ") : "root";
  return `${verbMap[method]} ${label} (${SERVICE_NAME}).`;
}

function isProtectedRoute(routePath: string, source: string): boolean {
  if (
    PUBLIC_PREFIXES.some((p) => routePath === p || routePath.startsWith(p))
  ) {
    return false;
  }
  return /\bgetSession\b|\bverifyGuildAccess\b|\brequire/i.test(source);
}

function scanFilesystemApiRoutes(): DiscoveredRouteEndpoint[] | null {
  try {
    const apiRoot = path.join(process.cwd(), "src", "app", "api");
    if (!fs.existsSync(apiRoot)) return null;
    const files = walkRouteFiles(apiRoot).sort();
    if (files.length === 0) return null;

    const endpoints: DiscoveredRouteEndpoint[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      const routePath = filePathToApiRoute(apiRoot, file);
      const methods = extractExportedMethods(source);
      const isProtected = isProtectedRoute(routePath, source);
      const descMatch = source.match(/@route-desc:?\s*(.+)/i);
      const customDesc = descMatch ? descMatch[1].trim() : null;

      for (const method of methods) {
        endpoints.push({
          method,
          path: routePath,
          service: SERVICE_NAME,
          description: customDesc || humanizeDescription(method, routePath),
          protected: isProtected,
        });
      }
    }
    return endpoints.length > 0 ? endpoints : null;
  } catch {
    return null;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var _sseRoleLogicAutoRoutesCache:
    | {
        mode: "auto-fs" | "build-manifest";
        endpoints: DiscoveredRouteEndpoint[];
        expiresAt: number;
      }
    | undefined;
}

/**
 * Automatically discovers every Next.js App Router API route & HTTP method:
 * 1. Scans `src/app/api/ ** /route.ts` live from disk (works in dev & Vercel via outputFileTracingIncludes).
 * 2. Falls back to the auto-generated build-time manifest (`src/lib/generated-api-routes.json`).
 */
export function discoverRoleLogicApiEndpoints(forceRefresh = false): {
  mode: "auto-fs" | "build-manifest";
  endpoints: DiscoveredRouteEndpoint[];
} {
  const cached = globalThis._sseRoleLogicAutoRoutesCache;
  if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
    return { mode: cached.mode, endpoints: cached.endpoints };
  }

  const live = scanFilesystemApiRoutes();
  if (live && live.length > 0) {
    globalThis._sseRoleLogicAutoRoutesCache = {
      mode: "auto-fs",
      endpoints: live,
      expiresAt: Date.now() + 15_000,
    };
    return { mode: "auto-fs", endpoints: live };
  }

  const fallbackList: DiscoveredRouteEndpoint[] = Array.isArray(
    generatedManifest?.endpoints
  )
    ? (generatedManifest.endpoints as DiscoveredRouteEndpoint[])
    : [];

  globalThis._sseRoleLogicAutoRoutesCache = {
    mode: "build-manifest",
    endpoints: fallbackList,
    expiresAt: Date.now() + 60_000,
  };
  return { mode: "build-manifest", endpoints: fallbackList };
}

export function getGroupedRoutes(
  endpoints: DiscoveredRouteEndpoint[]
): GroupedRouteItem[] {
  const map = new Map<string, GroupedRouteItem>();
  for (const ep of endpoints) {
    const existing = map.get(ep.path);
    if (existing) {
      if (!existing.methods.includes(ep.method)) {
        existing.methods.push(ep.method);
      }
    } else {
      map.set(ep.path, {
        path: ep.path,
        methods: [ep.method],
        protected: ep.protected,
        description: ep.description,
      });
    }
  }
  return Array.from(map.values());
}

function normalizePath(raw: string): string {
  let p = raw.trim();
  if (/^https?:\/\//i.test(p)) {
    try {
      p = new URL(p).pathname;
    } catch {
      /* keep raw */
    }
  }
  const qIdx = p.indexOf("?");
  if (qIdx >= 0) p = p.slice(0, qIdx);
  if (!p.startsWith("/")) p = `/${p}`;
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

export function parseEndpointPattern(raw: string): {
  method: string | null;
  path: string;
} | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(GET|POST|PATCH|PUT|DELETE|ANY|\*)\s+(.+)$/i);
  if (match) {
    const m = match[1].toUpperCase();
    return {
      method: m === "ANY" || m === "*" ? null : m,
      path: normalizePath(match[2]),
    };
  }
  if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) {
    return { method: null, path: normalizePath(trimmed) };
  }
  return null;
}

export function matchPathPattern(
  patternPath: string,
  actualPath: string
): boolean {
  const pNorm = normalizePath(patternPath);
  const aNorm = normalizePath(actualPath);
  if (pNorm === aNorm) return true;

  const pSegs = pNorm.split("/").filter(Boolean);
  const aSegs = aNorm.split("/").filter(Boolean);

  for (let i = 0; i < pSegs.length; i++) {
    const ps = pSegs[i];
    if (ps === "*" || /^\[\.\.\.[^\]]+\]$/.test(ps)) {
      return true;
    }
    if (i >= aSegs.length) return false;
    const isDynamic =
      (/^\[[^\]]+\]$/.test(ps) && !ps.startsWith("[...")) ||
      ps.startsWith(":");
    if (isDynamic) continue;
    if (ps.toLowerCase() !== aSegs[i].toLowerCase()) return false;
  }

  return pSegs.length === aSegs.length;
}

export function matchEndpointPattern(
  rawPattern: string,
  method: string,
  pathname: string
): boolean {
  const parsed = parseEndpointPattern(rawPattern);
  if (!parsed) return false;
  if (parsed.method && parsed.method !== method.toUpperCase()) {
    return false;
  }
  return matchPathPattern(parsed.path, pathname);
}

/**
 * Checks whether an SSE Accounts scope endpoint entry matches ANY auto-discovered
 * RoleLogic API endpoint.
 */
export function isRoleLogicEndpointPattern(rawPattern: string): boolean {
  const parsed = parseEndpointPattern(rawPattern);
  if (!parsed) return false;
  const { endpoints } = discoverRoleLogicApiEndpoints(false);
  return endpoints.some(
    (ep) =>
      (!parsed.method || parsed.method === ep.method) &&
      matchPathPattern(parsed.path, ep.path)
  );
}
