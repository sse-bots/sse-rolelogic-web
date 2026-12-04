import type { LogicGroupDTO } from "./logic-rules";

export interface DiscordGuildSummary {
  id: string;
  name: string;
  icon: string | null;
  iconUrl: string | null;
  owner: boolean;
  permissions: string;
  botInstalled: boolean;
  logicCount: number;
  autoroleCount: number;
  panelCount: number;
}

export interface DiscordRoleDTO {
  id: string;
  name: string;
  color: number;
  hexColor: string;
  position: number;
  managed: boolean;
  isDefault: boolean;
  assignableByBot: boolean;
  aboveBotCeiling: boolean;
}

export interface DiscordChannelDTO {
  id: string;
  name: string;
  type: number;
  position: number;
  parentId: string | null;
}

export interface BotPermissionsCheck {
  hasManageRoles: boolean;
  hasViewChannel: boolean;
  hasSendMessages: boolean;
  hasEmbedLinks: boolean;
  hasReadHistory: boolean;
  hasAddReactions: boolean;
  botTopRoleId: string | null;
  botTopRoleName: string | null;
  botTopRolePosition: number;
}

export interface RoleLogicRuleDTO {
  id: string;
  guildId: string;
  name: string;
  targetRoleId: string;
  /**
   * Legacy/flat view kept for older UI code: for a single-group rule this is the
   * group's operator, for multi-group rules it is the group-combining operator.
   */
  operator: "AND" | "OR";
  /** Flat, de-duplicated union of every group's roles. */
  conditionRoleIds: string[];
  /** Ordered condition groups (legacy rules are exposed as one group). */
  groups: LogicGroupDTO[];
  /** How the groups combine with each other. */
  groupOperator: "AND" | "OR";
  enabled: boolean;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AutoroleConfigDTO {
  guildId: string;
  enabled: boolean;
  roleIds: string[];
  updatedAt: string | null;
}

export interface ReactionRoleOptionDTO {
  role_id: string;
  emoji: string;
  label: string;
  description: string;
  group: string;
  group_mode: "exclusive" | "multi";
  max_select: number;
  /** Fewest roles a member must keep in this group (0 = no minimum). */
  min_select: number;
}

/** A custom emoji of the server, used for `:name:` shortcuts and the emoji picker. */
export interface DiscordEmojiDTO {
  id: string;
  name: string;
  animated: boolean;
  available: boolean;
  imageUrl: string;
}

export interface ReactionRolePanelDTO {
  panelId: string;
  guildId: string;
  channelId: string;
  messageId: string;
  pendingSync: boolean;
  title: string;
  description: string;
  mode: "reaction" | "buttons" | "dropdown";
  messageType: "embed" | "plain";
  /** Show the automatic "Default / role list" in the message. */
  showRoleList: boolean;
  /** false = paused: no roles are given or removed until resumed. */
  active: boolean;
  /** Saved but not posted to Discord yet. */
  draft: boolean;
  /** Lives on an existing message instead of a message the bot posted. */
  attached: boolean;
  options: ReactionRoleOptionDTO[];
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SyncJobDTO {
  id: string;
  action: string;
  panelId: string | null;
  status: "pending" | "processing" | "done" | "error";
  result: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditOverviewDTO {
  managedAssignmentsCount: number;
  reactionAssignmentsCount: number;
  recentManaged: Array<{
    memberId: string;
    roleId: string;
    addedAt: string | null;
  }>;
  recentReaction: Array<{
    memberId: string;
    panelId: string;
    roleId: string;
    createdAt: string | null;
  }>;
  recentSyncJobs: SyncJobDTO[];
}
