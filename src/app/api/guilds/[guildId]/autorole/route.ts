import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { fetchGuildDiscordContext, verifyGuildAccess } from "@/lib/discord";
import { getRoleLogicCollections, snowflakeToString } from "@/lib/mongodb";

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
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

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

  // Validate against the real server: roles must exist, and any role that is
  // being ADDED must be assignable by the bot (already-saved roles may stay so
  // they can still be removed after a hierarchy change).
  if (uniqueRoleIds.length > 0) {
    const ctx = await fetchGuildDiscordContext(guildId);
    if (ctx.roles.length === 0) {
      return NextResponse.json(
        { error: "Couldn't read this server's roles from Discord. Try again in a moment." },
        { status: 502 }
      );
    }
    const roleMap = new Map(ctx.roles.map((r) => [r.id, r]));
    const current = await autoroles.findOne({ guild_id: guildId });
    const alreadySaved = new Set(
      current && Array.isArray(current.role_ids)
        ? current.role_ids.map(snowflakeToString)
        : []
    );
    for (const id of uniqueRoleIds) {
      const role = roleMap.get(id);
      if (!role) {
        return NextResponse.json(
          { error: "One of the selected roles no longer exists in this server." },
          { status: 400 }
        );
      }
      if (!role.assignableByBot && !alreadySaved.has(id)) {
        return NextResponse.json(
          { error: `@${role.name} can't be assigned by the bot (managed, @everyone, or above the bot's highest role).` },
          { status: 400 }
        );
      }
    }
  }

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
