"use client";

import { useMemo } from "react";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AuditOverviewDTO, DiscordRoleDTO } from "@/lib/types";

interface Props {
  roles: DiscordRoleDTO[];
  audit: AuditOverviewDTO;
  reconciling: boolean;
  onTriggerReconcile: () => Promise<void>;
}

export function SafeguardAuditTab({
  roles,
  audit,
  reconciling,
  onTriggerReconcile,
}: Props) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            Safeguard Ownership &amp; Bot Sync Audit
          </h2>
          <p className="rl-text-muted text-xs">
            Inspect which system owns tracked member roles and monitor live web
            to Discord bot sync jobs.
          </p>
        </div>

        <button
          type="button"
          disabled={reconciling}
          onClick={() => void onTriggerReconcile()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`}
          />
          Reconcile Server Now
        </button>
      </div>

      {/* Sync Jobs Log */}
      <div className="rl-card space-y-3 rounded-3xl p-5">
        <div className="rl-text-primary text-xs font-extrabold">
          Recent Web → Bot Sync Queue ({audit.recentSyncJobs.length})
        </div>
        {audit.recentSyncJobs.length === 0 ? (
          <p className="rl-text-muted text-xs">
            No sync jobs queued in the last 24 hours. Make sure{" "}
            <code>cogs/web_sync.py</code> is active on your bot.
          </p>
        ) : (
          <div className="space-y-2">
            {audit.recentSyncJobs.map((job) => (
              <div
                key={job.id}
                className="rl-inset flex flex-col justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {job.status === "done" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : job.status === "error" ? (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div className="min-w-0">
                    <div className="rl-text-primary break-words font-bold">
                      {job.action}
                      {job.panelId ? ` · panel ${job.panelId}` : ""}
                    </div>
                    {job.result && (
                      <div className="break-words text-[11px] text-emerald-500">
                        {job.result}
                      </div>
                    )}
                    {job.error && (
                      <div className="break-words text-[11px] text-rose-400">{job.error}</div>
                    )}
                  </div>
                </div>
                <span className="rl-text-muted shrink-0 font-mono text-[10px]">
                  {new Date(job.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ownership Split Columns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rl-card space-y-3 rounded-3xl p-5">
          <div className="rl-text-primary text-xs font-extrabold">
            RoleLogic-Managed Roles ({audit.managedAssignmentsCount} total)
          </div>
          {audit.recentManaged.length === 0 ? (
            <p className="rl-text-muted text-xs">
              No RoleLogic-managed assignments recorded yet.
            </p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {audit.recentManaged.map((m, i) => {
                const r = roleMap.get(m.roleId);
                return (
                  <div
                    key={`${m.memberId}-${m.roleId}-${i}`}
                    className="rl-inset flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                  >
                    <span className="rl-text-secondary min-w-0 truncate font-mono text-[11px]">
                      User {m.memberId}
                    </span>
                    <span
                      className="max-w-[50%] shrink-0 truncate rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: `${r?.hexColor || "#818cf8"}24`,
                        color: r?.hexColor || "#a5b4fc",
                      }}
                    >
                      @{r?.name || m.roleId}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rl-card space-y-3 rounded-3xl p-5">
          <div className="rl-text-primary text-xs font-extrabold">
            Reaction Role Assignments ({audit.reactionAssignmentsCount} total)
          </div>
          {audit.recentReaction.length === 0 ? (
            <p className="rl-text-muted text-xs">
              No Reaction Role member selections recorded yet.
            </p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {audit.recentReaction.map((rec, i) => {
                const r = roleMap.get(rec.roleId);
                return (
                  <div
                    key={`${rec.memberId}-${rec.roleId}-${i}`}
                    className="rl-inset flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="rl-text-secondary font-mono text-[11px]">
                        User {rec.memberId}
                      </span>
                      <span className="rl-text-muted ml-2 font-mono text-[10px]">
                        ({rec.panelId})
                      </span>
                    </div>
                    <span
                      className="max-w-[45%] shrink-0 truncate rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: `${r?.hexColor || "#22c55e"}24`,
                        color: r?.hexColor || "#6ee7b7",
                      }}
                    >
                      @{r?.name || rec.roleId}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
