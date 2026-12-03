"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Edit3,
  FlaskConical,
  GitBranch,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OperatorPill, RoleChip } from "@/components/logic/LogicParts";
import { describeLogic, evaluateLogic } from "@/lib/logic-rules";
import type { DiscordRoleDTO, RoleLogicRuleDTO } from "@/lib/types";

interface Props {
  guildId: string;
  roles: DiscordRoleDTO[];
  logics: RoleLogicRuleDTO[];
  onChanged: (toastMsg: string) => Promise<void>;
  onError: (msg: string) => void;
}

export function LogicStudioTab({ guildId, roles, logics, onChanged, onError }: Props) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const conditionEligibleRoles = useMemo(() => roles.filter((r) => !r.isDefault), [roles]);

  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<RoleLogicRuleDTO | null>(null);

  // Dry-run simulator
  const [simOpen, setSimOpen] = useState(false);
  const [simRoles, setSimRoles] = useState<string[]>([]);

  async function toggleEnabled(rule: RoleLogicRuleDTO) {
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/guilds/${guildId}/logics`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        onError(j.error || "Could not update the rule.");
        return;
      }
      await onChanged(
        `${rule.enabled ? "Paused" : "Resumed"} “${rule.name}” and queued reconciliation.`
      );
    } catch {
      onError("Network error — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    const rule = toDelete;
    if (!rule) return;
    setBusyId(rule.id);
    try {
      const res = await fetch(
        `/api/guilds/${guildId}/logics?id=${encodeURIComponent(rule.id)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        onError(j.error || "Could not delete the rule.");
        return;
      }
      setToDelete(null);
      await onChanged(`Deleted “${rule.name}” and queued reconciliation.`);
    } catch {
      onError("Network error — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  const filteredLogics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logics;
    return logics.filter((l) => {
      const targetName = roleMap.get(l.targetRoleId)?.name || "";
      const condNames = l.conditionRoleIds.map((id) => roleMap.get(id)?.name || "").join(" ");
      const groupNames = l.groups.map((g) => g.name).join(" ");
      return (
        l.name.toLowerCase().includes(q) ||
        targetName.toLowerCase().includes(q) ||
        condNames.toLowerCase().includes(q) ||
        groupNames.toLowerCase().includes(q)
      );
    });
  }, [logics, query, roleMap]);

  // Same evaluation as the bot (groups combined with the rule's group operator).
  const simMatched = useMemo(() => {
    const held = new Set(simRoles);
    return logics.filter((rule) => rule.enabled && evaluateLogic(rule.groups, rule.groupOperator, held));
  }, [logics, simRoles]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <GitBranch className="h-5 w-5 shrink-0 text-violet-400" />
            Conditional RoleLogic Studio ({logics.length})
          </h2>
          <p className="rl-text-muted text-xs">
            Grant a role when a member matches your condition groups. Each group has its own AND / OR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
          <button
            type="button"
            onClick={() => setSimOpen((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
              simOpen
                ? "border-cyan-500 bg-cyan-500/15 text-cyan-500"
                : "rl-card rl-text-secondary hover:border-cyan-500/60"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5 text-cyan-400" />
            Test Simulator
          </button>
          <Link
            href={`/dashboard/${guildId}/logics/new`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            New Logic Rule
          </Link>
        </div>
      </div>

      {/* Dry-run member simulator */}
      {simOpen && (
        <div className="rl-card space-y-3 rounded-3xl border-cyan-500/35 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-cyan-500">
              <FlaskConical className="h-4 w-4 shrink-0" />
              Member dry-run — pick the roles a member holds
            </div>
            <button
              type="button"
              onClick={() => setSimRoles([])}
              className="rl-text-muted text-[11px] font-bold hover:text-indigo-400"
            >
              Clear
            </button>
          </div>

          <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
            {conditionEligibleRoles.map((r) => {
              const active = simRoles.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setSimRoles((prev) =>
                      prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/20 rl-text-primary"
                      : "rl-inset rl-text-muted hover:text-indigo-400"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.hexColor }} />@{r.name}
                </button>
              );
            })}
          </div>

          <div className="rl-inset rounded-2xl p-3 text-xs">
            <span className="rl-text-muted font-bold">Triggered target roles ({simMatched.length}): </span>
            {simMatched.length === 0 ? (
              <span className="rl-text-muted">No active rules match the selected roles yet.</span>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {simMatched.map((m) => {
                  const tr = roleMap.get(m.targetRoleId);
                  return (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-extrabold text-emerald-500"
                    >
                      <Check className="h-3 w-3" />@{tr?.name || m.targetRoleId}
                      <span className="text-[10px] font-normal opacity-80">({m.name})</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {logics.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="rl-text-muted pointer-events-none absolute left-3.5 top-2.5 h-4 w-4" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by rule, group or role…"
            aria-label="Filter logic rules"
            className="rl-input w-full rounded-xl py-2 pl-9 pr-3 text-xs"
          />
        </div>
      )}

      {filteredLogics.length === 0 ? (
        <div className="rl-card rounded-3xl p-8 text-center sm:p-10">
          <GitBranch className="mx-auto mb-3 h-10 w-10 text-violet-400" />
          <div className="rl-text-primary text-sm font-extrabold">
            {logics.length === 0 ? "No RoleLogic rules yet" : "No matching rules"}
          </div>
          <p className="rl-text-muted mx-auto mt-1 max-w-md text-xs">
            Create a rule to grant a role automatically when members hold the right combination of roles.
          </p>
          {logics.length === 0 && (
            <Link
              href={`/dashboard/${guildId}/logics/new`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Create a rule
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {filteredLogics.map((rule) => {
            const target = roleMap.get(rule.targetRoleId);
            const targetBlocked = Boolean(target && !target.assignableByBot);
            const usable = rule.groups.filter((g) => g.roleIds.length > 0);
            const busy = busyId === rule.id;
            return (
              <div
                key={rule.id}
                className={`rl-card min-w-0 space-y-3 rounded-3xl p-4 transition ${rule.enabled ? "" : "opacity-80"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rl-text-primary break-words text-sm font-extrabold">{rule.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rule.enabled ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {rule.enabled ? "Active" : "Paused"}
                      </span>
                      {rule.groups.length > 1 && (
                        <span className="rl-inset rl-text-muted rounded-full px-2 py-0.5 text-[10px] font-bold">
                          {rule.groups.length} groups
                        </span>
                      )}
                    </div>
                    {targetBlocked && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-400">
                        <AlertTriangle className="h-3 w-3" />
                        Target role sits above RoleLogic&apos;s hierarchy ceiling
                      </div>
                    )}
                    {usable.length === 0 && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-amber-500">
                        <AlertTriangle className="h-3 w-3" />
                        No condition roles left — this rule can&apos;t match anyone
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggleEnabled(rule)}
                      title={rule.enabled ? "Pause rule" : "Resume rule"}
                      aria-label={rule.enabled ? `Pause ${rule.name}` : `Resume ${rule.name}`}
                      className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-lg p-1.5 hover:text-amber-400 disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : rule.enabled ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                    </button>
                    <Link
                      href={`/dashboard/${guildId}/logics/${rule.id}/edit`}
                      title="Edit rule"
                      aria-label={`Edit ${rule.name}`}
                      className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-lg p-1.5 hover:text-indigo-400"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setToDelete(rule)}
                      title="Delete rule"
                      aria-label={`Delete ${rule.name}`}
                      className="rl-inset rl-tap flex items-center justify-center rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Logic chain: groups, each with its own operator */}
                <div className="rl-inset space-y-2 rounded-2xl p-3 text-xs">
                  <span className="font-mono text-[10px] font-black uppercase text-indigo-400">IF</span>
                  {usable.map((g, gi) => (
                    <Fragment key={g.id}>
                      <div className={usable.length > 1 ? "rl-card rounded-xl p-2" : ""}>
                        {usable.length > 1 && (
                          <div className="rl-text-muted mb-1 truncate text-[10px] font-extrabold uppercase tracking-wide">
                            {g.name}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.roleIds.map((cid, i) => (
                            <Fragment key={cid}>
                              <RoleChip role={roleMap.get(cid)} fallbackId={cid} />
                              {i < g.roleIds.length - 1 && <OperatorPill op={g.operator} />}
                            </Fragment>
                          ))}
                        </div>
                      </div>
                      {gi < usable.length - 1 && (
                        <div className="flex justify-center">
                          <OperatorPill op={rule.groupOperator} />
                        </div>
                      )}
                    </Fragment>
                  ))}

                  <div className="rl-divider flex flex-wrap items-center gap-2 border-t pt-2">
                    <span className="font-mono text-[10px] font-black uppercase text-emerald-400">GRANT →</span>
                    <RoleChip role={target} fallbackId={rule.targetRoleId} />
                  </div>
                  <p className="rl-text-muted sr-only">
                    {describeLogic(rule.groups, rule.groupOperator, (id) => roleMap.get(id)?.name || "deleted-role")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        danger
        busy={Boolean(toDelete && busyId === toDelete.id)}
        title={`Delete “${toDelete?.name ?? ""}”?`}
        message="The rule is removed and the bot re-checks members. Roles this rule granted are taken away unless another active rule still requires them."
        confirmLabel="Delete rule"
        onCancel={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
