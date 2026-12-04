"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { EmojiGlyph } from "@/components/panels/EmojiField";
import {
  cleanLabel,
  groupDisplay,
  limitHint,
  resolveEmojiInput,
  type MessageType,
  type PanelMode,
} from "@/lib/panel-rules";
import type { DiscordEmojiDTO, DiscordRoleDTO } from "@/lib/types";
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
  /** Show the automatic "Default / role list" (the predefined list). */
  showRoleList: boolean;
  emojis: DiscordEmojiDTO[];
  /** Existing message the roles are added to: its own text is shown and never changed. */
  attached?: { authorName: string; contentPreview: string } | null;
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
  showRoleList,
  emojis,
  attached = null,
}: Props) {
  // `:name:` is turned into the real emoji so the preview matches what Discord shows.
  const emojiOf = (raw: string): string => {
    const r = resolveEmojiInput(raw, emojis);
    return r.ok ? r.value : raw.trim();
  };

  // Only options that already have a role are shown in the preview.
  const filled = useMemo(() => options.filter((o) => o.roleId), [options]);

  const grouped = useMemo(
    () =>
      groups
        .map((g) => ({ group: g, items: filled.filter((o) => o.groupId === g.id) }))
        .filter((x) => x.items.length > 0),
    [groups, filled]
  );

  // No double emoji: a role called "🎮 Gamer" with the emoji 🎮 reads "Gamer".
  const labelFor = (o: DraftOption) => {
    const roleName = roleMap.get(o.roleId)?.name;
    return cleanLabel(o.label.trim() || roleName || "Role", emojiOf(o.emoji), roleName);
  };

  const mention = (roleId: string) => {
    const r = roleMap.get(roleId);
    const color = r && r.color ? r.hexColor : "#c9cdfb";
    return (
      <span className="rounded px-1 font-medium" style={{ color, backgroundColor: `${color}26` }}>
        @{r?.name || "unknown-role"}
      </span>
    );
  };

  const heading = (g: DraftGroup, count: number) => {
    const hint = limitHint(g.mode, g.min, g.mode === "exclusive" ? 1 : g.max, count);
    return `${groupDisplay(g.name || "default")}${hint ? ` · ${hint}` : ""}`;
  };

  const buttonRows: DraftOption[][] = [];
  if (mode === "buttons") {
    for (let i = 0; i < filled.length; i += 5) buttonRows.push(filled.slice(i, i + 5));
  }

  const roleLines = (
    <>
      {grouped.map(({ group, items }) => (
        <div key={group.id} className="mt-2.5 space-y-1 text-[11px]">
          <div className="break-words font-bold text-slate-200">{heading(group, items.length)}</div>
          {items.map((o) => (
            <div key={o.key} className="break-words text-slate-300">
              {o.emoji.trim() && (
                <>
                  <EmojiGlyph value={emojiOf(o.emoji)} size={16} />{" "}
                </>
              )}
              {messageType === "embed" ? <strong>{labelFor(o)}</strong> : labelFor(o)} — {mention(o.roleId)}
            </div>
          ))}
        </div>
      ))}
    </>
  );

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#313338] p-4 text-slate-100 shadow-inner">
      <div className="mb-1 text-[10px] font-semibold text-slate-400">#{channelName || "channel"}</div>

      {attached ? (
        <>
          <div className="mb-1.5 text-xs font-bold text-white">{attached.authorName}</div>
          <p className="whitespace-pre-wrap break-words text-[12px] text-slate-200">
            {attached.contentPreview || "(message)"}
          </p>
          <div className="mt-1.5 text-[10px] italic text-slate-400">
            The message text is not changed — only the roles below are added.
          </div>
        </>
      ) : (
        <>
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
              <div className="break-words font-bold text-white">{title.trim() || "Choose your roles"}</div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[11px] text-slate-300">
                {description.trim() || "Choose the roles you want from the options below."}
              </p>
              {showRoleList &&
                (grouped.length === 0 ? (
                  <p className="mt-2.5 text-[11px] italic text-slate-400">No roles have been added to this panel yet.</p>
                ) : (
                  roleLines
                ))}
            </div>
          ) : (
            <div className="space-y-1.5 text-xs text-slate-200">
              <div className="break-words font-bold text-white">{title.trim() || "Choose your roles"}</div>
              <p className="whitespace-pre-wrap break-words text-[11px] text-slate-300">
                {(description.trim() || "Choose the roles you want from the options below.").slice(0, 700)}
              </p>
              {showRoleList && roleLines}
            </div>
          )}
        </>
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
                      {o.emoji.trim() && <EmojiGlyph value={emojiOf(o.emoji)} size={16} />}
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
                  {o.emoji.trim() ? <EmojiGlyph value={emojiOf(o.emoji)} size={16} /> : <span>❔</span>}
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
