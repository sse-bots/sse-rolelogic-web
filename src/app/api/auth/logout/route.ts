import { NextResponse } from "next/server";
import { SESSION_COOKIE, getCookieSecurityOptions } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  // Same attributes the cookie was created with, otherwise some browsers keep it.
  res.cookies.set(SESSION_COOKIE, "", getCookieSecurityOptions(0));
  return res;
}
