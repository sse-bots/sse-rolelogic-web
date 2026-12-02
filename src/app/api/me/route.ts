import { NextResponse } from "next/server";
import { getAccountsBaseUrl, getSession } from "@/lib/auth";
import { buildBotInviteUrl } from "@/lib/discord";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const sess = await getSession();
  return NextResponse.json(
    {
      authenticated: Boolean(sess),
      user: sess?.user || null,
      scopes: sess?.scopes ?? [],
      accountsUrl: getAccountsBaseUrl(),
      botInviteUrl: buildBotInviteUrl(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
