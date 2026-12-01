"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { MessageType, PanelMode } from "@/lib/panel-rules";
import type { DiscordRoleDTO } from "@/lib/types";
import type { DraftGroup, DraftOption } from "./draft";

interface Props {
  mode: PanelMode;
  messageType: MessageType;
  title: string;
  description: string;
  groups: DraftGroup[];
  options: DraftOption[];
  roleMap: Map<string, DiscordRoleDTO>;
  channelName: string;
}

/** Renders what the bot will post, using Discord's own dark palette on purpose. */
export function DiscordPreview({
  mode,
  messageType,
  title,
  description,
  groups,
  options,
  roleMap,
  channelName,
}: Props) {
  // Only options that already have a role are shown in the preview.
  const filled = useMemo(() => options.filter((o) => o.roleId), [options]);

  const grouped = useMemo(() => {
    return groups
      .map((g) => ({ group: g, items: filled.filter((o) => o.groupId === g.id) }))
      .filter((x) => x.items.length > 0);
  }, [groups, filled]);

  const labelFor = (o: DraftOption) =>
    o.label.trim() || roleMap.get(o.roleId)?.name || "Role";

  const mention = (roleId: string) => {
    const r = roleMap.get(roleId);
    const color = r && r.color ? r.hexColor : "#c9cdfb";
    return (
      <span
        className="rounded px-1 font-medium"
        style={{ color, backgroundColor: `${color}26` }}
      >
        @{r?.name || "unknown-role"}
      </span>
    );
  };

  const header = (g: DraftGroup) =>
    `${g.name || "default"} · ${
      g.mode === "exclusive" ? "Choose one" : `Choose up to ${Math.max(1, Math.min(25, g.max))}`
    }`;

  const buttonRows: DraftOption[][] = [];
  if (mode === "buttons") {
    for (let i = 0; i < filled.length; i += 5) buttonRows.push(filled.slice(i, i + 5));
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#313338] p-4 text-slate-100 shadow-inner">
      <div className="mb-1 text-[10px] font-semibold text-slate-400">
        #{channelName || "channel"}
      </div>
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-black text-white">
          RL
        </span>
        <span className="text-xs font-bold text-white">SSE RoleLogic</span>
        <span className="rounded bg-[#5865F2] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
          App
        </span>
      </div>

      {messageType === "embed" ? (
        <div className="rounded-lg border-l-4 border-[#5865F2] bg-[#2B2D31] p-3.5 text-xs">
          <div className="break-words font-bold text-white">
            {title.trim() || "Choose your roles"}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-300">
            {description.trim() || "Choose the roles you want from the options below."}
          </p>
          {grouped.length === 0 ? (
            <p className="mt-2.5 text-[11px] italic text-slate-400">
              No roles have been added to this panel yet.
            </p>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group.id} className="mt-2.5 space-y-1 text-[11px]">
                <div className="break-words font-bold text-slate-200">{header(group)}</div>
                {items.map((o) => (
                  <div key={o.key} className="break-words text-slate-300">
                    {o.emoji ? `${o.emoji} ` : ""}
                    <strong>{labelFor(o)}</strong> — {mention(o.roleId)}
                  </div>
                ))}
              </div>
            ))
          )}
          <div className="mt-3 text-[10px] text-slate-400">{mode} role selection</div>
        </div>
      ) : (
        <div className="space-y-1.5 text-xs text-slate-200">
          <div className="break-words font-bold text-white">
            {title.trim() || "Choose your roles"}
          </div>
          <p className="whitespace-pre-wrap break-words text-[11px] text-slate-300">
            {(description.trim() || "Choose the roles you want from the options below.").slice(0, 700)}
          </p>
          {grouped.map(({ group, items }) => (
            <div key={group.id} className="pt-1.5 text-[11px]">
              <div className="break-words font-bold text-white">{header(group)}</div>
              {items.map((o) => (
                <div key={o.key} className="break-words">
                  {o.emoji ? `${o.emoji} ` : ""}
                  {labelFor(o)} — {mention(o.roleId)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {filled.length > 0 && (
        <div className="mt-3">
          {mode === "buttons" && (
            <div className="space-y-1.5">
              {buttonRows.map((row, i) => (
                <div key={i} className="flex flex-wrap gap-1.5">
                  {row.map((o) => (
                    <span
                      key={o.key}
                      className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#5865F2] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {o.emoji && <span>{o.emoji}</span>}
                      <span className="truncate">{labelFor(o)}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}

          {mode === "dropdown" && (
            <div className="space-y-1.5">
              {grouped.slice(0, 5).map(({ group }) => (
                <div
                  key={group.id}
                  className="flex items-center justify-between rounded-md border border-[#1E1F22] bg-[#1E1F22] px-3 py-2 text-[11px] text-slate-400"
                >
                  <span className="truncate">Choose {group.name || "default"} roles</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                </div>
              ))}
            </div>
          )}

          {mode === "reaction" && (
            <div className="flex flex-wrap gap-1.5">
              {filled.map((o) => (
                <span
                  key={o.key}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#5865F2]/60 bg-[#5865F2]/20 px-2 py-0.5 text-[11px]"
                >
                  <span>{o.emoji || "❔"}</span>
                  <span className="text-slate-200">1</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
