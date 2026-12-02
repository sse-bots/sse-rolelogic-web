// @route-desc: Auto-discovered list of all SSE RoleLogic API URLs and HTTP methods.
import { NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/auth";
import {
  discoverRoleLogicApiEndpoints,
  getGroupedRoutes,
} from "@/lib/auto-route-finder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const refresh = searchParams.get("refresh") === "1";

  const { mode, endpoints } = discoverRoleLogicApiEndpoints(refresh);
  const routes = getGroupedRoutes(endpoints);

  return NextResponse.json(
    {
      ok: true,
      service: "SSE RoleLogic",
      version: "1.1.0",
      discoveryMode: mode,
      baseUrl: getAppBaseUrl(),
      totalRoutes: routes.length,
      totalEndpoints: endpoints.length,
      endpoints,
      routes,
    },
    { status: 200, headers: CORS_HEADERS }
  );
}
