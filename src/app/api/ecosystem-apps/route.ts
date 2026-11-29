import { NextResponse } from "next/server";
import { getAccountsBaseUrl } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const accountsUrl = getAccountsBaseUrl();
  try {
    const res = await fetch(`${accountsUrl}/api/apps`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as { apps?: unknown[] };
      return NextResponse.json(
        { accountsUrl, apps: Array.isArray(data.apps) ? data.apps : [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
  } catch {
    /* fallback below */
  }
  return NextResponse.json(
    { accountsUrl, apps: [] },
    { headers: { "Cache-Control": "no-store" } }
  );
}
