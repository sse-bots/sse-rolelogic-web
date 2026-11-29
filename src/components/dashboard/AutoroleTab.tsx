"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Save,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import type {
  AutoroleConfigDTO,
  DiscordRoleDTO,
  RoleLogicRuleDTO,
} from "@/lib/types";

interface Props {
  guildId: string;
  roles: DiscordRoleDTO[];
  autorole: AutoroleConfigDTO;
  logics: RoleLogicRuleDTO[];
  onChanged: (toastMsg: string) => Promise<void>;
}

export function AutoroleTab({
  guildId,
  roles,
  autorole,
  logics,
  onChanged,
}: Props) {
  const [enabled, setEnabled] = useState(autorole.enabled);
  const [selectedIds, setSelectedIds] = useState<string[]>(autorole.roleIds);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(autorole.enabled);
    setSelectedIds(autorole.roleIds);
  }, [autorole.enabled, autorole.roleIds]);

  const logicTargetIds = useMemo(
    () => new Set(logics.map((l) => l.targetRoleId)),
    [logics]
  );

  const visibleRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles
      .filter((r) => !r.isDefault && !r.managed)
      .filter((r) => !q || r.name.toLowerCase().includes(q));
  }, [roles, search]);

  function toggleRole(role: DiscordRoleDTO) {
    if (!role.assignableByBot && !selectedIds.includes(role.id)) return;
    setSelectedIds((prev) =>
      prev.includes(role.id) ? prev.filter((x) => x !== role.id) : [...prev, role.id]
    );
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/guilds/${guildId}/autorole`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: selectedIds.length > 0 ? enabled : false,
          roleIds: selectedIds,
        }),
      });
      const j = await res.json();
      if (!res.ok) {
        setError(j.error || "Could not save Autorole settings.");
        return;
      }
      await onChanged(
        selectedIds.length === 0
          ? "Autorole cleared."
          : `Saved Autorole (${selectedIds.length} role(s), ${enabled ? "Active" : "Paused"}).`
      );
    } catch {
      setError("Network error while saving Autorole.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <UserPlus className="h-5 w-5 text-cyan-400" />
            Human-Only Autorole Manager
          </h2>
          <p className="rl-text-muted text-xs">
            Automatically assign these roles to new human members when they join
            your Discord server.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Autorole Config
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Active Switch Card */}
      <div className="rl-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="rl-text-primary text-sm font-extrabold">
              Autorole Status
            </div>
            <p className="rl-text-muted text-xs">
              Pausing Autorole leaves existing member roles untouched and stops
              assigning them to new joins.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          className={`rounded-xl border px-4 py-2 text-xs font-extrabold transition ${
            enabled
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400"
              : "rl-inset rl-text-muted"
          }`}
        >
          {enabled ? "Enabled · Active on Join" : "Disabled · Paused"}
        </button>
      </div>

      {/* Role Picker */}
      <div className="rl-card space-y-4 rounded-3xl p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="rl-text-primary text-xs font-extrabold">
            Select Join Roles ({selectedIds.length} selected)
          </div>
          <div className="relative sm:w-64">
            <Search className="rl-text-muted pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search server roles..."
              className="rl-input w-full rounded-xl py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {visibleRoles.map((role) => {
            const active = selectedIds.includes(role.id);
            const blocked = !role.assignableByBot;
            const overlapsLogic = logicTargetIds.has(role.id);
            return (
              <button
                key={role.id}
                type="button"
                disabled={blocked && !active}
                onClick={() => toggleRole(role)}
                className={`flex items-center justify-between gap-2 rounded-2xl border p-3 text-left transition ${
                  active
                    ? "border-cyan-400/70 bg-cyan-500/15"
                    : blocked
                      ? "rl-inset cursor-not-allowed opacity-50"
                      : "rl-inset hover:border-indigo-500/60"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: role.hexColor }}
                  />
                  <div className="min-w-0">
                    <div className="rl-text-primary truncate text-xs font-bold">
                      @{role.name}
                    </div>
                    {blocked ? (
                      <div className="inline-flex items-center gap-1 text-[10px] text-rose-400">
                        <AlertTriangle className="h-3 w-3" />
                        Above bot ceiling
                      </div>
                    ) : overlapsLogic ? (
                      <div className="text-[10px] text-violet-400">
                        Protected · Also in RoleLogic
                      </div>
                    ) : (
                      <div className="rl-text-muted text-[10px]">Assignable</div>
                    )}
                  </div>
                </div>

                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    active
                      ? "border-cyan-400 bg-cyan-500 text-zinc-950"
                      : "border-slate-600"
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
