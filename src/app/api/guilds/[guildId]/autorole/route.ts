import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { verifyGuildAccess } from "@/lib/discord";
import { getRoleLogicCollections } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const saveAutoroleSchema = z.object({
  enabled: z.boolean(),
  roleIds: z
    .array(z.string().trim().regex(/^\d{15,22}$/, "Invalid role ID."))
    .max(25),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = saveAutoroleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid autorole settings." },
      { status: 400 }
    );
  }

  const uniqueRoleIds = Array.from(new Set(parsed.data.roleIds));
  const { autoroles } = await getRoleLogicCollections();
  const now = new Date();

  if (uniqueRoleIds.length === 0) {
    await autoroles.deleteOne({ guild_id: guildId });
    return NextResponse.json({
      ok: true,
      autorole: { guildId, enabled: false, roleIds: [], updatedAt: now.toISOString() },
    });
  }

  await autoroles.updateOne(
    { guild_id: guildId },
    {
      $set: {
        role_ids: uniqueRoleIds,
        enabled: parsed.data.enabled,
        updated_at: now,
      },
      $setOnInsert: { created_at: now },
    },
    { upsert: true }
  );

  return NextResponse.json({
    ok: true,
    autorole: {
      guildId,
      enabled: parsed.data.enabled,
      roleIds: uniqueRoleIds,
      updatedAt: now.toISOString(),
    },
  });
}
