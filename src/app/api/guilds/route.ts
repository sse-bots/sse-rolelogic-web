import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { enforceRoleLogicEndpointScope } from "@/lib/scope-enforcement";
import {
  SessionExpiredError,
  buildBotInviteUrl,
  fetchBotGuildIdSet,
  fetchUserManageableGuilds,
  guildIconUrl,
} from "@/lib/discord";
import { getRoleLogicCollections } from "@/lib/mongodb";
import type { DiscordGuildSummary } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sess = await getSession();
  if (!sess) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const scopeGuard = await enforceRoleLogicEndpointScope(req, sess);
  if (!scopeGuard.ok) return scopeGuard.response;

  let rawGuilds: Awaited<ReturnType<typeof fetchUserManageableGuilds>>;
  let botGuildIds: Set<string>;
  try {
    [rawGuilds, botGuildIds] = await Promise.all([
      fetchUserManageableGuilds(sess),
      fetchBotGuildIdSet(),
    ]);
  } catch (err) {
    if (err instanceof SessionExpiredError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }

  const guildIds = rawGuilds.map((g) => g.id);
  const logicMap = new Map<string, number>();
  const autoroleMap = new Map<string, number>();
  const panelMap = new Map<string, number>();

  if (guildIds.length > 0) {
    try {
      const { logics, autoroles, panels } = await getRoleLogicCollections();
      const [logicAgg, autoDocs, panelAgg] = await Promise.all([
        logics
          .aggregate([
            { $match: { guild_id: { $in: guildIds } } },
            { $group: { _id: "$guild_id", count: { $sum: 1 } } },
          ])
          .toArray(),
        autoroles
          .find({ guild_id: { $in: guildIds } })
          .project({ guild_id: 1, role_ids: 1, enabled: 1 })
          .toArray(),
        panels
          .aggregate([
            { $match: { guild_id: { $in: guildIds } } },
            { $group: { _id: "$guild_id", count: { $sum: 1 } } },
          ])
          .toArray(),
      ]);

      for (const row of logicAgg) {
        logicMap.set(String(row._id), Number(row.count || 0));
      }
      for (const doc of autoDocs) {
        const count =
          doc.enabled !== false && Array.isArray(doc.role_ids)
            ? doc.role_ids.length
            : 0;
        autoroleMap.set(String(doc.guild_id), count);
      }
      for (const row of panelAgg) {
        panelMap.set(String(row._id), Number(row.count || 0));
      }
    } catch {
      /* continue with zero counts if DB temporarily unreachable */
    }
  }

  const guilds: DiscordGuildSummary[] = rawGuilds
    .map((g) => ({
      id: g.id,
      name: g.name,
      icon: g.icon || null,
      iconUrl: guildIconUrl(g.id, g.icon),
      owner: Boolean(g.owner),
      permissions: String(g.permissions || "0"),
      botInstalled: botGuildIds.has(g.id),
      logicCount: logicMap.get(g.id) || 0,
      autoroleCount: autoroleMap.get(g.id) || 0,
      panelCount: panelMap.get(g.id) || 0,
    }))
    .sort((a, b) => {
      if (a.botInstalled !== b.botInstalled) return a.botInstalled ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return NextResponse.json(
    {
      guilds,
      discordLinked: Boolean(sess.user.discordId),
      botInviteBase: buildBotInviteUrl(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
