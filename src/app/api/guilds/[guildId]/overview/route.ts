import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  buildBotInviteUrl,
  fetchBotGuildIdSet,
  fetchGuildDiscordContext,
  verifyGuildAccess,
} from "@/lib/discord";
import { getRoleLogicCollections, snowflakeToString } from "@/lib/mongodb";
import type {
  AuditOverviewDTO,
  AutoroleConfigDTO,
  ReactionRoleOptionDTO,
  ReactionRolePanelDTO,
  RoleLogicRuleDTO,
  SyncJobDTO,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ guildId: string }> }
) {
  const sess = await getSession();
  if (!sess) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { guildId } = await context.params;
  const access = await verifyGuildAccess(sess, guildId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: 403 });
  }

  const botGuilds = await fetchBotGuildIdSet();
  const botInstalled = botGuilds.has(guildId);

  if (!botInstalled) {
    return NextResponse.json(
      {
        botInstalled: false,
        guild: { id: guildId, name: access.guildName, iconUrl: null },
        inviteUrl: buildBotInviteUrl(guildId),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const [discordCtx, cols] = await Promise.all([
    fetchGuildDiscordContext(guildId),
    getRoleLogicCollections(),
  ]);

  const [
    logicDocs,
    autoroleDoc,
    panelDocs,
    managedCount,
    reactionCount,
    recentManagedDocs,
    recentReactionDocs,
    syncDocs,
  ] = await Promise.all([
    cols.logics.find({ guild_id: guildId }).sort({ created_at: 1 }).toArray(),
    cols.autoroles.findOne({ guild_id: guildId }),
    cols.panels.find({ guild_id: guildId }).sort({ created_at: 1 }).toArray(),
    cols.managed.countDocuments({ guild_id: guildId }),
    cols.panelAssignments.countDocuments({ guild_id: guildId }),
    cols.managed
      .find({ guild_id: guildId })
      .sort({ added_at: -1 })
      .limit(25)
      .toArray(),
    cols.panelAssignments
      .find({ guild_id: guildId })
      .sort({ created_at: -1 })
      .limit(25)
      .toArray(),
    cols.webSync
      .find({ guild_id: guildId })
      .sort({ created_at: -1 })
      .limit(15)
      .toArray(),
  ]);

  const logics: RoleLogicRuleDTO[] = logicDocs.map((d) => ({
    id: String(d._id),
    guildId: String(d.guild_id || guildId),
    name: String(d.name || "Untitled Logic"),
    targetRoleId: snowflakeToString(d.target_role_id),
    operator: d.operator === "AND" ? "AND" : "OR",
    conditionRoleIds: Array.isArray(d.condition_role_ids)
      ? d.condition_role_ids.map(snowflakeToString).filter(Boolean)
      : [],
    enabled: d.enabled !== false,
    createdBy: d.created_by ? String(d.created_by) : null,
    createdAt: d.created_at
      ? new Date(d.created_at as string | Date).toISOString()
      : null,
    updatedAt: d.updated_at
      ? new Date(d.updated_at as string | Date).toISOString()
      : null,
  }));

  const autorole: AutoroleConfigDTO = {
    guildId,
    enabled: autoroleDoc ? autoroleDoc.enabled !== false : false,
    roleIds:
      autoroleDoc && Array.isArray(autoroleDoc.role_ids)
        ? autoroleDoc.role_ids.map(snowflakeToString).filter(Boolean)
        : [],
    updatedAt: autoroleDoc?.updated_at
      ? new Date(autoroleDoc.updated_at as string | Date).toISOString()
      : null,
  };

  const panels: ReactionRolePanelDTO[] = panelDocs.map((p) => {
    const msgId = String(p.message_id || "");
    const rawOptions = Array.isArray(p.options) ? p.options : [];
    const options: ReactionRoleOptionDTO[] = rawOptions.map(
      (opt: Record<string, unknown>) => ({
        role_id: snowflakeToString(opt.role_id),
        emoji: typeof opt.emoji === "string" ? opt.emoji : "",
        label: typeof opt.label === "string" ? opt.label : "Role",
        description:
          typeof opt.description === "string" ? opt.description : "",
        group: typeof opt.group === "string" ? opt.group : "default",
        group_mode: opt.group_mode === "exclusive" ? "exclusive" : "multi",
        max_select: Number(opt.max_select || 25),
      })
    );
    return {
      panelId: String(p.panel_id || ""),
      guildId: String(p.guild_id || guildId),
      channelId: snowflakeToString(p.channel_id),
      messageId: msgId,
      pendingSync: msgId.startsWith("pending"),
      title: String(p.title || "Choose your roles"),
      description: String(p.description || ""),
      mode:
        p.mode === "reaction" || p.mode === "dropdown" ? p.mode : "buttons",
      messageType: p.message_type === "plain" ? "plain" : "embed",
      options,
      createdBy: p.created_by ? String(p.created_by) : null,
      createdAt: p.created_at
        ? new Date(p.created_at as string | Date).toISOString()
        : null,
      updatedAt: p.updated_at
        ? new Date(p.updated_at as string | Date).toISOString()
        : null,
    };
  });

  const recentSyncJobs: SyncJobDTO[] = syncDocs.map((s) => ({
    id: String(s._id),
    action: String(s.action || ""),
    panelId: s.panel_id ? String(s.panel_id) : null,
    status:
      s.status === "processing" || s.status === "done" || s.status === "error"
        ? s.status
        : "pending",
    result: typeof s.result === "string" ? s.result : null,
    error: typeof s.error === "string" ? s.error : null,
    createdAt: s.created_at
      ? new Date(s.created_at as string | Date).toISOString()
      : new Date().toISOString(),
    updatedAt: s.updated_at
      ? new Date(s.updated_at as string | Date).toISOString()
      : new Date().toISOString(),
  }));

  const audit: AuditOverviewDTO = {
    managedAssignmentsCount: managedCount,
    reactionAssignmentsCount: reactionCount,
    recentManaged: recentManagedDocs.map((m) => ({
      memberId: snowflakeToString(m.member_id),
      roleId: snowflakeToString(m.role_id),
      addedAt: m.added_at
        ? new Date(m.added_at as string | Date).toISOString()
        : null,
    })),
    recentReaction: recentReactionDocs.map((r) => ({
      memberId: snowflakeToString(r.member_id),
      panelId: String(r.panel_id || ""),
      roleId: snowflakeToString(r.role_id),
      createdAt: r.created_at
        ? new Date(r.created_at as string | Date).toISOString()
        : null,
    })),
    recentSyncJobs,
  };

  return NextResponse.json(
    {
      botInstalled: true,
      guild: discordCtx.guild || {
        id: guildId,
        name: access.guildName,
        iconUrl: null,
      },
      roles: discordCtx.roles,
      channels: discordCtx.channels,
      botCheck: discordCtx.botCheck,
      logics,
      autorole,
      panels,
      audit,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
