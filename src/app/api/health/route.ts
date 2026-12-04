// @route-desc: Lightweight liveness probe (no auth, no database access).
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ok: true, service: "SSE RoleLogic", time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
