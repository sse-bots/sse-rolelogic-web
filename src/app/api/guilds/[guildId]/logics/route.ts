import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import {
  fetchBotGuildIdSet,
  fetchGuildDiscordContext,
  verifyGuildAccess,
} from "@/lib/discord";
import {
  enqueueBotSyncJob,
  getRoleLogicCollections,
  snowflakeToLong,
} from "@/lib/mongodb";
import {
  groupsInputSchema,
  mapLogicDoc,
  snowflakeSchema,
  validateLogicConditions,
  type GroupInput,
} from "@/lib/logic";
import { legacyToGroups } from "@/lib/logic-rules";

// @route-desc: Read, create, update, pause and delete grouped RoleLogic rules.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const operatorSchema = z.enum(["AND", "OR"]);
const nameSchema = z
  .string()
  .trim()
  .min(2, "Logic name must be at least 2 characters.")
  .max(60, "Logic name cannot exceed 60 characters.");

/**
 * Create body. New clients send `groups` + `groupOperator`. The previous flat
 * shape (`operator` + `conditionRoleIds`) is still accepted and stored as a
 * single group so existing integrations keep working.
 */
const createLogicSchema = z.object({
  name: nameSchema,
  targetRoleId: snowflakeSchema,
  groups: groupsInputSchema.optional(),
  groupOperator: operatorSchema.optional().default("AND"),
  operator: operatorSchema.optional(),
  conditionRoleIds: z.array(snowflakeSchema).min(1).max(25).optional(),
  enabled: z.boolean().optional().default(true),
});

const patchLogicSchema = z.object({
  id: z.string().trim().min(1),
  name: nameSchema.optional(),
  targetRoleId: snowflakeSchema.optional(),
  groups: groupsInputSchema.optional(),
  groupOperator: operatorSchema.optional(),
  operator: operatorSchema.optional(),
  conditionRoleIds: z.array(snowflakeSchema).min(1).max(25).optional(),
  enabled: z.boolean().optional(),
});

type Ctx = { params: Promise<{ guildId: string }> };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

function flatToGroups(
  operator: "AND" | "OR" | undefined,
  ids: string[] | undefined
): GroupInput[] | undefined {
  if (!ids) return undefined;
  return legacyToGroups(operator || "OR", ids).map((g) => ({
    id: g.id,
    name: g.name,
    operator: g.operator,
    roleIds: g.roleIds,
  }));
}

/**
 * GET — everything the Create/Edit logic pages need in one request: live roles,
 * bot permissions, and (with `?id=`) the rule being edited. Also returns the
 * names already in use so the form can warn before saving.
 */
export async function GET(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const botGuilds = await fetchBotGuildIdSet();
  if (!botGuilds.has(guildId)) {
    return fail("SSE RoleLogic isn't in this server yet. Invite the bot first.", 404);
  }

  const id = (new URL(req.url).searchParams.get("id") || "").trim();
  const { logics } = await getRoleLogicCollections();
  const [discordCtx, docs] = await Promise.all([
    fetchGuildDiscordContext(guildId),
    logics.find({ guild_id: guildId }).sort({ created_at: 1 }).toArray(),
  ]);

  if (discordCtx.roles.length === 0) {
    return fail(
      "Couldn't read this server's roles from Discord. Check the bot is in the server and try again.",
      502
    );
  }

  const mapped = docs.map((d) => mapLogicDoc(d, guildId));
  const logic = id ? mapped.find((l) => l.id === id) || null : null;
  if (id && !logic) return fail("Logic rule not found.", 404);

  return NextResponse.json(
    {
      guild: discordCtx.guild || { id: guildId, name: access.guildName, iconUrl: null },
      roles: discordCtx.roles,
      botCheck: discordCtx.botCheck,
      logic,
      // Only names are needed for client-side duplicate warnings.
      existingNames: mapped.map((l) => ({ id: l.id, name: l.name })),
    },
    { headers: NO_STORE }
  );
}

export async function POST(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = createLogicSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid logic rule.", 400);
  }
  const d = parsed.data;

  const groups = d.groups ?? flatToGroups(d.operator, d.conditionRoleIds);
  if (!groups) return fail("Add at least one condition group.", 400);

  const discordCtx = await fetchGuildDiscordContext(guildId);
  if (discordCtx.roles.length === 0) {
    return fail(
      "Couldn't read this server's roles from Discord. Check the bot is in the server and try again.",
      502
    );
  }
  if (!discordCtx.botCheck.hasManageRoles || !discordCtx.botCheck.botTopRoleId) {
    return fail("The bot needs Manage Roles and a valid role position in this server.", 400);
  }
  const checked = validateLogicConditions({
    targetRoleId: d.targetRoleId,
    groups,
    groupOperator: d.groupOperator,
    roles: discordCtx.roles,
  });
  if (!checked.ok) return fail(checked.error, 400);

  const nameKey = d.name.trim().toLowerCase();
  const { logics } = await getRoleLogicCollections();
  const exists = await logics.findOne({ guild_id: guildId, name_key: nameKey });
  if (exists) {
    return fail(`A RoleLogic rule named "${d.name}" already exists in this server.`, 409);
  }

  const now = new Date();
  const id = crypto.randomBytes(16).toString("hex");
  await logics.insertOne({
    _id: id as unknown as never,
    guild_id: guildId,
    name: d.name.trim(),
    name_key: nameKey,
    target_role_id: snowflakeToLong(d.targetRoleId),
    ...checked.value,
    enabled: d.enabled,
    created_by: sess.user.discordId || sess.user.sub,
    created_at: now,
    updated_at: now,
  });

  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({
      guildId,
      action: "reconcile_guild",
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  } catch (error) {
    await logics.deleteOne({ _id: id as unknown as never, guild_id: guildId });
    throw error;
  }
  return NextResponse.json({ ok: true, id, syncJobId: jobId }, { status: 201, headers: NO_STORE });
}

export async function PATCH(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const body = await req.json().catch(() => null);
  const parsed = patchLogicSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Invalid update data.", 400);
  }

  const d = parsed.data;
  const { logics } = await getRoleLogicCollections();
  const existing = await logics.findOne({
    _id: d.id as unknown as never,
    guild_id: guildId,
  });
  if (!existing) return fail("Logic rule not found.", 404);

  const updates: Record<string, unknown> = { updated_at: new Date() };

  if (d.name !== undefined) {
    const nextKey = d.name.trim().toLowerCase();
    if (nextKey !== String(existing.name_key || "")) {
      const clash = await logics.findOne({
        guild_id: guildId,
        name_key: nextKey,
        _id: { $ne: d.id as unknown as never },
      });
      if (clash) return fail(`Another logic rule is already named "${d.name}".`, 409);
    }
    updates.name = d.name.trim();
    updates.name_key = nextKey;
  }

  // A pause/resume-only toggle skips the Discord lookups entirely.
  const touchesConditions =
    d.targetRoleId !== undefined ||
    d.groups !== undefined ||
    d.groupOperator !== undefined ||
    d.operator !== undefined ||
    d.conditionRoleIds !== undefined;

  if (touchesConditions) {
    const current = mapLogicDoc(existing, guildId);
    const nextGroups: GroupInput[] =
      d.groups ??
      flatToGroups(d.operator, d.conditionRoleIds) ??
      current.groups.map((g) => ({
        id: g.id,
        name: g.name,
        // Legacy `operator` on its own changes the operator of a single-group rule.
        operator: current.groups.length === 1 && d.operator ? d.operator : g.operator,
        roleIds: g.roleIds,
      }));
    const nextTarget = d.targetRoleId ?? current.targetRoleId;

    const discordCtx = await fetchGuildDiscordContext(guildId);
    if (discordCtx.roles.length === 0) {
      return fail("Couldn't read this server's roles from Discord. Try again in a moment.", 502);
    }
    if (!discordCtx.botCheck.hasManageRoles || !discordCtx.botCheck.botTopRoleId) {
      return fail("The bot needs Manage Roles and a valid role position in this server.", 400);
    }
    const checked = validateLogicConditions({
      targetRoleId: nextTarget,
      groups: nextGroups,
      groupOperator: d.groupOperator ?? current.groupOperator,
      roles: discordCtx.roles,
    });
    if (!checked.ok) return fail(checked.error, 400);

    updates.target_role_id = snowflakeToLong(nextTarget);
    Object.assign(updates, checked.value);
  }

  if (d.enabled !== undefined) updates.enabled = d.enabled;

  await logics.updateOne({ _id: d.id as unknown as never, guild_id: guildId }, { $set: updates });

  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({
      guildId,
      action: "reconcile_guild",
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  } catch (error) {
    await logics.replaceOne({ _id: d.id as unknown as never, guild_id: guildId }, existing);
    throw error;
  }
  return NextResponse.json({ ok: true, syncJobId: jobId }, { headers: NO_STORE });
}

export async function DELETE(req: Request, context: Ctx) {
  const sess = await getSession();
  if (!sess) return fail("Unauthorized", 401);
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;
  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) return fail(access.error, access.status);

  const id = (new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return fail("Logic id is required.", 400);

  const { logics } = await getRoleLogicCollections();
  const removed = await logics.findOneAndDelete({ _id: id as unknown as never, guild_id: guildId });
  if (!removed) return fail("Logic rule not found.", 404);

  let jobId: string;
  try {
    jobId = await enqueueBotSyncJob({
      guildId,
      action: "reconcile_guild",
      requestedBy: sess.user.discordId || sess.user.sub,
    });
  } catch (error) {
    await logics.insertOne(removed);
    throw error;
  }
  return NextResponse.json({ ok: true, syncJobId: jobId }, { headers: NO_STORE });
}
