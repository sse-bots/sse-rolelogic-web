import crypto from "crypto";
import { z } from "zod";
import type { Document } from "mongodb";
import { snowflakeToLong, snowflakeToString } from "./mongodb";
import {
  LEGACY_GROUP_NAME,
  MAX_GROUP_NAME,
  MAX_LOGIC_GROUPS,
  MAX_ROLES_PER_GROUP,
  allConditionRoleIds,
  groupNameKey,
  legacyToGroups,
  type LogicGroupDTO,
  type LogicOperator,
} from "./logic-rules";
import type { DiscordRoleDTO, RoleLogicRuleDTO } from "./types";

export const snowflakeSchema = z
  .string()
  .trim()
  .regex(/^\d{15,22}$/, "Invalid Discord role ID.");

export const groupInputSchema = z.object({
  id: z.string().trim().max(40).optional(),
  name: z
    .string()
    .trim()
    .min(1, "Every group needs a name.")
    .max(MAX_GROUP_NAME, `Group names can be at most ${MAX_GROUP_NAME} characters.`),
  operator: z.enum(["AND", "OR"]),
  roleIds: z
    .array(snowflakeSchema)
    .min(1, "Every group needs at least one role.")
    .max(MAX_ROLES_PER_GROUP, `A group can hold at most ${MAX_ROLES_PER_GROUP} roles.`),
});

export type GroupInput = z.infer<typeof groupInputSchema>;

export const groupsInputSchema = z
  .array(groupInputSchema)
  .min(1, "Add at least one condition group.")
  .max(MAX_LOGIC_GROUPS, `A rule can have at most ${MAX_LOGIC_GROUPS} groups.`);

/** Fields stored in Mongo for a rule's conditions. */
export interface StoredConditions {
  groups: Array<{
    id: string;
    name: string;
    operator: LogicOperator;
    role_ids: ReturnType<typeof snowflakeToLong>[];
  }>;
  group_operator: LogicOperator;
  /** Flat union kept for the bot's role-delete cleanup and older readers. */
  condition_role_ids: ReturnType<typeof snowflakeToLong>[];
  /** Flat view of the operator for older readers. */
  operator: LogicOperator;
}

function cmpSnowflake(a: string, b: string): number {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Converts a raw `role_logics` document into the DTO. Rules created before
 * groups existed (or from the Discord wizard) are exposed as a single group,
 * so the editor can open and upgrade them without any migration.
 */
export function mapLogicDoc(d: Document, guildId: string): RoleLogicRuleDTO {
  const flatIds: string[] = Array.isArray(d.condition_role_ids)
    ? d.condition_role_ids.map(snowflakeToString).filter(Boolean)
    : [];
  const legacyOperator: LogicOperator = d.operator === "AND" ? "AND" : "OR";

  let groups: LogicGroupDTO[] = [];
  if (Array.isArray(d.groups) && d.groups.length > 0) {
    groups = (d.groups as Array<Record<string, unknown>>).map((g, i) => ({
      id: typeof g.id === "string" && g.id ? g.id : `g${i + 1}`,
      name:
        typeof g.name === "string" && g.name.trim()
          ? g.name.trim()
          : `Group ${i + 1}`,
      operator: g.operator === "AND" ? "AND" : "OR",
      roleIds: Array.isArray(g.role_ids)
        ? g.role_ids.map(snowflakeToString).filter(Boolean)
        : [],
    }));
  } else {
    groups = legacyToGroups(legacyOperator, flatIds);
  }

  const groupOperator: LogicOperator = d.group_operator === "OR" ? "OR" : "AND";

  return {
    id: String(d._id),
    guildId: String(d.guild_id || guildId),
    name: String(d.name || "Untitled Logic"),
    targetRoleId: snowflakeToString(d.target_role_id),
    operator: groups.length > 1 ? groupOperator : groups[0]?.operator || legacyOperator,
    conditionRoleIds: allConditionRoleIds(groups),
    groups,
    groupOperator,
    enabled: d.enabled !== false,
    createdBy: d.created_by ? String(d.created_by) : null,
    createdAt: d.created_at ? new Date(d.created_at as string | Date).toISOString() : null,
    updatedAt: d.updated_at ? new Date(d.updated_at as string | Date).toISOString() : null,
  };
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Validates grouped conditions against the REAL server and normalises them
 * into the stored shape. The same role may appear in several groups (needed
 * for rules like `(A AND B) OR (A AND C)`), but not twice in the same group.
 */
export function validateLogicConditions(args: {
  targetRoleId: string;
  groups: GroupInput[];
  groupOperator: LogicOperator;
  roles: DiscordRoleDTO[];
}): Result<StoredConditions> {
  const { targetRoleId, groups, groupOperator, roles } = args;
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  const target = roleMap.get(targetRoleId);
  if (!target) return { ok: false, error: "The target role no longer exists in this server." };
  if (!target.assignableByBot) {
    return {
      ok: false,
      error: `@${target.name} can't be assigned by the bot. Check managed roles and the bot's highest role.`,
    };
  }

  const usedNames = new Set<string>();
  const usedIds = new Set<string>();
  const stored: StoredConditions["groups"] = [];

  for (const g of groups) {
    const nameKey = groupNameKey(g.name);
    if (usedNames.has(nameKey)) {
      return { ok: false, error: `Two groups are both called "${g.name}". Rename one of them.` };
    }
    usedNames.add(nameKey);

    // Stable id: keep the client's id when it is valid and unique, else mint one.
    let id = /^[A-Za-z0-9_-]{1,40}$/.test(g.id || "") ? (g.id as string) : "";
    if (!id || usedIds.has(id)) id = `g${crypto.randomBytes(4).toString("hex")}`;
    usedIds.add(id);

    const ids = Array.from(new Set(g.roleIds));
    for (const rid of ids) {
      if (rid === targetRoleId) {
        return {
          ok: false,
          error: `The target role @${target.name} can't also be a condition (group "${g.name}").`,
        };
      }
      if (!roleMap.has(rid)) {
        return {
          ok: false,
          error: `A role in group "${g.name}" no longer exists in this server. Remove it and try again.`,
        };
      }
    }

    stored.push({
      id,
      name: g.name.trim(),
      operator: g.operator,
      role_ids: ids.map(snowflakeToLong),
    });
  }

  const flat = Array.from(
    new Set(groups.flatMap((g) => g.roleIds.map((x) => x.trim())))
  ).sort(cmpSnowflake);

  return {
    ok: true,
    value: {
      groups: stored,
      group_operator: groupOperator,
      condition_role_ids: flat.map(snowflakeToLong),
      operator: stored.length > 1 ? groupOperator : stored[0].operator,
    },
  };
}

export { LEGACY_GROUP_NAME };
