import {
  groupKey,
  type GroupMode,
  type PanelMode,
} from "@/lib/panel-rules";
import type { ReactionRoleOptionDTO, ReactionRolePanelDTO } from "@/lib/types";

/**
 * The editor edits *groups* and *options* separately so every role in a group
 * always shares one selection mode/limit (the bot requires this). They are
 * flattened back into the bot's per-option shape only when saving.
 */
export interface DraftGroup {
  id: string;
  name: string;
  mode: GroupMode;
  /** Fewest roles a member must keep (0 = no minimum). */
  min: number;
  /** Most roles a member may hold from this group. */
  max: number;
}

export interface DraftOption {
  key: string;
  roleId: string;
  emoji: string;
  label: string;
  description: string;
  groupId: string;
}

let counter = 0;
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export function newGroup(name = "default"): DraftGroup {
  return { id: uid("g"), name, mode: "multi", min: 0, max: 25 };
}

export function newOption(groupId: string): DraftOption {
  return {
    key: uid("o"),
    roleId: "",
    emoji: "",
    label: "",
    description: "",
    groupId,
  };
}

export function draftsFromPanel(panel: ReactionRolePanelDTO): {
  groups: DraftGroup[];
  options: DraftOption[];
} {
  const groups: DraftGroup[] = [];
  const byKey = new Map<string, DraftGroup>();
  const options: DraftOption[] = [];

  for (const o of panel.options) {
    const k = groupKey(o.group);
    let g = byKey.get(k);
    if (!g) {
      g = {
        id: uid("g"),
        name: k,
        mode: o.group_mode,
        min: o.group_mode === "exclusive" ? Math.min(1, o.min_select || 0) : Math.max(0, Math.min(25, o.min_select || 0)),
        max: o.group_mode === "exclusive" ? 1 : Math.max(1, Math.min(25, o.max_select || 25)),
      };
      byKey.set(k, g);
      groups.push(g);
    }
    options.push({
      key: uid("o"),
      roleId: o.role_id,
      emoji: o.emoji || "",
      label: o.label || "",
      description: o.description || "",
      groupId: g.id,
    });
  }

  if (groups.length === 0) groups.push(newGroup());
  return { groups, options };
}

/** Flatten editor state into the per-option documents the API/bot expect. */
export function flattenDrafts(
  mode: PanelMode,
  groups: DraftGroup[],
  options: DraftOption[]
): ReactionRoleOptionDTO[] {
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const fallback = groups[0];
  return options.map((o) => {
    const g = groupMap.get(o.groupId) || fallback;
    return {
      role_id: o.roleId,
      emoji: o.emoji.trim(),
      // Emoji panels have no label field; a blank label makes the server use the role name.
      label: o.label.trim(),
      description: mode === "dropdown" ? o.description.trim() : "",
      group: groupKey(g.name),
      group_mode: g.mode,
      max_select: g.mode === "exclusive" ? 1 : Math.max(1, Math.min(25, g.max)),
      min_select: g.mode === "exclusive" ? Math.min(1, g.min) : Math.max(0, Math.min(25, g.min)),
    };
  });
}
