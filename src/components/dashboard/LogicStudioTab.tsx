"use client";

import { useMemo, useState } from "react";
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
  X,
} from "lucide-react";
import type { DiscordRoleDTO, RoleLogicRuleDTO } from "@/lib/types";

interface Props {
  guildId: string;
  roles: DiscordRoleDTO[];
  logics: RoleLogicRuleDTO[];
  onChanged: (toastMsg: string) => Promise<void>;
}

export function LogicStudioTab({ guildId, roles, logics, onChanged }: Props) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const assignableRoles = useMemo(
    () => roles.filter((r) => r.assignableByBot),
    [roles]
  );
  const conditionEligibleRoles = useMemo(
    () => roles.filter((r) => !r.isDefault),
    [roles]
  );

  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [targetRoleId, setTargetRoleId] = useState("");
  const [operator, setOperator] = useState<"AND" | "OR">("AND");
  const [conditionRoleIds, setConditionRoleIds] = useState<string[]>([]);
  const [roleSearch, setRoleSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dry-run Simulator
  const [simOpen, setSimOpen] = useState(false);
  const [simRoles, setSimRoles] = useState<string[]>([]);

  function openCreate() {
    setEditingId(null);
    setName("");
    setTargetRoleId(assignableRoles[0]?.id || "");
    setOperator("AND");
    setConditionRoleIds([]);
    setRoleSearch("");
    setError(null);
    setShowForm(true);
  }

  function openEdit(rule: RoleLogicRuleDTO) {
    setEditingId(rule.id);
    setName(rule.name);
    setTargetRoleId(rule.targetRoleId);
    setOperator(rule.operator);
    setConditionRoleIds(rule.conditionRoleIds);
    setRoleSearch("");
    setError(null);
    setShowForm(true);
  }

  function toggleConditionRole(id: string) {
    if (id === targetRoleId) return;
    setConditionRoleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !targetRoleId || conditionRoleIds.length === 0) {
      setError("Enter a rule name, pick a target role, and choose at least 1 condition role.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/logics`, {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingId
            ? {
                id: editingId,
                name: name.trim(),
                targetRoleId,
                operator,
                conditionRoleIds,
              }
            : {
                name: name.trim(),
                targetRoleId,
                operator,
                conditionRoleIds,
                enabled: true,
              }
        ),
      });
      const j = await res.json();
      if (!res.ok) {
        setError(j.error || "Could not save RoleLogic rule.");
        return;
      }
      setShowForm(false);
      await onChanged(
        editingId
          ? `Updated "${name.trim()}" & queued bot reconciliation.`
          : `Created "${name.trim()}" & queued bot reconciliation.`
      );
    } catch {
      setError("Network error while saving RoleLogic rule.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(rule: RoleLogicRuleDTO) {
    setBusyId(rule.id);
    try {
      const res = await fetch(`/api/guilds/${guildId}/logics`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
      });
      if (res.ok) {
        await onChanged(
          rule.enabled
            ? `Paused "${rule.name}" (existing managed roles frozen).`
            : `Resumed "${rule.name}" & queued reconciliation.`
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function deleteRule(rule: RoleLogicRuleDTO) {
    if (!confirm(`Delete RoleLogic "${rule.name}"? Bot-managed roles only required by this rule will be cleaned up on reconciliation.`)) {
      return;
    }
    setBusyId(rule.id);
    try {
      const res = await fetch(
        `/api/guilds/${guildId}/logics?id=${encodeURIComponent(rule.id)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (res.ok) {
        await onChanged(`Deleted "${rule.name}" & queued reconciliation.`);
      }
    } finally {
      setBusyId(null);
    }
  }

  const filteredLogics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return logics;
    return logics.filter((l) => {
      const targetName = roleMap.get(l.targetRoleId)?.name || "";
      const condNames = l.conditionRoleIds
        .map((id) => roleMap.get(id)?.name || "")
        .join(" ");
      return (
        l.name.toLowerCase().includes(q) ||
        targetName.toLowerCase().includes(q) ||
        condNames.toLowerCase().includes(q)
      );
    });
  }, [logics, query, roleMap]);

  // Simulator calculation
  const simMatched = useMemo(() => {
    const held = new Set(simRoles);
    return logics.filter((rule) => {
      if (!rule.enabled || rule.conditionRoleIds.length === 0) return false;
      if (rule.operator === "AND") {
        return rule.conditionRoleIds.every((id) => held.has(id));
      }
      return rule.conditionRoleIds.some((id) => held.has(id));
    });
  }, [logics, simRoles]);

  const filteredPickerRoles = conditionEligibleRoles.filter((r) => {
    if (r.id === targetRoleId) return false;
    if (!roleSearch.trim()) return true;
    return r.name.toLowerCase().includes(roleSearch.trim().toLowerCase());
  });

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <GitBranch className="h-5 w-5 text-violet-400" />
            Conditional RoleLogic Studio ({logics.length})
          </h2>
          <p className="rl-text-muted text-xs">
            Automatically grant a target role when a member matches your AND/OR
            condition roles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
          <button
            type="button"
            onClick={() => setSimOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              simOpen
                ? "border-cyan-500 bg-cyan-500/15 text-cyan-300"
                : "rl-card rl-text-secondary hover:border-cyan-500/60"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5 text-cyan-400" />
            Test Simulator
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            New Logic Rule
          </button>
        </div>
      </div>

      {/* Dry-Run Member Simulator */}
      {simOpen && (
        <div className="rl-card space-y-3 rounded-3xl border-cyan-500/35 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold text-cyan-300">
              <FlaskConical className="h-4 w-4" />
              Member Dry-Run Simulator — Pick Roles a Member Holds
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
                  onClick={() =>
                    setSimRoles((prev) =>
                      prev.includes(r.id)
                        ? prev.filter((x) => x !== r.id)
                        : [...prev, r.id]
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? "border-cyan-400 bg-cyan-500/20 rl-text-primary"
                      : "rl-inset rl-text-muted hover:text-indigo-400"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: r.hexColor }}
                  />
                  @{r.name}
                </button>
              );
            })}
          </div>

          <div className="rl-inset rounded-2xl p-3 text-xs">
            <span className="rl-text-muted font-bold">
              Triggered Target Roles ({simMatched.length}):{" "}
            </span>
            {simMatched.length === 0 ? (
              <span className="rl-text-muted">
                No active rules match the selected roles yet.
              </span>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {simMatched.map((m) => {
                  const tr = roleMap.get(m.targetRoleId);
                  return (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-extrabold text-emerald-500"
                    >
                      <Check className="h-3 w-3" />@{tr?.name || m.targetRoleId}{" "}
                      <span className="text-[10px] font-normal opacity-80">
                        ({m.name})
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Modal Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rl-card space-y-4 rounded-3xl border-indigo-500/45 p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="rl-text-primary text-sm font-extrabold">
              {editingId ? "Edit Conditional Logic Rule" : "Create Conditional Logic Rule"}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rl-text-muted rounded-lg p-1 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="rl-text-secondary mb-1 block text-xs font-bold">
                Rule Name *
              </label>
              <input
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Elite Legend"
                className="rl-input w-full rounded-xl px-3.5 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="rl-text-secondary mb-1 block text-xs font-bold">
                Grant Target Role *
              </label>
              <select
                required
                value={targetRoleId}
                onChange={(e) => {
                  const next = e.target.value;
                  setTargetRoleId(next);
                  setConditionRoleIds((prev) => prev.filter((x) => x !== next));
                }}
                className="rl-input w-full rounded-xl px-3 py-2.5 text-xs font-semibold"
              >
                <option value="">Select assignable role...</option>
                {assignableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    @{r.name}
                  </option>
                ))}
                {/* Editing a rule whose target is no longer assignable: keep it visible
                    (instead of a blank select) so the user can see what to change. */}
                {targetRoleId && !assignableRoles.some((r) => r.id === targetRoleId) && (
                  <option value={targetRoleId} disabled>
                    {`@${roleMap.get(targetRoleId)?.name || "deleted role"} (unavailable)`}
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="rl-text-secondary mb-1 block text-xs font-bold">
                Match Operator *
              </label>
              <div className="rl-inset grid grid-cols-2 gap-1 rounded-xl p-1">
                {(["AND", "OR"] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setOperator(op)}
                    className={`rounded-lg py-1.5 text-xs font-extrabold transition ${
                      operator === op
                        ? "bg-indigo-600 text-white"
                        : "rl-text-muted hover:text-indigo-400"
                    }`}
                  >
                    {op === "AND" ? "AND (All)" : "OR (Any)"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="rl-text-secondary text-xs font-bold">
                IF Member Has Condition Roles ({conditionRoleIds.length} selected) *
              </label>
              <input
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Filter roles..."
                className="rl-input w-full rounded-lg px-2.5 py-1.5 text-[11px] sm:w-48"
              />
            </div>

            <div className="rl-inset flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-2xl p-3">
              {filteredPickerRoles.map((r) => {
                const picked = conditionRoleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleConditionRole(r.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      picked
                        ? "border-indigo-400 bg-indigo-500/25 rl-text-primary"
                        : "rl-inset rl-text-secondary hover:border-indigo-500/50"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: r.hexColor }}
                    />
                    @{r.name}
                    {picked && <Check className="h-3 w-3 text-indigo-300" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rl-inset rl-text-secondary rounded-xl px-4 py-2 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingId ? "Save Changes" : "Create & Reconcile"}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      {logics.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="rl-text-muted pointer-events-none absolute left-3.5 top-2.5 h-4 w-4" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter logics by name or role..."
            className="rl-input w-full rounded-xl py-2 pl-9 pr-3 text-xs"
          />
        </div>
      )}

      {/* Logics List */}
      {filteredLogics.length === 0 ? (
        <div className="rl-card rounded-3xl p-10 text-center">
          <GitBranch className="mx-auto mb-3 h-10 w-10 text-violet-400" />
          <div className="rl-text-primary text-sm font-extrabold">
            {logics.length === 0 ? "No RoleLogic Rules Yet" : "No Matching Rules"}
          </div>
          <p className="rl-text-muted mx-auto mt-1 max-w-md text-xs">
            Create your first rule to automatically grant a role when members
            hold specific AND/OR role combinations.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {filteredLogics.map((rule) => {
            const target = roleMap.get(rule.targetRoleId);
            const targetBlocked = Boolean(target && !target.assignableByBot);
            return (
              <div
                key={rule.id}
                className={`rl-card space-y-3 rounded-3xl p-4 transition ${
                  rule.enabled ? "" : "opacity-75"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rl-text-primary truncate text-sm font-extrabold">
                        {rule.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rule.enabled
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-amber-500/15 text-amber-400"
                        }`}
                      >
                        {rule.enabled ? "Active" : "Paused"}
                      </span>
                    </div>
                    {targetBlocked && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-400">
                        <AlertTriangle className="h-3 w-3" />
                        Target role sits above RoleLogic&apos;s hierarchy ceiling
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busyId === rule.id}
                      onClick={() => void toggleEnabled(rule)}
                      title={rule.enabled ? "Pause rule" : "Resume rule"}
                      className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-lg p-1.5 hover:text-amber-400"
                    >
                      {rule.enabled ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      title="Edit rule"
                      className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-lg p-1.5 hover:text-indigo-400"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rule.id}
                      onClick={() => void deleteRule(rule)}
                      title="Delete rule"
                      className="rl-inset rl-tap flex items-center justify-center rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Visual Logic Chain Diagram */}
                <div className="rl-inset space-y-2.5 rounded-2xl p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rl-text-muted font-mono text-[10px] font-black uppercase">
                      IF
                    </span>
                    {rule.conditionRoleIds.map((cid, i) => {
                      const cr = roleMap.get(cid);
                      return (
                        <span key={cid} className="inline-flex items-center gap-1.5">
                          <span
                            className="rl-text-primary inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              borderColor: `${cr?.hexColor || "#6366f1"}77`,
                              backgroundColor: `${cr?.hexColor || "#6366f1"}20`,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: cr?.hexColor || "#818cf8" }}
                            />
                            @{cr?.name || cid}
                          </span>
                          {i < rule.conditionRoleIds.length - 1 && (
                            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-indigo-300">
                              {rule.operator}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  <div className="rl-divider flex flex-wrap items-center gap-2 border-t pt-2">
                    <span className="font-mono text-[10px] font-black uppercase text-emerald-400">
                      GRANT →
                    </span>
                    <span
                      className="rl-text-primary inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-extrabold"
                      style={{
                        borderColor: `${target?.hexColor || "#a855f7"}99`,
                        backgroundColor: `${target?.hexColor || "#a855f7"}26`,
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: target?.hexColor || "#a855f7" }}
                      />
                      @{target?.name || rule.targetRoleId}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
