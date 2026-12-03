"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { MAX_GROUP_NAME, type LogicOperator } from "@/lib/logic-rules";
import type { DiscordRoleDTO } from "@/lib/types";

/** Compact AND / OR switch. */
export function OperatorToggle({
  value,
  onChange,
  label,
  size = "md",
}: {
  value: LogicOperator;
  onChange: (v: LogicOperator) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="rl-inset inline-grid grid-cols-2 gap-0.5 rounded-xl p-0.5"
    >
      {(["AND", "OR"] as const).map((op) => (
        <button
          key={op}
          type="button"
          role="radio"
          aria-checked={value === op}
          onClick={() => onChange(op)}
          className={`rounded-lg font-mono font-black transition ${
            size === "sm" ? "px-3 py-1 text-[10px]" : "px-4 py-1.5 text-[11px]"
          } ${
            value === op
              ? op === "AND"
                ? "bg-indigo-600 text-white shadow"
                : "bg-violet-600 text-white shadow"
              : "rl-text-muted hover:text-indigo-400"
          }`}
        >
          {op}
        </button>
      ))}
    </div>
  );
}

/** Small pill that sits between two roles / two groups. */
export function OperatorPill({ op }: { op: LogicOperator }) {
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 font-mono text-[9px] font-black ${
        op === "AND" ? "bg-indigo-500/20 text-indigo-400" : "bg-violet-500/20 text-violet-400"
      }`}
    >
      {op}
    </span>
  );
}

export function RoleChip({
  role,
  fallbackId,
  onRemove,
  muted = false,
}: {
  role?: DiscordRoleDTO;
  fallbackId: string;
  onRemove?: () => void;
  muted?: boolean;
}) {
  const color = role?.hexColor || "#6366f1";
  return (
    <span
      className={`rl-text-primary inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-2 text-[11px] font-bold ${
        onRemove ? "pr-0.5" : "pr-2"
      } ${muted ? "opacity-60" : ""}`}
      style={{ borderColor: `${color}77`, backgroundColor: `${color}20` }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">@{role?.name || `deleted-${fallbackId.slice(-4)}`}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${role?.name || "role"}`}
          className="rl-tap flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[13px] leading-none hover:bg-rose-500/25 hover:text-rose-400"
        >
          ×
        </button>
      )}
    </span>
  );
}

/**
 * Group name that shows as text with a pencil; click (or double-click) to
 * rename in place. Enter / blur saves, Escape cancels.
 */
export function InlineRename({
  value,
  onCommit,
  invalid = false,
  label,
}: {
  value: string;
  onCommit: (next: string) => void;
  invalid?: boolean;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  function commit() {
    if (cancelled.current) {
      cancelled.current = false;
      setEditing(false);
      return;
    }
    const next = draft.trim().slice(0, MAX_GROUP_NAME);
    if (next) onCommit(next);
    else setDraft(value);
    setEditing(false);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        aria-label={label}
        value={draft}
        maxLength={MAX_GROUP_NAME}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelled.current = true;
            setDraft(value);
            setEditing(false);
          }
        }}
        className="rl-input min-w-0 flex-1 rounded-lg px-2.5 py-1 text-sm font-extrabold"
      />
    );
  }

  return (
    <button
      type="button"
      title="Rename group"
      aria-label={`${label}: ${value}. Click to rename`}
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      className={`group flex min-w-0 items-center gap-1.5 rounded-lg px-1 py-0.5 text-left transition hover:bg-indigo-500/10 ${
        invalid ? "ring-1 ring-rose-500/60" : ""
      }`}
    >
      <span className="rl-text-primary truncate text-sm font-extrabold">{value}</span>
      <Pencil className="rl-text-muted h-3.5 w-3.5 shrink-0 transition group-hover:text-indigo-400" />
    </button>
  );
}
