"use client";

import { Fragment, useMemo, useState } from "react";
import { Check, ChevronDown, GripVertical, Plus, Search, Trash2 } from "lucide-react";
import {
  InlineRename,
  OperatorPill,
  OperatorToggle,
  RoleChip,
} from "@/components/logic/LogicParts";
import { MAX_ROLES_PER_GROUP, type LogicGroupDTO, type LogicOperator } from "@/lib/logic-rules";
import type { DiscordRoleDTO } from "@/lib/types";

interface Props {
  group: LogicGroupDTO;
  index: number;
  total: number;
  roleMap: Map<string, DiscordRoleDTO>;
  /** Roles that may be used as conditions (everything except @everyone and the target). */
  pickableRoles: DiscordRoleDTO[];
  nameError?: string;
  rolesError?: string;
  dragging: boolean;
  pickerOpen: boolean;
  onTogglePicker: () => void;
  onRename: (name: string) => void;
  onOperator: (op: LogicOperator) => void;
  onToggleRole: (roleId: string) => void;
  onRemoveGroup: () => void;
  canRemove: boolean;
  registerEl: (el: HTMLElement | null) => void;
  onHandlePointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHandleKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}

export function GroupCard({
  group,
  index,
  total,
  roleMap,
  pickableRoles,
  nameError,
  rolesError,
  dragging,
  pickerOpen,
  onTogglePicker,
  onRename,
  onOperator,
  onToggleRole,
  onRemoveGroup,
  canRemove,
  registerEl,
  onHandlePointerDown,
  onHandleKeyDown,
}: Props) {
  const [search, setSearch] = useState("");
  const selected = useMemo(() => new Set(group.roleIds), [group.roleIds]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? pickableRoles.filter((r) => r.name.toLowerCase().includes(q)) : pickableRoles;
  }, [pickableRoles, search]);

  const atLimit = group.roleIds.length >= MAX_ROLES_PER_GROUP;

  return (
    <div
      ref={registerEl}
      data-group-id={group.id}
      className={`rl-card relative rounded-2xl p-3.5 transition-shadow sm:p-4 ${
        dragging ? "z-20 shadow-2xl ring-2 ring-indigo-400" : ""
      }`}
      style={{ background: dragging ? "var(--rl-bg-elevated)" : undefined }}
    >
      {/* Header: handle · name · operator · delete */}
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <button
          type="button"
          aria-label={`Reorder group ${group.name}, position ${index + 1} of ${total}. Drag, or use the up and down arrow keys.`}
          onPointerDown={onHandlePointerDown}
          onKeyDown={onHandleKeyDown}
          disabled={total < 2}
          className={`rl-inset flex h-9 w-8 shrink-0 select-none items-center justify-center rounded-lg ${
            total < 2
              ? "cursor-not-allowed opacity-40"
              : dragging
                ? "cursor-grabbing text-indigo-400"
                : "rl-text-muted cursor-grab hover:text-indigo-400"
          }`}
          style={{ touchAction: "none" }}
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <span className="rl-inset hidden h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-black text-indigo-400 min-[380px]:flex">
          {index + 1}
        </span>

        <div className="flex min-w-0 flex-1 items-center">
          <InlineRename
            value={group.name}
            onCommit={onRename}
            invalid={Boolean(nameError)}
            label={`Group ${index + 1} name`}
          />
        </div>

        <div className="order-last flex w-full items-center justify-between gap-2 sm:order-none sm:w-auto sm:justify-end">
          <span className="rl-text-muted text-[10px] font-semibold sm:hidden">
            {group.operator === "AND" ? "Needs ALL roles" : "Needs ANY role"}
          </span>
          <OperatorToggle
            value={group.operator}
            onChange={onOperator}
            label={`Operator for ${group.name}`}
            size="sm"
          />
        </div>

        <button
          type="button"
          onClick={onRemoveGroup}
          disabled={!canRemove}
          aria-label={`Delete group ${group.name}`}
          className="rl-inset rl-tap flex shrink-0 items-center justify-center rounded-lg px-2.5 text-rose-400 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {nameError && <p className="mt-1.5 text-[11px] text-rose-400">{nameError}</p>}

      <p className="rl-text-muted mt-2 hidden text-[11px] sm:block">
        {group.operator === "AND"
          ? "Matches when the member has ALL of these roles."
          : "Matches when the member has ANY of these roles."}
      </p>

      {/* Role chips with the group's operator between them */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {group.roleIds.length === 0 && (
          <span className="rl-text-muted text-[11px] italic">No roles yet. Add at least one.</span>
        )}
        {group.roleIds.map((id, i) => (
          <Fragment key={id}>
            <RoleChip role={roleMap.get(id)} fallbackId={id} onRemove={() => onToggleRole(id)} />
            {i < group.roleIds.length - 1 && <OperatorPill op={group.operator} />}
          </Fragment>
        ))}
      </div>
      {rolesError && <p className="mt-1.5 text-[11px] text-rose-400">{rolesError}</p>}

      {/* Role picker */}
      <button
        type="button"
        onClick={onTogglePicker}
        aria-expanded={pickerOpen}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-indigo-500/50 px-3 py-2 text-[11px] font-extrabold text-indigo-400 transition hover:bg-indigo-500/10"
      >
        <Plus className="h-3.5 w-3.5" />
        {pickerOpen ? "Close role list" : "Add roles"}
        <ChevronDown className={`h-3.5 w-3.5 transition ${pickerOpen ? "rotate-180" : ""}`} />
      </button>

      {pickerOpen && (
        <div className="rl-inset mt-2.5 space-y-2 rounded-2xl p-2.5">
          <div className="relative">
            <Search className="rl-text-muted pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search roles…"
              aria-label={`Search roles for ${group.name}`}
              className="rl-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
            />
          </div>
          <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {visible.length === 0 && (
              <p className="rl-text-muted col-span-full py-3 text-center text-[11px]">
                No roles match “{search}”.
              </p>
            )}
            {visible.map((r) => {
              const on = selected.has(r.id);
              const blocked = !on && atLimit;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={blocked}
                  onClick={() => onToggleRole(r.id)}
                  aria-pressed={on}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    on
                      ? "border-indigo-400 bg-indigo-500/20 rl-text-primary"
                      : "rl-card rl-text-secondary hover:border-indigo-500/50"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: r.hexColor }}
                  />
                  <span className="min-w-0 flex-1 truncate">@{r.name}</span>
                  {on && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-400" />}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between px-0.5 text-[10px]">
            <span className="rl-text-muted">
              {group.roleIds.length}/{MAX_ROLES_PER_GROUP} selected
            </span>
            <button
              type="button"
              onClick={onTogglePicker}
              className="font-extrabold text-indigo-400 hover:underline"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
