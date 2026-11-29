"use client";

import { useState } from "react";
import { AlertTriangle, Orbit, Pause, Play, Sparkles } from "lucide-react";

export interface OrbitRolePill {
  id: string;
  name: string;
  color: string;
  detail: string;
  badge?: string;
}

export interface OrbitLogicChain {
  id: string;
  name: string;
  operator: "AND" | "OR";
  conditions: Array<{ name: string; color: string }>;
  target: { name: string; color: string };
  enabled: boolean;
}

interface RoleOrbitCanvasProps {
  centerTitle: string;
  centerSubtitle: string;
  centerIconUrl?: string | null;
  botCeilingLabel?: string;
  aboveCeilingRoles: OrbitRolePill[];
  autoroleItems: OrbitRolePill[];
  logicChains: OrbitLogicChain[];
  reactionItems: OrbitRolePill[];
  compact?: boolean;
}

const DEMO_ABOVE: OrbitRolePill[] = [
  {
    id: "demo-admin",
    name: "@Admin",
    color: "#f43f5e",
    detail: "Sits above RoleLogic's highest role — safely locked out of bot automation.",
  },
];

const DEMO_AUTOROLES: OrbitRolePill[] = [
  {
    id: "demo-member",
    name: "@Member",
    color: "#818cf8",
    detail: "Autorole · Automatically assigned the instant a human member joins.",
  },
  {
    id: "demo-verified",
    name: "@Verified",
    color: "#22c55e",
    detail: "Autorole · Protected from removal by Reaction Roles or RoleLogic.",
  },
];

const DEMO_LOGICS: OrbitLogicChain[] = [
  {
    id: "demo-logic-1",
    name: "Elite Legend",
    operator: "AND",
    conditions: [
      { name: "@VIP", color: "#f59e0b" },
      { name: "@Active", color: "#38bdf8" },
    ],
    target: { name: "@Legend", color: "#a855f7" },
    enabled: true,
  },
  {
    id: "demo-logic-2",
    name: "Community Booster",
    operator: "OR",
    conditions: [
      { name: "@Booster", color: "#ec4899" },
      { name: "@EventWinner", color: "#14b8a6" },
    ],
    target: { name: "@Elite", color: "#06b6d4" },
    enabled: true,
  },
];

const DEMO_REACTIONS: OrbitRolePill[] = [
  {
    id: "demo-rr-1",
    name: "@Gamer",
    color: "#22c55e",
    badge: "Buttons",
    detail: "Reaction Roles · Self-assignable Multi-Select group (up to 3 roles).",
  },
  {
    id: "demo-rr-2",
    name: "@Asia / @EU",
    color: "#38bdf8",
    badge: "Dropdown",
    detail: "Reaction Roles · Exclusive Region group (pick 1 role at a time).",
  },
  {
    id: "demo-rr-3",
    name: "@Alerts",
    color: "#f59e0b",
    badge: "Emoji",
    detail: "Reaction Roles · Persistent emoji reaction panel synced to MongoDB.",
  },
];

export function DemoRoleOrbitHero() {
  return (
    <RoleOrbitCanvas
      centerTitle="SSE RoleLogic"
      centerSubtitle="Live Role Orbit"
      botCeilingLabel="ROLELOGIC TOP · Hierarchy Ceiling"
      aboveCeilingRoles={DEMO_ABOVE}
      autoroleItems={DEMO_AUTOROLES}
      logicChains={DEMO_LOGICS}
      reactionItems={DEMO_REACTIONS}
    />
  );
}

export function RoleOrbitCanvas({
  centerTitle,
  centerSubtitle,
  centerIconUrl,
  botCeilingLabel = "ROLELOGIC TOP · Hierarchy Ceiling",
  aboveCeilingRoles,
  autoroleItems,
  logicChains,
  reactionItems,
  compact = false,
}: RoleOrbitCanvasProps) {
  const [paused, setPaused] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<{
    title: string;
    detail: string;
    color: string;
  } | null>(null);

  const visibleAuto = autoroleItems.slice(0, 4);
  const visibleLogics = logicChains.slice(0, 4);
  const visibleReactions = reactionItems.slice(0, 4);
  const visibleAbove = aboveCeilingRoles.slice(0, 3);

  const stageHeight = compact ? "min-h-[400px] sm:min-h-[450px]" : "min-h-[440px] sm:min-h-[500px]";

  return (
    <div
      className={`rl-orbit-stage rl-starfield rounded-3xl border border-indigo-500/25 p-4 shadow-2xl sm:p-5 ${stageHeight}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        setHoveredInfo(null);
      }}
    >
      {/* Top Status Bar inside Canvas */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-slate-950/75 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
          <Orbit className="h-3.5 w-3.5 text-cyan-400" />
          Active Server Role Orbit
        </div>

        <button
          type="button"
          onClick={() => setPaused((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1 text-[10px] font-bold text-slate-300 transition hover:border-indigo-400 hover:text-white"
        >
          {paused ? (
            <>
              <Play className="h-3 w-3 text-emerald-400" />
              Resume Orbit
            </>
          ) : (
            <>
              <Pause className="h-3 w-3 text-amber-400" />
              Pause
            </>
          )}
        </button>
      </div>

      {/* Hierarchy Ceiling Red Laser Band */}
      <div className="relative z-20 mt-3 rounded-2xl border border-rose-500/35 bg-gradient-to-r from-rose-500/10 via-rose-500/20 to-rose-500/10 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {visibleAbove.length > 0 ? (
              visibleAbove.map((r) => (
                <span
                  key={r.id}
                  onMouseEnter={() =>
                    setHoveredInfo({
                      title: `${r.name} (Above Bot Limit)`,
                      detail: r.detail,
                      color: "#f43f5e",
                    })
                  }
                  className="cursor-default rounded-full border border-rose-400/40 bg-slate-950/90 px-2.5 py-0.5 text-[11px] font-bold text-rose-200"
                >
                  {r.name}
                </span>
              ))
            ) : (
              <span className="text-[11px] font-semibold text-emerald-300">
                Bot role is at top of hierarchy — all regular roles assignable
              </span>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
            <span>{botCeilingLabel}</span>
          </div>
        </div>
      </div>

      {/* Solar System Concentric Rings */}
      <div
        className={`relative mx-auto mt-3 flex h-[310px] w-full max-w-[440px] items-center justify-center sm:h-[345px] ${
          paused ? "rl-orbit-paused" : ""
        }`}
      >
        {/* Outer Orbit Ring: Reaction Roles */}
        <div className="pointer-events-none absolute h-[296px] w-[296px] rounded-full border border-emerald-400/30 shadow-[0_0_24px_rgba(16,185,129,0.12)] sm:h-[330px] sm:w-[330px]" />
        <div className="rl-orbit-cw-slow absolute h-[296px] w-[296px] sm:h-[330px] sm:w-[330px]">
          {visibleReactions.map((item, idx) => {
            const angle = (idx / Math.max(1, visibleReactions.length)) * 360 + 25;
            return (
              <div
                key={item.id}
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `rotate(${angle}deg) translateY(-148px) rotate(-${angle}deg)`,
                }}
              >
                <div className="rl-orbit-cw-slow-counter -translate-x-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    onMouseEnter={() =>
                      setHoveredInfo({
                        title: `${item.name}${item.badge ? ` · ${item.badge}` : ""}`,
                        detail: item.detail,
                        color: item.color,
                      })
                    }
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-slate-950/95 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg transition hover:scale-105"
                    style={{
                      borderColor: `${item.color}88`,
                      boxShadow: `0 0 14px ${item.color}33`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span>{item.name}</span>
                    {item.badge && (
                      <span className="rounded bg-slate-800 px-1 text-[8px] uppercase text-slate-300">
                        {item.badge}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Middle Orbit Ring: Conditional RoleLogic (AND/OR) */}
        <div className="pointer-events-none absolute h-[212px] w-[212px] rounded-full border border-violet-400/40 shadow-[0_0_26px_rgba(139,92,246,0.18)] sm:h-[238px] sm:w-[238px]" />
        <div className="rl-orbit-ccw-med absolute h-[212px] w-[212px] sm:h-[238px] sm:w-[238px]">
          {visibleLogics.map((chain, idx) => {
            const angle = (idx / Math.max(1, visibleLogics.length)) * 360 + 60;
            const condNames = chain.conditions.map((c) => c.name).join(` ${chain.operator} `);
            return (
              <div
                key={chain.id}
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `rotate(${angle}deg) translateY(-106px) rotate(-${angle}deg)`,
                }}
              >
                <div className="rl-orbit-ccw-med-counter -translate-x-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    onMouseEnter={() =>
                      setHoveredInfo({
                        title: `Logic: ${chain.name} (${chain.enabled ? "Active" : "Paused"})`,
                        detail: `IF ${condNames} → GRANT ${chain.target.name}`,
                        color: chain.target.color,
                      })
                    }
                    className={`flex items-center gap-1 whitespace-nowrap rounded-full border bg-[#0b1026]/95 px-2.5 py-1 text-[10px] font-extrabold text-white shadow-lg transition hover:scale-105 ${
                      chain.enabled ? "" : "opacity-60"
                    }`}
                    style={{
                      borderColor: `${chain.target.color}99`,
                      boxShadow: `0 0 16px ${chain.target.color}40`,
                    }}
                  >
                    <span className="rounded bg-indigo-500/25 px-1 text-[8px] font-black text-indigo-300">
                      {chain.operator}
                    </span>
                    <span style={{ color: chain.target.color }}>
                      {chain.target.name}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Inner Orbit Ring: Autorole */}
        <div className="pointer-events-none absolute h-[132px] w-[132px] rounded-full border border-cyan-400/45 shadow-[0_0_22px_rgba(56,189,248,0.2)] sm:h-[148px] sm:w-[148px]" />
        <div className="rl-orbit-cw-fast absolute h-[132px] w-[132px] sm:h-[148px] sm:w-[148px]">
          {visibleAuto.map((item, idx) => {
            const angle = (idx / Math.max(1, visibleAuto.length)) * 360;
            return (
              <div
                key={item.id}
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `rotate(${angle}deg) translateY(-66px) rotate(-${angle}deg)`,
                }}
              >
                <div className="rl-orbit-cw-fast-counter -translate-x-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    onMouseEnter={() =>
                      setHoveredInfo({
                        title: `Autorole: ${item.name}`,
                        detail: item.detail,
                        color: item.color,
                      })
                    }
                    className="flex items-center gap-1 whitespace-nowrap rounded-full border bg-slate-950/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-md transition hover:scale-105"
                    style={{ borderColor: `${item.color}99` }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span>{item.name}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Center Sun Core (Server Emblem) */}
        <div className="rl-core-glow relative z-10 flex h-20 w-20 flex-col items-center justify-center rounded-full border border-indigo-400/50 bg-gradient-to-br from-indigo-950 via-[#0d1430] to-slate-950 p-2 text-center sm:h-24 sm:w-24">
          {centerIconUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={centerIconUrl}
              alt={centerTitle}
              className="h-9 w-9 rounded-full border border-indigo-400/40 object-cover sm:h-10 sm:w-10"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-400 text-white shadow-inner sm:h-9 sm:w-9">
              <Sparkles className="h-4 w-4" />
            </div>
          )}
          <div className="mt-1 max-w-[74px] truncate text-[10px] font-black text-white">
            {centerTitle}
          </div>
          <div className="max-w-[74px] truncate text-[8px] font-semibold text-indigo-300">
            {centerSubtitle}
          </div>
        </div>
      </div>

      {/* Interactive Tooltip / Orbit Legend Footer */}
      <div className="relative z-20 mt-2 rounded-2xl border border-slate-800/90 bg-slate-950/85 px-3.5 py-2.5 text-xs">
        {hoveredInfo ? (
          <div className="flex items-center gap-2.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: hoveredInfo.color }}
            />
            <div className="min-w-0">
              <span className="font-extrabold text-white">
                {hoveredInfo.title}:{" "}
              </span>
              <span className="text-slate-300">{hoveredInfo.detail}</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-cyan-400" />
                Inner: Autorole ({autoroleItems.length})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-violet-400" />
                Middle: RoleLogic ({logicChains.length})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Outer: Reaction Panels ({reactionItems.length})
              </span>
            </div>
            <span className="text-[10px] text-indigo-300">
              Hover any role pill to inspect rule
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
