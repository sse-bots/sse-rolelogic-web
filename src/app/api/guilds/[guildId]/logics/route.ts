import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import { fetchGuildDiscordContext } from "@/lib/discord";
import { verifyGuildAccess } from "@/lib/discord";
import {
  enqueueBotSyncJob,
  getRoleLogicCollections,
  snowflakeToLong,
  snowflakeToString,
} from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const snowflakeSchema = z
  .string()
  .trim()
  .regex(/^\d{15,22}$/, "Invalid Discord role ID.");

const createLogicSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Logic name must be at least 2 characters.")
    .max(60, "Logic name cannot exceed 60 characters."),
  targetRoleId: snowflakeSchema,
  operator: z.enum(["AND", "OR"]),
  conditionRoleIds: z
    .array(snowflakeSchema)
    .min(1, "Select at least 1 condition role.")
    .max(25),
  enabled: z.boolean().optional().default(true),
});

const patchLogicSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(2).max(60).optional(),
  targetRoleId: snowflakeSchema.optional(),
  operator: z.enum(["AND", "OR"]).optional(),
  conditionRoleIds: z.array(snowflakeSchema).min(1).max(25).optional(),
  enabled: z.boolean().optional(),
});

function validateLogicRoles(
  targetRoleId: string,
  conditionRoleIds: string[],
  roles: Awaited<ReturnType<typeof fetchGuildDiscordContext>>["roles"]
): string | null {
  if (conditionRoleIds.includes(targetRoleId)) {
    return "Target role cannot also be one of the condition roles.";
  }
  const roleMap = new Map(roles.map((role) => [role.id, role]));
  const targetRole = roleMap.get(targetRoleId);
  if (!targetRole) return "The target role no longer exists in this server.";
  if (!targetRole.assignableByBot) {
    return `@${targetRole.name} cannot be assigned by the bot. Check managed roles and the bot's highest role.`;
  }
  for (const id of conditionRoleIds) {
    if (!roleMap.has(id)) return "One of the condition roles no longer exists in this server.";
  }
  return null;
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

  const body = await req.json().catch(() => null);
  const parsed = createLogicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid logic rule." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const uniqueConditions = Array.from(new Set(d.conditionRoleIds));
  const discordCtx = await fetchGuildDiscordContext(guildId);
  if (discordCtx.roles.length === 0) {
    return NextResponse.json({ error: "Couldn't read this server's roles from Discord. Check the bot is in the server and try again." }, { status: 502 });
  }
  if (!discordCtx.botCheck.hasManageRoles || !discordCtx.botCheck.botTopRoleId) {
    return NextResponse.json({ error: "The bot needs Manage Roles and a valid role position in this server." }, { status: 400 });
  }
  const roleError = validateLogicRoles(d.targetRoleId, uniqueConditions, discordCtx.roles);
  if (roleError) return NextResponse.json({ error: roleError }, { status: 400 });

  const nameKey = d.name.trim().toLowerCase();
  const { logics } = await getRoleLogicCollections();
  const exists = await logics.findOne({ guild_id: guildId, name_key: nameKey });
  if (exists) {
    return NextResponse.json(
      { error: `A RoleLogic rule named "${d.name}" already exists in this server.` },
      { status: 409 }
    );
  }

  const now = new Date();
  const id = crypto.randomBytes(16).toString("hex");
  const sortedConditionLongs = uniqueConditions
    .sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0))
    .map(snowflakeToLong);

  const newLogic = {
    _id: id as unknown as never,
    guild_id: guildId,
    name: d.name.trim(),
    name_key: nameKey,
    target_role_id: snowflakeToLong(d.targetRoleId),
    operator: d.operator,
    condition_role_ids: sortedConditionLongs,
    enabled: d.enabled,
    created_by: sess.user.discordId || sess.user.sub,
    created_at: now,
    updated_at: now,
  };
  await logics.insertOne(newLogic);
  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({ guildId, action: "reconcile_guild", requestedBy: sess.user.discordId || sess.user.sub });
  } catch (error) {
    await logics.deleteOne({ _id: id as unknown as never, guild_id: guildId });
    throw error;
  }
  return NextResponse.json({ ok: true, id, syncJobId: jobId }, { status: 201 });
}

export async function PATCH(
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

  const body = await req.json().catch(() => null);
  const parsed = patchLogicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update data." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const { logics } = await getRoleLogicCollections();
  const existing = await logics.findOne({
    _id: d.id as unknown as never,
    guild_id: guildId,
  });
  if (!existing) {
    return NextResponse.json({ error: "Logic rule not found." }, { status: 404 });
  }

  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (d.name !== undefined) {
    const nextKey = d.name.trim().toLowerCase();
    if (nextKey !== String(existing.name_key || "")) {
      const clash = await logics.findOne({
        guild_id: guildId,
        name_key: nextKey,
        _id: { $ne: d.id as unknown as never },
      });
      if (clash) {
        return NextResponse.json(
          { error: `Another logic rule is already named "${d.name}".` },
          { status: 409 }
        );
      }
    }
    updates.name = d.name.trim();
    updates.name_key = nextKey;
  }

  const targetId = d.targetRoleId ?? snowflakeToString(existing.target_role_id);
  const condIds = d.conditionRoleIds
    ? Array.from(new Set(d.conditionRoleIds))
    : (Array.isArray(existing.condition_role_ids) ? existing.condition_role_ids.map(snowflakeToString) : []);
  const discordCtx = await fetchGuildDiscordContext(guildId);
  if (discordCtx.roles.length === 0) {
    return NextResponse.json({ error: "Couldn't read this server's roles from Discord. Try again in a moment." }, { status: 502 });
  }
  if (!discordCtx.botCheck.hasManageRoles || !discordCtx.botCheck.botTopRoleId) {
    return NextResponse.json({ error: "The bot needs Manage Roles and a valid role position in this server." }, { status: 400 });
  }
  const roleError = validateLogicRoles(targetId, condIds, discordCtx.roles);
  if (roleError) return NextResponse.json({ error: roleError }, { status: 400 });

  if (d.targetRoleId) {
    updates.target_role_id = snowflakeToLong(targetId);
  }
  if (d.conditionRoleIds !== undefined) {
    updates.condition_role_ids = condIds
      .sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0))
      .map(snowflakeToLong);
  }
  if (d.operator !== undefined) updates.operator = d.operator;
  if (d.enabled !== undefined) updates.enabled = d.enabled;

  await logics.updateOne(
    { _id: d.id as unknown as never, guild_id: guildId },
    { $set: updates }
  );

  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({ guildId, action: "reconcile_guild", requestedBy: sess.user.discordId || sess.user.sub });
  } catch (error) {
    await logics.replaceOne({ _id: d.id as unknown as never, guild_id: guildId }, existing);
    throw error;
  }
  return NextResponse.json({ ok: true, syncJobId: jobId });
}

export async function DELETE(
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

  const { searchParams } = new URL(req.url);
  const id = (searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ error: "Logic id is required." }, { status: 400 });
  }

  const { logics } = await getRoleLogicCollections();
  const removed = await logics.findOneAndDelete({ _id: id as unknown as never, guild_id: guildId });
  if (!removed) return NextResponse.json({ error: "Logic rule not found." }, { status: 404 });
  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({ guildId, action: "reconcile_guild", requestedBy: sess.user.discordId || sess.user.sub });
  } catch (error) {
    await logics.insertOne(removed);
    throw error;
  }
  return NextResponse.json({ ok: true, syncJobId: jobId });
}
