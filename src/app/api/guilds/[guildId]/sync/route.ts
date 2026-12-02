import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import { verifyGuildAccess } from "@/lib/discord";
import { enqueueBotSyncJob, getRoleLogicCollections } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const triggerSchema = z.object({
  action: z.enum(["reconcile_guild", "panel_refresh"]).default("reconcile_guild"),
  panelId: z.string().trim().optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const { webSync } = await getRoleLogicCollections();
  const docs = await webSync
    .find({ guild_id: guildId })
    .sort({ created_at: -1 })
    .limit(10)
    .toArray();

  return NextResponse.json(
    {
      jobs: docs.map((s) => ({
        id: String(s._id),
        action: String(s.action || ""),
        panelId: s.panel_id ? String(s.panel_id) : null,
        status: String(s.status || "pending"),
        result: typeof s.result === "string" ? s.result : null,
        error: typeof s.error === "string" ? s.error : null,
        createdAt: s.created_at
          ? new Date(s.created_at as string | Date).toISOString()
          : new Date().toISOString(),
        updatedAt: s.updated_at
          ? new Date(s.updated_at as string | Date).toISOString()
          : new Date().toISOString(),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const body = await req.json().catch(() => ({}));
  const parsed = triggerSchema.safeParse(body);
  const action = parsed.success ? parsed.data.action : "reconcile_guild";

  const jobId = await enqueueBotSyncJob({
    guildId,
    action,
    panelId: parsed.success ? parsed.data.panelId : null,
    requestedBy: sess.user.discordId || sess.user.sub,
  });

  return NextResponse.json({ ok: true, jobId });
}
