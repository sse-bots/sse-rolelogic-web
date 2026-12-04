"use client";

import { Plus, Trash2 } from "lucide-react";
import { NumberField } from "@/components/panels/NumberField";
import type { DraftGroup } from "@/components/panels/draft";
import { MAX_DROPDOWN_GROUPS, limitHint, type GroupMode, type PanelMode } from "@/lib/panel-rules";

function Segmented({
  value,
  onChange,
  label,
}: {
  value: GroupMode;
  onChange: (v: GroupMode) => void;
  label: string;
}) {
  const options: Array<{ value: GroupMode; label: string }> = [
    { value: "multi", label: "Several roles" },
    { value: "exclusive", label: "One role only" },
  ];
  return (
    <div role="radiogroup" aria-label={label} className="rl-inset grid grid-cols-2 gap-1 rounded-xl p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-2 py-2 text-[11px] font-bold transition ${
            value === o.value ? "bg-indigo-600 text-white shadow" : "rl-text-muted"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface Props {
  groups: DraftGroup[];
  mode: PanelMode;
  roleCounts: Record<string, number>;
  groupErrors: Record<string, string | undefined>;
  onUpdate: (id: string, patch: Partial<DraftGroup>) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  /** Emoji panels keep a single group unless an older panel already has several. */
  allowGroups: boolean;
}

export function GroupSettings({
  groups,
  mode,
  roleCounts,
  groupErrors,
  onUpdate,
  onAdd,
  onRemove,
  allowGroups,
}: Props) {
  const multi = groups.length > 1;

  return (
    <div className="rl-inset space-y-3 rounded-2xl p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="rl-text-primary text-xs font-extrabold">
            {multi ? "Selection groups" : "How many roles can a member pick?"}
          </div>
          {mode === "dropdown" && (
            <p className="rl-text-muted mt-0.5 text-[10px]">
              Each group becomes its own dropdown menu (up to {MAX_DROPDOWN_GROUPS}).
            </p>
          )}
        </div>
        {allowGroups && (
          <button
            type="button"
            onClick={onAdd}
            disabled={mode === "dropdown" && groups.length >= MAX_DROPDOWN_GROUPS}
            className="rl-card rl-text-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold hover:text-indigo-400 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            Add group
          </button>
        )}
      </div>

      {groups.map((g, idx) => {
        const exclusive = g.mode === "exclusive";
        const count = roleCounts[g.id] ?? 0;
        const hint = limitHint(g.mode, g.min, g.max, count);
        return (
          <div key={g.id} className={multi ? "rl-card space-y-2.5 rounded-xl p-3" : "space-y-2.5"}>
            {multi && (
              <div className="flex items-center gap-2">
                <input
                  aria-label={`Group ${idx + 1} name`}
                  value={g.name}
                  maxLength={40}
                  onChange={(e) => onUpdate(g.id, { name: e.target.value })}
                  placeholder="Group name (e.g. Region)"
                  className="rl-input min-w-0 flex-1 rounded-xl px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => onRemove(g.id)}
                  aria-label={`Remove group ${g.name}`}
                  className="rl-inset rl-tap flex shrink-0 items-center justify-center rounded-lg px-2.5 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <Segmented
              value={g.mode}
              onChange={(v) => onUpdate(g.id, { mode: v })}
              label={`Selection rule for ${g.name}`}
            />

            {exclusive ? (
              <label className="rl-text-secondary flex cursor-pointer items-start gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={g.min >= 1}
                  onChange={(e) => onUpdate(g.id, { min: e.target.checked ? 1 : 0 })}
                  className="mt-0.5 h-4 w-4 accent-indigo-500"
                />
                <span>
                  <strong className="rl-text-primary">Required</strong> — members always keep one role
                  (they can switch, but not remove it).
                </span>
              </label>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor={`min-${g.id}`} className="rl-text-muted mb-1 block text-[11px] font-semibold">
                    At least
                  </label>
                  <NumberField
                    id={`min-${g.id}`}
                    value={g.min}
                    min={0}
                    max={25}
                    onValue={(n) => onUpdate(g.id, { min: n })}
                  />
                </div>
                <div>
                  <label htmlFor={`max-${g.id}`} className="rl-text-muted mb-1 block text-[11px] font-semibold">
                    At most
                  </label>
                  <NumberField
                    id={`max-${g.id}`}
                    value={g.max}
                    min={1}
                    max={25}
                    onValue={(n) => onUpdate(g.id, { max: n })}
                  />
                </div>
              </div>
            )}

            <p className="rl-text-muted text-[10px] leading-relaxed">
              {hint ? <>Shown in the message as “{hint}”. </> : "No limit is shown in the message. "}
              {g.min > 0 &&
                (mode === "reaction"
                  ? "If a member removes a reaction that would drop them below the minimum, the bot keeps the role."
                  : "Members can't remove a role if it would drop them below the minimum.")}
            </p>
            {groupErrors[g.id] && <p className="text-[11px] text-rose-400">{groupErrors[g.id]}</p>}
          </div>
        );
      })}
    </div>
  );
}
