"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  GitBranch,
  Layers,
  Loader2,
  Orbit,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import {
  RoleOrbitCanvas,
  type OrbitLogicChain,
  type OrbitRolePill,
} from "@/components/RoleOrbitCanvas";
import { LogicStudioTab } from "@/components/dashboard/LogicStudioTab";
import { describeLogic } from "@/lib/logic-rules";
import { AutoroleTab } from "@/components/dashboard/AutoroleTab";
import { ReactionPanelsTab } from "@/components/dashboard/ReactionPanelsTab";
import { SafeguardAuditTab } from "@/components/dashboard/SafeguardAuditTab";
import type {
  AuditOverviewDTO,
  AutoroleConfigDTO,
  BotPermissionsCheck,
  DiscordChannelDTO,
  DiscordGuildSummary,
  DiscordRoleDTO,
  ReactionRolePanelDTO,
  RoleLogicRuleDTO,
} from "@/lib/types";

type TabId = "overview" | "logics" | "autorole" | "panels" | "audit";
const TAB_IDS: TabId[] = ["overview", "logics", "autorole", "panels", "audit"];

/** Sync jobs older than this that are still pending/processing are treated as stalled. */
const STALL_MS = 90_000;

interface OverviewResponse {
  botInstalled: boolean;
  inviteUrl?: string;
  guild: { id: string; name: string; iconUrl: string | null };
  roles?: DiscordRoleDTO[];
  channels?: DiscordChannelDTO[];
  botCheck?: BotPermissionsCheck;
  logics?: RoleLogicRuleDTO[];
  autorole?: AutoroleConfigDTO;
  panels?: ReactionRolePanelDTO[];
  audit?: AuditOverviewDTO;
}

export function GuildDashboardClient({ guildId }: { guildId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab");
  const [tab, setTabState] = useState<TabId>(
    TAB_IDS.includes(initialTab as TabId) ? (initialTab as TabId) : "overview"
  );

  // Keep the tab in the URL so refresh / back / sharing keep the same view.
  const setTab = useCallback((next: TabId) => {
    setTabState(next);
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.toString());
  }, []);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [allGuilds, setAllGuilds] = useState<DiscordGuildSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "error" } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const redirectingRef = useRef(false);
  const [reconciling, setReconciling] = useState(false);

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((msg: string, kind: "ok" | "error" = "ok") => {
    setToast({ msg, kind });
    // Clear any earlier timer so a new toast is never dismissed early.
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), kind === "error" ? 7000 : 4500);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    []
  );

  // Message left by the Create/Edit panel pages before redirecting back here.
  useEffect(() => {
    try {
      const flash = sessionStorage.getItem("rl_flash");
      if (flash) {
        sessionStorage.removeItem("rl_flash");
        showToast(flash);
      }
    } catch {
      /* sessionStorage unavailable */
    }
  }, [showToast]);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      if (!silent) setError(null);
      try {
        const res = await fetch(`/api/guilds/${guildId}/overview`, {
          cache: "no-store",
          credentials: "include",
        });
        if (res.status === 401) {
          // Keep the loading skeleton on screen while the redirect happens.
          redirectingRef.current = true;
          router.push(`/sign-in?next=${encodeURIComponent(`/dashboard/${guildId}`)}`);
          return;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          // A failed background refresh must never replace a working dashboard.
          if (silent) showToast(j.error || "Couldn't refresh live data.", "error");
          else setError(j.error || "Could not load server dashboard.");
          return;
        }
        setData(j);
      } catch {
        if (silent) showToast("Network error while refreshing.", "error");
        else setError("Network error while loading server overview.");
      } finally {
        if (!silent && !redirectingRef.current) setLoading(false);
      }
    },
    [guildId, router, showToast]
  );

  useEffect(() => {
    void loadOverview(false);
    fetch("/api/guilds", { cache: "no-store", credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.guilds)) {
          setAllGuilds(d.guilds.filter((g: DiscordGuildSummary) => g.botInstalled));
        }
      })
      .catch(() => {});
  }, [loadOverview]);

  // Poll every 4s while there are pending/processing bot sync jobs
  // Only recent jobs count: if the bot is offline an old "pending" job must not
  // keep the page polling and showing "Syncing" forever.
  const hasPendingSync = Boolean(
    data?.audit?.recentSyncJobs.some(
      (j) =>
        (j.status === "pending" || j.status === "processing") &&
        Date.now() - new Date(j.createdAt).getTime() < STALL_MS
    )
  );

  useEffect(() => {
    if (!hasPendingSync) return;
    const t = window.setInterval(() => {
      void loadOverview(true);
    }, 4000);
    return () => window.clearInterval(t);
  }, [hasPendingSync, loadOverview]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSwitcherOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const handleChanged = useCallback(
    async (msg: string) => {
      showToast(msg);
      await loadOverview(true);
    },
    [showToast, loadOverview]
  );

  async function handleTriggerReconcile() {
    setReconciling(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/sync`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reconcile_guild" }),
      });
      if (res.ok) {
        showToast("Reconciliation queued — the bot will scan members shortly.");
        await loadOverview(true);
      } else {
        const j = await res.json().catch(() => ({}));
        showToast(j.error || "Could not queue reconciliation.", "error");
      }
    } catch {
      showToast("Network error — reconciliation was not queued.", "error");
    } finally {
      setReconciling(false);
    }
  }

  const roles = useMemo(() => data?.roles || [], [data?.roles]);
  const channels = useMemo(() => data?.channels || [], [data?.channels]);
  const logics = useMemo(() => data?.logics || [], [data?.logics]);
  const autorole = useMemo(
    () => data?.autorole || { guildId, enabled: false, roleIds: [], updatedAt: null },
    [data?.autorole, guildId]
  );
  const panels = useMemo(() => data?.panels || [], [data?.panels]);
  const audit = useMemo(
    () =>
      data?.audit || {
        managedAssignmentsCount: 0,
        reactionAssignmentsCount: 0,
        recentManaged: [],
        recentReaction: [],
        recentSyncJobs: [],
      },
    [data?.audit]
  );

  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  // Build Live Orbit Data from real Discord roles + MongoDB docs
  const orbitData = useMemo(() => {
    const aboveCeiling: OrbitRolePill[] = roles
      .filter((r) => r.aboveBotCeiling && !r.managed)
      .slice(0, 4)
      .map((r) => ({
        id: r.id,
        name: `@${r.name}`,
        color: r.hexColor,
        detail: `Position #${r.position} — above RoleLogic's top role (${data?.botCheck?.botTopRoleName || "Bot"}). Move RoleLogic higher to manage this role.`,
      }));

    const autoItems: OrbitRolePill[] = autorole.roleIds.map((id) => {
      const r = roleMap.get(id);
      return {
        id,
        name: `@${r?.name || id}`,
        color: r?.hexColor || "#38bdf8",
        detail: autorole.enabled
          ? "Autorole Active · Granted immediately to every new human member."
          : "Autorole Paused · Existing members keep this role; new joins paused.",
      };
    });

    const logicChains: OrbitLogicChain[] = logics.map((l) => {
      const tr = roleMap.get(l.targetRoleId);
      return {
        id: l.id,
        name: l.name,
        operator: l.operator,
        expression: describeLogic(l.groups, l.groupOperator, (id) => roleMap.get(id)?.name || id),
        enabled: l.enabled,
        target: {
          name: `@${tr?.name || l.targetRoleId}`,
          color: tr?.hexColor || "#a855f7",
        },
        conditions: l.conditionRoleIds.map((cid) => {
          const cr = roleMap.get(cid);
          return {
            name: `@${cr?.name || cid}`,
            color: cr?.hexColor || "#818cf8",
          };
        }),
      };
    });

    const reactionItems: OrbitRolePill[] = panels.map((p) => {
      const firstRole = p.options[0] ? roleMap.get(p.options[0].role_id) : null;
      return {
        id: p.panelId,
        name: p.title.slice(0, 18),
        color: firstRole?.hexColor || "#22c55e",
        badge: p.mode,
        detail: `Reaction Panel (${p.mode}) · ${p.options.length} role option(s) in #${channels.find((c) => c.id === p.channelId)?.name || p.channelId}`,
      };
    });

    return { aboveCeiling, autoItems, logicChains, reactionItems };
  }, [roles, autorole, logics, panels, roleMap, channels, data?.botCheck?.botTopRoleName]);

  if (loading) {
    return (
      <div className="space-y-5 py-8">
        <div className="rl-card h-16 animate-pulse rounded-2xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rl-card h-96 animate-pulse rounded-3xl lg:col-span-3" />
          <div className="rl-card h-96 animate-pulse rounded-3xl lg:col-span-9" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto mt-12 max-w-md rounded-3xl border border-rose-500/35 bg-rose-500/10 p-6 text-center">
        <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-rose-400" />
        <div className="rl-text-primary text-sm font-extrabold">
          Cannot Access Server
        </div>
        <p className="mt-1 text-xs text-rose-400">{error}</p>
        <Link
          href="/dashboard"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
        >
          Back to Server List
        </Link>
      </div>
    );
  }

  if (data && !data.botInstalled) {
    return (
      <div className="rl-card mx-auto mt-12 max-w-lg space-y-4 rounded-3xl p-8 text-center">
        <Orbit className="mx-auto h-11 w-11 text-indigo-400" />
        <h1 className="rl-text-primary text-xl font-black">
          Invite SSE RoleLogic to {data.guild.name}
        </h1>
        <p className="rl-text-muted text-xs leading-relaxed">
          RoleLogic is not installed in this Discord server yet. Invite the bot
          with <strong>Manage Roles</strong> permission, place its role above
          the roles you want to automate, then refresh this page.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {data.inviteUrl && (
            <a
              href={data.inviteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Invite Bot to Server
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className="rl-inset rl-text-primary inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            I Invited It · Refresh
          </button>
        </div>
      </div>
    );
  }

  const activeLogicsCount = logics.filter((l) => l.enabled).length;
  const activeAutorolesCount = autorole.enabled ? autorole.roleIds.length : 0;
  const totalTracked =
    audit.managedAssignmentsCount + audit.reactionAssignmentsCount;

  const permChecks = data?.botCheck
    ? [
        { label: "Manage Roles", ok: data.botCheck.hasManageRoles },
        { label: "View Channels", ok: data.botCheck.hasViewChannel },
        { label: "Send Messages", ok: data.botCheck.hasSendMessages },
        { label: "Embed Links", ok: data.botCheck.hasEmbedLinks },
        { label: "Read History", ok: data.botCheck.hasReadHistory },
        { label: "Add Reactions", ok: data.botCheck.hasAddReactions },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Guild Switcher + Tabs Bar */}
      <div className="rl-card relative z-30 flex flex-col gap-3 rounded-3xl p-3 lg:flex-row lg:items-center lg:justify-between lg:px-4">
        <div className="flex min-w-0 items-center justify-between gap-2 lg:justify-start">
        {/* Custom Click-Outside Server Switcher Dropdown */}
        <div ref={switcherRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={switcherOpen}
            className="rl-inset flex max-w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-left transition hover:border-indigo-500/60"
          >
            {data?.guild.iconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.guild.iconUrl}
                alt={data.guild.name}
                className="h-7 w-7 rounded-lg object-cover"
              />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-[10px] font-black text-white">
                {(data?.guild.name || "RL").slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="rl-text-primary max-w-[150px] truncate text-xs font-extrabold sm:max-w-[200px]">
                {data?.guild.name || guildId}
              </div>
              <div className="text-[10px] font-semibold text-emerald-400">
                Bot Connected
              </div>
            </div>
            <ChevronDown className="rl-text-muted ml-1 h-4 w-4" />
          </button>

          {switcherOpen && (
            <div className="absolute left-0 top-14 z-40 w-[min(16rem,calc(100vw-2.5rem))] rounded-2xl border border-slate-700/80 bg-[#0b1124] p-2 shadow-2xl">
              <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Switch Discord Server
              </div>
              <div className="max-h-60 space-y-1 overflow-y-auto">
                {allGuilds.map((g) => (
                  <Link
                    key={g.id}
                    href={`/dashboard/${g.id}`}
                    onClick={() => setSwitcherOpen(false)}
                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      g.id === guildId
                        ? "bg-indigo-600/25 text-indigo-300"
                        : "text-slate-200 hover:bg-slate-800/80"
                    }`}
                  >
                    {g.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={g.iconUrl}
                        alt={g.name}
                        className="h-6 w-6 rounded-md object-cover"
                      />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-[9px] font-black">
                        {g.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="truncate">{g.name}</span>
                  </Link>
                ))}
              </div>
              <div className="mt-1 border-t border-slate-800 pt-1">
                <Link
                  href="/dashboard"
                  onClick={() => setSwitcherOpen(false)}
                  className="block rounded-xl px-2.5 py-2 text-center text-[11px] font-bold text-indigo-400 hover:bg-slate-800/60"
                >
                  View All Servers →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Live Sync Status Pill */}
        <div className="flex shrink-0 items-center gap-2">
          {hasPendingSync && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[10px] font-bold text-amber-500">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span className="hidden min-[400px]:inline">Syncing Bot...</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            title="Refresh live data"
            aria-label="Refresh live data"
            className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-xl p-2 hover:border-indigo-500/60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
        </div>

        {/* 5-Tab Workspace Navigation */}
        <nav
          aria-label="Dashboard sections"
          className="no-scrollbar -mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 lg:order-2 lg:mx-0 lg:flex-1 lg:justify-center lg:px-0"
        >
          {(
            [
              { id: "overview", label: "Overview", icon: Orbit },
              { id: "logics", label: "Logic Studio", icon: GitBranch },
              { id: "autorole", label: "Autorole", icon: UserPlus },
              { id: "panels", label: "Reaction Panels", icon: Layers },
              { id: "audit", label: "Safeguard Audit", icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap transition ${
                  active
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/25"
                    : "rl-text-secondary hover:bg-indigo-500/10 hover:text-indigo-400"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-3 z-[60] flex justify-center sm:inset-x-auto sm:right-6"
          style={{ bottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
        >
          <div
            className={`pointer-events-auto flex max-w-md items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl backdrop-blur ${
              toast.kind === "error"
                ? "border-rose-500/50 bg-rose-950/90 text-rose-200"
                : "border-emerald-500/50 bg-emerald-950/90 text-emerald-200"
            }`}
          >
            {toast.kind === "error" ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="min-w-0 break-words">{toast.msg}</span>
          </div>
        </div>
      )}

      {/* Main Workspace Grid: Left KPI Rail + Active Tab Stage */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Glowing KPI Cards */}
        <aside className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-2 lg:grid-cols-1 lg:content-start">
          <button
            type="button"
            onClick={() => setTab("logics")}
            className="rl-card flex flex-col justify-between rounded-3xl border-violet-500/25 p-4 text-left transition hover:border-violet-400/70"
          >
            <GitBranch className="h-4 w-4 text-violet-400" />
            <div className="rl-text-primary mt-3 text-2xl font-black sm:text-3xl">
              {activeLogicsCount}
            </div>
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Active Logics
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("autorole")}
            className="rl-card flex flex-col justify-between rounded-3xl border-cyan-500/25 p-4 text-left transition hover:border-cyan-400/70"
          >
            <UserPlus className="h-4 w-4 text-cyan-400" />
            <div className="mt-3 text-2xl font-black text-cyan-500 sm:text-3xl">
              {activeAutorolesCount}
            </div>
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Active Autoroles
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("panels")}
            className="rl-card flex flex-col justify-between rounded-3xl border-emerald-500/25 p-4 text-left transition hover:border-emerald-400/70"
          >
            <Layers className="h-4 w-4 text-emerald-400" />
            <div className="mt-3 text-2xl font-black text-emerald-500 sm:text-3xl">
              {panels.length}
            </div>
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Reaction Panels
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("audit")}
            className="rl-card flex flex-col justify-between rounded-3xl border-indigo-500/25 p-4 text-left transition hover:border-indigo-400/70"
          >
            <Users className="h-4 w-4 text-indigo-400" />
            <div className="mt-3 text-2xl font-black text-indigo-400 sm:text-3xl">
              {totalTracked}
            </div>
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Tracked Roles
            </div>
          </button>
        </aside>

        {/* Center / Right Content Area */}
        <div className="lg:col-span-10">
          {tab === "overview" && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              {/* Live Server Role Orbit Solar System */}
              <div className="xl:col-span-8">
                <RoleOrbitCanvas
                  compact
                  centerTitle={data?.guild.name || "Server"}
                  centerSubtitle={`${roles.length} Discord Roles`}
                  centerIconUrl={data?.guild.iconUrl}
                  botCeilingLabel={
                    data?.botCheck?.botTopRoleName
                      ? `Ceiling: @${data.botCheck.botTopRoleName}`
                      : "ROLELOGIC TOP · Hierarchy Ceiling"
                  }
                  aboveCeilingRoles={orbitData.aboveCeiling}
                  autoroleItems={orbitData.autoItems}
                  logicChains={orbitData.logicChains}
                  reactionItems={orbitData.reactionItems}
                />
              </div>

              {/* Right Column: Logic Preview + Bot Permissions Check */}
              <div className="space-y-4 xl:col-span-4">
                {/* Quick Logic Studio Preview */}
                <div className="rl-card space-y-3 rounded-3xl p-4">
                  <div className="flex items-center justify-between">
                    <span className="rl-text-primary text-xs font-extrabold uppercase tracking-wider">
                      Logic Studio Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab("logics")}
                      className="text-[11px] font-bold text-indigo-400 hover:underline"
                    >
                      Open Studio →
                    </button>
                  </div>

                  {logics.length === 0 ? (
                    <div className="rl-inset rounded-2xl p-4 text-center text-xs rl-text-muted">
                      No rules yet. Click <strong>Logic Studio</strong> to add
                      your first AND/OR role rule.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {logics.slice(0, 3).map((l) => {
                        const tr = roleMap.get(l.targetRoleId);
                        return (
                          <div
                            key={l.id}
                            className="rl-inset space-y-1.5 rounded-2xl p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="rl-text-primary truncate font-bold">
                                {l.name}
                              </span>
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-indigo-300">
                                {l.groups.length > 1 ? `${l.groups.length} GROUPS · ${l.groupOperator}` : l.operator}
                              </span>
                            </div>
                            <div className="rl-text-muted truncate text-[11px]">
                              {l.conditionRoleIds.length} condition(s) →{" "}
                              <strong
                                style={{ color: tr?.hexColor || "#a855f7" }}
                              >
                                @{tr?.name || l.targetRoleId}
                              </strong>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={reconciling}
                    onClick={() => void handleTriggerReconcile()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`}
                    />
                    Reconcile All Members Now
                  </button>
                </div>

                {/* Bot Permission Health Diagnostic */}
                <div className="rl-card space-y-3 rounded-3xl p-4">
                  <div className="rl-text-primary text-xs font-extrabold uppercase tracking-wider">
                    Bot Permission Health
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {permChecks.map((p) => (
                      <div
                        key={p.label}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                          p.ok
                            ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                            : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                        }`}
                      >
                        {p.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{p.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "logics" && (
            <LogicStudioTab
              guildId={guildId}
              roles={roles}
              logics={logics}
              onChanged={handleChanged}
              onError={(m) => showToast(m, "error")}
            />
          )}

          {tab === "autorole" && (
            <AutoroleTab
              guildId={guildId}
              roles={roles}
              autorole={autorole}
              logics={logics}
              onChanged={handleChanged}
            />
          )}

          {tab === "panels" && (
            <ReactionPanelsTab
              guildId={guildId}
              roles={roles}
              channels={channels}
              panels={panels}
              syncJobs={audit.recentSyncJobs}
              onChanged={handleChanged}
              onError={(m) => showToast(m, "error")}
            />
          )}

          {tab === "audit" && (
            <SafeguardAuditTab
              roles={roles}
              audit={audit}
              reconciling={reconciling}
              onTriggerReconcile={handleTriggerReconcile}
            />
          )}
        </div>
      </div>
    </div>
  );
}
