"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  Layers,
  Loader2,
  Plus,
  Save,
  Send,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useUnsavedGuard } from "@/components/useUnsavedGuard";
import { GroupCard } from "@/components/logic/GroupCard";
import { LogicPreview } from "@/components/logic/LogicPreview";
import { OperatorPill, OperatorToggle } from "@/components/logic/LogicParts";
import { uid } from "@/components/panels/draft";
import {
  MAX_GROUP_NAME,
  MAX_LOGIC_GROUPS,
  MAX_ROLES_PER_GROUP,
  groupNameKey,
  type LogicGroupDTO,
  type LogicOperator,
} from "@/lib/logic-rules";
import type {
  BotPermissionsCheck,
  DiscordRoleDTO,
  RoleLogicRuleDTO,
} from "@/lib/types";

export interface LogicEditorContext {
  guild: { id: string; name: string; iconUrl: string | null };
  roles: DiscordRoleDTO[];
  botCheck: BotPermissionsCheck;
  existingNames: Array<{ id: string; name: string }>;
}

interface Props {
  guildId: string;
  ctx: LogicEditorContext;
  /** Present when editing an existing rule. */
  logic?: RoleLogicRuleDTO;
}

function newDraftGroup(existing: LogicGroupDTO[]): LogicGroupDTO {
  let n = existing.length + 1;
  const taken = new Set(existing.map((g) => groupNameKey(g.name)));
  while (taken.has(`group ${n}`)) n += 1;
  return { id: uid("g"), name: `Group ${n}`, operator: "AND", roleIds: [] };
}

export function LogicEditor({ guildId, ctx, logic }: Props) {
  const router = useRouter();
  const isEdit = Boolean(logic);

  const [name, setName] = useState(logic?.name ?? "");
  const [targetRoleId, setTargetRoleId] = useState(logic?.targetRoleId ?? "");
  const [enabled, setEnabled] = useState(logic?.enabled ?? true);
  const [groupOperator, setGroupOperator] = useState<LogicOperator>(
    logic?.groupOperator ?? "AND"
  );
  const [groups, setGroups] = useState<LogicGroupDTO[]>(() =>
    logic && logic.groups.length > 0
      ? logic.groups.map((g) => ({ ...g, roleIds: [...g.roleIds] }))
      : [{ id: uid("g"), name: "Group 1", operator: "AND", roleIds: [] }]
  );

  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pickerId, setPickerId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const skipGuard = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef(new Map<string, HTMLElement>());

  const snapshot = (): string =>
    JSON.stringify({ name, targetRoleId, enabled, groupOperator, groups });
  const [initialSnapshot] = useState(snapshot);
  const dirty = snapshot() !== initialSnapshot;
  const { pendingHref, cancelLeave, confirmLeave } = useUnsavedGuard(dirty, skipGuard);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (skipGuard.current) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!previewOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [previewOpen]);

  // ----- derived ------------------------------------------------------------
  const roleMap = useMemo(() => new Map(ctx.roles.map((r) => [r.id, r])), [ctx.roles]);
  const usableTargets = useMemo(
    () => ctx.roles.filter((r) => !r.isDefault && r.assignableByBot),
    [ctx.roles]
  );
  const blockedTargets = useMemo(
    () => ctx.roles.filter((r) => !r.isDefault && !r.assignableByBot),
    [ctx.roles]
  );
  // Conditions only READ a member's roles, so roles above the bot are fine here.
  const pickableRoles = useMemo(
    () => ctx.roles.filter((r) => !r.isDefault && r.id !== targetRoleId),
    [ctx.roles, targetRoleId]
  );

  const validation = useMemo(() => {
    const field: { name?: string; target?: string; groups?: string } = {};
    const groupErrors: Record<string, { name?: string; roles?: string }> = {};

    const trimmed = name.trim();
    if (trimmed.length < 2) field.name = "Give the rule a name (at least 2 characters).";
    else if (
      ctx.existingNames.some(
        (n) => n.id !== logic?.id && n.name.trim().toLowerCase() === trimmed.toLowerCase()
      )
    )
      field.name = `A rule named “${trimmed}” already exists.`;

    if (!targetRoleId) field.target = "Choose the role to grant.";
    else {
      const t = roleMap.get(targetRoleId);
      if (!t) field.target = "This role no longer exists.";
      else if (!t.assignableByBot)
        field.target = `@${t.name} is above the bot's highest role or managed — pick another.`;
    }

    if (groups.length === 0) field.groups = "Add at least one condition group.";

    const seen = new Map<string, string>();
    for (const g of groups) {
      const e: { name?: string; roles?: string } = {};
      const key = groupNameKey(g.name);
      if (!key) e.name = "Every group needs a name.";
      else if (seen.has(key)) e.name = "Another group already has this name.";
      seen.set(key, g.id);
      if (g.roleIds.length === 0) e.roles = "Add at least one role to this group.";
      else if (g.roleIds.some((id) => !roleMap.has(id)))
        e.roles = "A role in this group was deleted from Discord. Remove it.";
      if (e.name || e.roles) groupErrors[g.id] = e;
    }

    const first =
      field.name ||
      field.target ||
      field.groups ||
      Object.values(groupErrors)
        .flatMap((x) => [x.name, x.roles])
        .find(Boolean) ||
      null;
    return { field, groupErrors, blocking: first };
  }, [name, targetRoleId, groups, roleMap, ctx.existingNames, logic?.id]);

  // ----- mutations ----------------------------------------------------------
  function updateGroup(id: string, patch: Partial<LogicGroupDTO>) {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function toggleRole(groupId: string, roleId: string) {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        if (g.roleIds.includes(roleId))
          return { ...g, roleIds: g.roleIds.filter((x) => x !== roleId) };
        if (g.roleIds.length >= MAX_ROLES_PER_GROUP) return g;
        return { ...g, roleIds: [...g.roleIds, roleId] };
      })
    );
  }

  function changeTarget(next: string) {
    setTargetRoleId(next);
    // The target can't also be a condition (the bot would never be able to evaluate it).
    setGroups((prev) =>
      prev.map((g) => ({ ...g, roleIds: g.roleIds.filter((x) => x !== next) }))
    );
  }

  function addGroup() {
    if (groups.length >= MAX_LOGIC_GROUPS) return;
    const g = newDraftGroup(groups);
    setGroups((prev) => [...prev, g]);
    setPickerId(g.id);
  }

  function removeGroup(id: string) {
    if (groups.length <= 1) return;
    setGroups((prev) => prev.filter((g) => g.id !== id));
    if (pickerId === id) setPickerId(null);
  }

  // ----- drag & drop (pointer events: works with mouse, touch and pen) --------
  function moveGroup(id: string, dir: -1 | 1) {
    setGroups((prev) => {
      const from = prev.findIndex((g) => g.id === id);
      const to = from + dir;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
  }

  // The dragged id lives in a ref as well as state: the animation-frame loop
  // below must always see the latest value (state would be stale in its closure).
  const dragIdRef = useRef<string | null>(null);
  const lastYRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  /** Swap the dragged group with a neighbour once the pointer crosses that neighbour's midpoint. */
  function reorderAt(y: number) {
    const id = dragIdRef.current;
    if (!id) return;
    setGroups((prev) => {
      const from = prev.findIndex((g) => g.id === id);
      if (from < 0) return prev;
      const mid = (gid: string) => {
        const r = cardEls.current.get(gid)?.getBoundingClientRect();
        return r ? r.top + r.height / 2 : null;
      };
      let to = from;
      if (from > 0) {
        const m = mid(prev[from - 1].id);
        if (m !== null && y < m) to = from - 1;
      }
      if (to === from && from < prev.length - 1) {
        const m = mid(prev[from + 1].id);
        if (m !== null && y > m) to = from + 1;
      }
      if (to === from) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const dragCleanupRef = useRef<(() => void) | null>(null);

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    dragCleanupRef.current?.();

    dragIdRef.current = id;
    lastYRef.current = e.clientY;
    setDragId(id);
    setPickerId(null);
    document.body.style.userSelect = "none";

    // Listen on `window`, not on the handle: swapping two cards makes React MOVE
    // the dragged card's DOM node, and browsers drop pointer capture from a node
    // that is moved. Window listeners keep receiving the pointer for the whole drag.
    const move = (ev: PointerEvent) => {
      lastYRef.current = ev.clientY;
      reorderAt(ev.clientY);
    };

    // Runs every frame: keeps scrolling while the pointer is held near the
    // top/bottom edge (a stationary finger sends no move events) and re-checks
    // the order because scrolling moves the cards under the pointer.
    const tick = () => {
      const y = lastYRef.current;
      if (y < 90) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 90) window.scrollBy(0, 12);
      reorderAt(y);
      rafRef.current = requestAnimationFrame(tick);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      dragIdRef.current = null;
      dragCleanupRef.current = null;
      document.body.style.userSelect = "";
    };

    function end() {
      cleanup();
      const list = groupsRef.current;
      const idx = list.findIndex((g) => g.id === id);
      if (idx >= 0) setAnnounce(`${list[idx].name} moved to position ${idx + 1} of ${list.length}`);
      setDragId(null);
    }

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    dragCleanupRef.current = cleanup;
    rafRef.current = requestAnimationFrame(tick);
  }

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
    },
    []
  );

  function handleHandleKey(e: React.KeyboardEvent<HTMLButtonElement>, id: string) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const from = groups.findIndex((g) => g.id === id);
    const dir = e.key === "ArrowUp" ? -1 : 1;
    const to = from + dir;
    if (to < 0 || to >= groups.length) return;
    moveGroup(id, dir);
    setAnnounce(`${groups[from].name} moved to position ${to + 1} of ${groups.length}`);
  }

  // ----- save ---------------------------------------------------------------
  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (saving) return;
    setAttempted(true);
    setServerError(null);

    if (validation.blocking) {
      setServerError(validation.blocking);
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        targetRoleId,
        enabled,
        groupOperator,
        groups: groups.map((g) => ({
          id: g.id,
          name: g.name.trim(),
          operator: g.operator,
          roleIds: g.roleIds,
        })),
      };
      const res = await fetch(`/api/guilds/${guildId}/logics`, {
        method: isEdit ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEdit ? { id: logic!.id, ...payload } : payload),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        skipGuard.current = true;
        router.push(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (!res.ok) {
        setServerError(j.error || "Could not save the rule. Please try again.");
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      skipGuard.current = true;
      try {
        sessionStorage.setItem(
          "rl_flash",
          isEdit
            ? `Saved “${name.trim()}” — the bot is re-checking members.`
            : `Created “${name.trim()}” — the bot is applying it to members.`
        );
      } catch {
        /* storage can be unavailable in private mode */
      }
      router.push(`/dashboard/${guildId}?tab=logics`);
    } catch {
      setServerError("Network error — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  function leave() {
    skipGuard.current = true;
    router.push(`/dashboard/${guildId}?tab=logics`);
  }

  const showErr = <T,>(v: T | undefined) => (attempted ? v : undefined);
  const multi = groups.length > 1;

  const preview = (
    <LogicPreview
      groups={groups}
      groupOperator={groupOperator}
      targetRoleId={targetRoleId}
      roleMap={roleMap}
    />
  );

  return (
    <form onSubmit={save} className="space-y-5" noValidate>
      {/* Header */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => (dirty ? setLeaveConfirm(true) : leave())}
          className="rl-text-muted inline-flex items-center gap-1.5 text-xs font-bold hover:text-indigo-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {ctx.guild.name}
        </button>
        <div>
          <h1 className="rl-text-primary text-xl font-black sm:text-2xl">
            {isEdit ? "Edit logic rule" : "Create a logic rule"}
          </h1>
          <p className="rl-text-muted mt-1 text-xs">
            Grant a role automatically when a member matches your condition groups. Each group has
            its own AND / OR.
          </p>
        </div>
      </div>

      {(!ctx.botCheck.hasManageRoles || !ctx.botCheck.botTopRoleId) && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The bot needs the <strong>Manage Roles</strong> permission before it can grant roles.
            Saving is blocked until that&apos;s fixed in Server Settings → Roles.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7 xl:col-span-8">
          {/* 1 · Rule */}
          <section className="rl-card space-y-4 rounded-3xl p-4 sm:p-5">
            <h2 className="rl-text-primary text-sm font-extrabold">1 · Rule</h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-baseline justify-between">
                  <label htmlFor="lg-name" className="rl-text-secondary text-xs font-bold">
                    Rule name *
                  </label>
                  <span className="rl-text-muted text-[10px]">{name.length}/60</span>
                </div>
                <input
                  id="lg-name"
                  value={name}
                  maxLength={60}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Elite Legend"
                  className="rl-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                />
                {showErr(validation.field.name) && (
                  <p className="mt-1 text-[11px] text-rose-400">{validation.field.name}</p>
                )}
              </div>

              <div>
                <label htmlFor="lg-target" className="rl-text-secondary mb-1 block text-xs font-bold">
                  Role to grant *
                </label>
                <div className="relative">
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                    style={{
                      backgroundColor: roleMap.get(targetRoleId)?.hexColor || "transparent",
                    }}
                  />
                  <select
                    id="lg-target"
                    value={targetRoleId}
                    onChange={(e) => changeTarget(e.target.value)}
                    className="rl-input w-full rounded-xl py-2.5 pl-8 pr-3 text-xs font-semibold"
                  >
                    <option value="">Select a role…</option>
                    {usableTargets.map((r) => (
                      <option key={r.id} value={r.id}>
                        @{r.name}
                      </option>
                    ))}
                    {blockedTargets.length > 0 && (
                      <optgroup label="Unavailable (above the bot / managed)">
                        {blockedTargets.map((r) => (
                          <option key={r.id} value={r.id} disabled>
                            @{r.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {targetRoleId && !roleMap.has(targetRoleId) && (
                      <option value={targetRoleId} disabled>
                        Deleted role
                      </option>
                    )}
                  </select>
                </div>
                {showErr(validation.field.target) && (
                  <p className="mt-1 text-[11px] text-rose-400">{validation.field.target}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="rl-text-secondary text-xs font-bold">Status</div>
                <p className="rl-text-muted text-[11px]">
                  Paused rules keep their roles but stop granting new ones.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Rule status"
                className="rl-inset inline-grid grid-cols-2 gap-0.5 rounded-xl p-0.5"
              >
                {([true, false] as const).map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    role="radio"
                    aria-checked={enabled === v}
                    onClick={() => setEnabled(v)}
                    className={`rounded-lg px-4 py-1.5 text-[11px] font-extrabold transition ${
                      enabled === v
                        ? v
                          ? "bg-emerald-600 text-white shadow"
                          : "bg-amber-500 text-zinc-950 shadow"
                        : "rl-text-muted hover:text-indigo-400"
                    }`}
                  >
                    {v ? "Active" : "Paused"}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2 · Groups */}
          <section className="rl-card space-y-4 rounded-3xl p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="rl-text-primary flex items-center gap-2 text-sm font-extrabold">
                  <Layers className="h-4 w-4 text-violet-400" />2 · Condition groups
                </h2>
                <p className="rl-text-muted mt-0.5 text-[11px]">
                  AND / OR inside a group applies <strong>only to that group&apos;s roles</strong>.
                  Drag the grip to reorder groups; click a name to rename it.
                </p>
              </div>
              <span className="rl-inset rl-text-muted shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold">
                {groups.length}/{MAX_LOGIC_GROUPS}
              </span>
            </div>

            {multi && (
              <div className="rl-inset flex flex-wrap items-center justify-between gap-2.5 rounded-2xl p-3">
                <div className="min-w-0">
                  <div className="rl-text-primary text-xs font-extrabold">
                    How groups combine with each other
                  </div>
                  <p className="rl-text-muted text-[11px]">
                    {groupOperator === "AND"
                      ? "Every group must match."
                      : "Any one matching group is enough."}
                  </p>
                </div>
                <OperatorToggle
                  value={groupOperator}
                  onChange={setGroupOperator}
                  label="How groups combine"
                />
              </div>
            )}

            <div className="space-y-0">
              {groups.map((g, i) => (
                <div key={g.id}>
                  <GroupCard
                    group={g}
                    index={i}
                    total={groups.length}
                    roleMap={roleMap}
                    pickableRoles={pickableRoles}
                    nameError={showErr(validation.groupErrors[g.id]?.name)}
                    rolesError={showErr(validation.groupErrors[g.id]?.roles)}
                    dragging={dragId === g.id}
                    pickerOpen={pickerId === g.id}
                    onTogglePicker={() => setPickerId((cur) => (cur === g.id ? null : g.id))}
                    onRename={(next) => updateGroup(g.id, { name: next.slice(0, MAX_GROUP_NAME) })}
                    onOperator={(op) => updateGroup(g.id, { operator: op })}
                    onToggleRole={(rid) => toggleRole(g.id, rid)}
                    onRemoveGroup={() => removeGroup(g.id)}
                    canRemove={groups.length > 1}
                    registerEl={(el) => {
                      if (el) cardEls.current.set(g.id, el);
                      else cardEls.current.delete(g.id);
                    }}
                    onHandlePointerDown={(e) => handlePointerDown(e, g.id)}
                    onHandleKeyDown={(e) => handleHandleKey(e, g.id)}
                  />
                  {i < groups.length - 1 && (
                    <div className="flex items-center justify-center gap-2 py-2" aria-hidden>
                      <span className="h-px w-10 bg-indigo-500/40" />
                      <OperatorPill op={groupOperator} />
                      <span className="h-px w-10 bg-indigo-500/40" />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {showErr(validation.field.groups) && (
              <p className="text-[11px] text-rose-400">{validation.field.groups}</p>
            )}

            <button
              type="button"
              onClick={addGroup}
              disabled={groups.length >= MAX_LOGIC_GROUPS}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-indigo-500/50 px-4 py-3 text-xs font-extrabold text-indigo-400 transition hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              Add group
            </button>

            <div className="sr-only" aria-live="polite">
              {announce}
            </div>
          </section>
        </div>

        {/* Preview + simulator (desktop; phones use the "Test" sheet) */}
        <aside className="hidden min-w-0 lg:col-span-5 lg:block xl:col-span-4">
          <div className="space-y-2.5 lg:sticky lg:top-20">{preview}</div>
        </aside>
      </div>

      <div ref={errorRef}>
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">{serverError}</span>
          </div>
        )}
      </div>

      {/* Sticky action bar */}
      <div className="sticky bottom-3 z-30">
        <div
          className="rl-card flex items-center justify-between gap-2 rounded-2xl p-2.5 shadow-2xl"
          style={{ paddingBottom: "calc(0.625rem + env(safe-area-inset-bottom, 0px))" }}
        >
          <button
            type="button"
            onClick={() => (dirty ? setLeaveConfirm(true) : leave())}
            className="rl-inset rl-text-secondary rounded-xl px-4 py-2.5 text-xs font-bold"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rl-inset rl-text-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold lg:hidden"
            >
              <Eye className="h-3.5 w-3.5" />
              Test
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isEdit ? (
                <Save className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {isEdit ? "Save changes" : "Create & apply"}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile quick-test sheet */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end bg-black/60 backdrop-blur-sm lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Rule preview and tester"
            className="max-h-[85dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl p-4"
            style={{
              background: "var(--rl-bg-elevated)",
              paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="rl-text-primary text-sm font-extrabold">Preview &amp; test</div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close"
                className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-xl px-2.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {preview}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingHref !== null}
        title="Discard your changes?"
        message="You have unsaved changes. If you leave this page now they will be lost."
        confirmLabel="Discard & leave"
        cancelLabel="Keep editing"
        danger
        onCancel={cancelLeave}
        onConfirm={confirmLeave}
      />

      <ConfirmDialog
        open={leaveConfirm}
        title="Discard your changes?"
        message="You have unsaved changes to this rule. If you leave now they will be lost."
        confirmLabel="Discard & leave"
        cancelLabel="Keep editing"
        danger
        onCancel={() => setLeaveConfirm(false)}
        onConfirm={() => {
          setLeaveConfirm(false);
          leave();
        }}
      />
    </form>
  );
}
