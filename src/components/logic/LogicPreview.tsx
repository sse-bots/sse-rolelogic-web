"use client";

import { Fragment, useMemo, useState } from "react";
import { Check, FlaskConical, X } from "lucide-react";
import { OperatorPill, RoleChip } from "@/components/logic/LogicParts";
import {
  allConditionRoleIds,
  describeLogic,
  evaluateGroups,
  evaluateLogic,
  type LogicGroupDTO,
  type LogicOperator,
} from "@/lib/logic-rules";
import type { DiscordRoleDTO } from "@/lib/types";

interface Props {
  groups: LogicGroupDTO[];
  groupOperator: LogicOperator;
  targetRoleId: string;
  roleMap: Map<string, DiscordRoleDTO>;
}

/**
 * Read-only picture of the rule plus a "what if a member has these roles?"
 * tester. Uses the same `evaluateLogic` the bot's engine mirrors.
 */
export function LogicPreview({ groups, groupOperator, targetRoleId, roleMap }: Props) {
  const [held, setHeld] = useState<Set<string>>(new Set());

  const usedRoleIds = useMemo(() => allConditionRoleIds(groups), [groups]);
  const nameOf = (id: string) => roleMap.get(id)?.name || "deleted-role";
  const target = roleMap.get(targetRoleId);
  const usable = groups.filter((g) => g.roleIds.length > 0);

  // Ignore held roles that were removed from the rule while testing.
  const heldNow = useMemo(
    () => new Set(Array.from(held).filter((id) => usedRoleIds.includes(id))),
    [held, usedRoleIds]
  );
  const groupResults = useMemo(() => evaluateGroups(groups, heldNow), [groups, heldNow]);
  const matches = evaluateLogic(groups, groupOperator, heldNow);

  function toggle(id: string) {
    setHeld((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      {/* Diagram */}
      <div className="rl-card space-y-3 rounded-3xl p-4">
        <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
          How this rule reads
        </div>

        {usable.length === 0 ? (
          <p className="rl-text-muted text-xs">Add roles to a group to see the rule here.</p>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-black uppercase text-indigo-400">IF</span>
              <span className="rl-divider h-px flex-1 border-t" />
            </div>
            {usable.map((g, gi) => (
              <Fragment key={g.id}>
                <div className="rl-inset rounded-2xl p-2.5">
                  <div className="rl-text-muted mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide">
                    <span className="truncate">{g.name}</span>
                    <span className="font-mono normal-case opacity-70">
                      · {g.operator === "AND" ? "all of" : "any of"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {g.roleIds.map((id, i) => (
                      <Fragment key={id}>
                        <RoleChip role={roleMap.get(id)} fallbackId={id} />
                        {i < g.roleIds.length - 1 && <OperatorPill op={g.operator} />}
                      </Fragment>
                    ))}
                  </div>
                </div>
                {gi < usable.length - 1 && (
                  <div className="flex items-center justify-center py-0.5">
                    <OperatorPill op={groupOperator} />
                  </div>
                )}
              </Fragment>
            ))}
            <div className="flex items-center gap-2 pt-1">
              <span className="font-mono text-[10px] font-black uppercase text-emerald-400">
                GRANT →
              </span>
              {target ? (
                <RoleChip role={target} fallbackId={targetRoleId} />
              ) : (
                <span className="rl-text-muted text-[11px] italic">pick a target role</span>
              )}
            </div>
            <p className="rl-text-muted break-words pt-1 font-mono text-[10px] leading-relaxed">
              {describeLogic(groups, groupOperator, nameOf)}
            </p>
          </div>
        )}
      </div>

      {/* Simulator */}
      <div className="rl-card space-y-3 rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-500">
            <FlaskConical className="h-3.5 w-3.5" />
            Test a member
          </div>
          {held.size > 0 && (
            <button
              type="button"
              onClick={() => setHeld(new Set())}
              className="rl-text-muted text-[10px] font-bold hover:text-indigo-400"
            >
              Clear
            </button>
          )}
        </div>

        {usedRoleIds.length === 0 ? (
          <p className="rl-text-muted text-xs">Add condition roles first, then tick the ones a member has.</p>
        ) : (
          <>
            <p className="rl-text-muted text-[11px]">Tick the roles this member already has:</p>
            <div className="flex flex-wrap gap-1.5">
              {usedRoleIds.map((id) => {
                const r = roleMap.get(id);
                const on = held.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggle(id)}
                    aria-pressed={on}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      on
                        ? "border-cyan-400 bg-cyan-500/20 rl-text-primary"
                        : "rl-inset rl-text-muted hover:text-indigo-400"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: r?.hexColor || "#6366f1" }}
                    />
                    @{r?.name || "deleted-role"}
                  </button>
                );
              })}
            </div>

            <ul className="space-y-1">
              {groups.map((g, i) => {
                const res = groupResults[i];
                if (!res || res.empty) return null;
                return (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="rl-text-secondary min-w-0 truncate">{g.name}</span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 font-extrabold ${
                        res.matched ? "text-emerald-500" : "text-rose-400"
                      }`}
                    >
                      {res.matched ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {res.matched ? "matched" : "not matched"}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div
              role="status"
              className={`rounded-2xl border p-3 text-xs font-extrabold ${
                matches
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-400"
              }`}
            >
              {matches
                ? `✓ This member would get @${target?.name || "the target role"}`
                : `✗ This member would NOT get @${target?.name || "the target role"}`}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
