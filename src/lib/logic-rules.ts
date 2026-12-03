/**
 * Shared RoleLogic rules (safe for client + server: no Node/DB imports).
 *
 * A rule is a list of GROUPS. Each group has its own operator that applies only
 * to the roles inside that group. The groups are then combined with one
 * rule-level operator:
 *
 *   (Gamer AND Artist)  OR  (Staff)      groupOperator = OR
 *    └ group 1 (AND) ┘      └ group 2 ┘
 *
 * `evaluateLogic` mirrors `RoleLogicEngine._matches` in the Python bot exactly.
 */

export type LogicOperator = "AND" | "OR";

export interface LogicGroupDTO {
  /** Stable id used for drag & drop and React keys. */
  id: string;
  name: string;
  operator: LogicOperator;
  roleIds: string[];
}

export const MAX_LOGIC_GROUPS = 8;
export const MAX_ROLES_PER_GROUP = 25;
export const MAX_GROUP_NAME = 40;

export const LEGACY_GROUP_NAME = "Conditions";

/** Old single-condition rules are presented (and re-saved) as one group. */
export function legacyToGroups(
  operator: LogicOperator,
  roleIds: string[]
): LogicGroupDTO[] {
  return [
    {
      id: "main",
      name: LEGACY_GROUP_NAME,
      operator,
      roleIds: [...roleIds],
    },
  ];
}

/** Case-insensitive key used to detect duplicate group names. */
export function groupNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Mirrors the bot: empty groups are ignored, and a rule with no usable group
 * never matches.
 */
export function evaluateLogic(
  groups: Array<Pick<LogicGroupDTO, "operator" | "roleIds">>,
  groupOperator: LogicOperator,
  held: ReadonlySet<string>
): boolean {
  const results: boolean[] = [];
  for (const g of groups) {
    if (g.roleIds.length === 0) continue;
    results.push(
      g.operator === "AND"
        ? g.roleIds.every((id) => held.has(id))
        : g.roleIds.some((id) => held.has(id))
    );
  }
  if (results.length === 0) return false;
  return groupOperator === "AND" ? results.every(Boolean) : results.some(Boolean);
}

/** Per-group result, used by the simulator to show *why* a rule matched. */
export function evaluateGroups(
  groups: Array<Pick<LogicGroupDTO, "id" | "operator" | "roleIds">>,
  held: ReadonlySet<string>
): Array<{ id: string; matched: boolean; empty: boolean }> {
  return groups.map((g) => {
    if (g.roleIds.length === 0) return { id: g.id, matched: false, empty: true };
    const matched =
      g.operator === "AND"
        ? g.roleIds.every((id) => held.has(id))
        : g.roleIds.some((id) => held.has(id));
    return { id: g.id, matched, empty: false };
  });
}

/** Human readable expression, e.g. `(@Gamer AND @Artist) OR (@Staff)`. */
export function describeLogic(
  groups: Array<Pick<LogicGroupDTO, "operator" | "roleIds">>,
  groupOperator: LogicOperator,
  nameOf: (roleId: string) => string
): string {
  const parts = groups
    .filter((g) => g.roleIds.length > 0)
    .map((g) => {
      const inner = g.roleIds.map((id) => `@${nameOf(id)}`).join(` ${g.operator} `);
      return groups.length > 1 ? `(${inner})` : inner;
    });
  return parts.join(` ${groupOperator} `);
}

/** Flat, de-duplicated list of every condition role in order of appearance. */
export function allConditionRoleIds(
  groups: Array<Pick<LogicGroupDTO, "roleIds">>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of groups) {
    for (const id of g.roleIds) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}
