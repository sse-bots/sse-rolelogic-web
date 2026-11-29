"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Edit3,
  Hash,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type {
  DiscordChannelDTO,
  DiscordRoleDTO,
  ReactionRoleOptionDTO,
  ReactionRolePanelDTO,
} from "@/lib/types";

interface Props {
  guildId: string;
  roles: DiscordRoleDTO[];
  channels: DiscordChannelDTO[];
  panels: ReactionRolePanelDTO[];
  onChanged: (toastMsg: string) => Promise<void>;
}

export function ReactionPanelsTab({
  guildId,
  roles,
  channels,
  panels,
  onChanged,
}: Props) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const channelMap = useMemo(
    () => new Map(channels.map((c) => [c.id, c])),
    [channels]
  );
  const assignableRoles = useMemo(
    () => roles.filter((r) => r.assignableByBot),
    [roles]
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null);

  const [channelId, setChannelId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<"buttons" | "dropdown" | "reaction">("buttons");
  const [messageType, setMessageType] = useState<"embed" | "plain">("embed");
  const [options, setOptions] = useState<ReactionRoleOptionDTO[]>([]);

  // Quick Add Option Row
  const [optRoleId, setOptRoleId] = useState("");
  const [optEmoji, setOptEmoji] = useState("");
  const [optLabel, setOptLabel] = useState("");
  const [optGroup, setOptGroup] = useState("default");
  const [optGroupMode, setOptGroupMode] = useState<"exclusive" | "multi">("multi");
  const [optMaxSelect, setOptMaxSelect] = useState(25);

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setEditingPanelId(null);
    setChannelId(channels[0]?.id || "");
    setTitle("Choose Your Roles");
    setDescription("Pick the roles you want from the options below.");
    setMode("buttons");
    setMessageType("embed");
    setOptions([]);
    setOptRoleId(assignableRoles[0]?.id || "");
    setOptEmoji("");
    setOptLabel("");
    setOptGroup("default");
    setOptGroupMode("multi");
    setOptMaxSelect(25);
    setError(null);
    setEditorOpen(true);
  }

  function openEdit(p: ReactionRolePanelDTO) {
    setEditingPanelId(p.panelId);
    setChannelId(p.channelId);
    setTitle(p.title);
    setDescription(p.description);
    setMode(p.mode);
    setMessageType(p.messageType);
    setOptions(p.options);
    setOptRoleId(assignableRoles[0]?.id || "");
    setOptEmoji("");
    setOptLabel("");
    setOptGroup("default");
    setOptGroupMode("multi");
    setOptMaxSelect(25);
    setError(null);
    setEditorOpen(true);
  }

  function addOptionRow() {
    setError(null);
    if (!optRoleId) {
      setError("Pick a role to add to this panel.");
      return;
    }
    if (options.length >= 25) {
      setError("Discord panels support a maximum of 25 role options.");
      return;
    }
    if (options.some((o) => o.role_id === optRoleId)) {
      setError("That role is already added to this panel.");
      return;
    }
    if (mode === "reaction" && !optEmoji.trim()) {
      setError("Emoji Reactions mode requires a unique emoji for every option.");
      return;
    }
    const roleObj = roleMap.get(optRoleId);
    const gKey = optGroup.trim().toLowerCase() || "default";
    const existingGroup = options.find((o) => o.group === gKey);
    const finalMode = existingGroup ? existingGroup.group_mode : optGroupMode;
    const finalMax = existingGroup
      ? existingGroup.max_select
      : finalMode === "exclusive"
        ? 1
        : Math.max(1, Math.min(25, optMaxSelect));

    setOptions((prev) => [
      ...prev,
      {
        role_id: optRoleId,
        emoji: optEmoji.trim(),
        label: (optLabel.trim() || roleObj?.name || "Role").slice(0, 80),
        description: (roleObj?.name || "Role").slice(0, 100),
        group: gKey,
        group_mode: finalMode,
        max_select: finalMax,
      },
    ]);
    setOptEmoji("");
    setOptLabel("");
  }

  function removeOptionRow(roleId: string) {
    setOptions((prev) => prev.filter((o) => o.role_id !== roleId));
  }

  async function handleSavePanel(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !description.trim()) {
      setError("Panel title and description are required.");
      return;
    }
    if (!editingPanelId && !channelId) {
      setError("Select a Discord text channel.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/panels`, {
        method: editingPanelId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingPanelId
            ? {
                action: "update",
                panelId: editingPanelId,
                title: title.trim(),
                description: description.trim(),
                messageType,
                options,
              }
            : {
                channelId,
                title: title.trim(),
                description: description.trim(),
                mode,
                messageType,
                options,
              }
        ),
      });
      const j = await res.json();
      if (!res.ok) {
        setError(j.error || "Could not save panel.");
        return;
      }
      setEditorOpen(false);
      await onChanged(
        editingPanelId
          ? `Panel "${title.trim()}" updated & queued to refresh in Discord.`
          : `Panel "${title.trim()}" created & queued to publish in Discord.`
      );
    } catch {
      setError("Network error while saving panel.");
    } finally {
      setSaving(false);
    }
  }

  async function duplicatePanel(p: ReactionRolePanelDTO) {
    setBusyId(p.panelId);
    try {
      const res = await fetch(`/api/guilds/${guildId}/panels`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "duplicate",
          panelId: p.panelId,
          targetChannelId: p.channelId,
        }),
      });
      if (res.ok) {
        await onChanged(`Duplicated "${p.title}" & queued to post in Discord.`);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function deletePanel(p: ReactionRolePanelDTO) {
    if (!confirm(`Delete Reaction Role panel "${p.title}"? Its Discord message will be removed, while existing member roles remain untouched.`)) {
      return;
    }
    setBusyId(p.panelId);
    try {
      const res = await fetch(
        `/api/guilds/${guildId}/panels?panelId=${encodeURIComponent(p.panelId)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (res.ok) {
        await onChanged(`Deleted "${p.title}" & queued message cleanup.`);
      }
    } finally {
      setBusyId(null);
    }
  }

  // Grouped preview map for the Live Discord Mockup
  const groupedPreview = useMemo(() => {
    const map = new Map<string, ReactionRoleOptionDTO[]>();
    for (const o of options) {
      const key = o.group || "default";
      const list = map.get(key) || [];
      list.push(o);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [options]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <Layers className="h-5 w-5 text-emerald-400" />
            Reaction Roles Panel Studio ({panels.length})
          </h2>
          <p className="rl-text-muted text-xs">
            Design persistent Button, Dropdown, or Emoji Reaction role panels
            with live Discord preview.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-4 py-2 text-xs font-extrabold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Create Reaction Panel
        </button>
      </div>

      {/* Panel Builder + Live Discord Preview Split View */}
      {editorOpen && (
        <form
          onSubmit={handleSavePanel}
          className="rl-card grid grid-cols-1 gap-6 rounded-3xl border-emerald-500/40 p-5 lg:grid-cols-12"
        >
          {/* Left: Form Controls */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h3 className="rl-text-primary text-sm font-extrabold">
                {editingPanelId ? "Edit Reaction Role Panel" : "New Reaction Role Panel"}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="rl-text-secondary mb-1 block text-xs font-bold">
                  Destination Channel *
                </label>
                <select
                  disabled={Boolean(editingPanelId)}
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  className="rl-input w-full rounded-xl px-3 py-2 text-xs disabled:opacity-60"
                >
                  <option value="">Pick a channel...</option>
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="rl-text-secondary mb-1 block text-xs font-bold">
                  Interaction Mode
                </label>
                <select
                  disabled={Boolean(editingPanelId)}
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as "buttons" | "dropdown" | "reaction")
                  }
                  className="rl-input w-full rounded-xl px-3 py-2 text-xs disabled:opacity-60"
                >
                  <option value="buttons">Buttons</option>
                  <option value="dropdown">Dropdowns (up to 5 groups)</option>
                  <option value="reaction">Emoji Reactions</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="rl-text-secondary mb-1 block text-xs font-bold">
                  Panel Title *
                </label>
                <input
                  required
                  maxLength={256}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Choose your region & ping roles"
                  className="rl-input w-full rounded-xl px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="rl-text-secondary mb-1 block text-xs font-bold">
                  Message Style
                </label>
                <div className="rl-inset grid grid-cols-2 gap-1 rounded-xl p-1">
                  {(["embed", "plain"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMessageType(t)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold capitalize ${
                        messageType === t
                          ? "bg-indigo-600 text-white"
                          : "rl-text-muted"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="rl-text-secondary mb-1 block text-xs font-bold">
                Instructions / Description *
              </label>
              <textarea
                required
                rows={2}
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rl-input w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>

            {/* Add Option Mini-Builder */}
            <div className="rl-inset space-y-3 rounded-2xl p-3.5">
              <div className="rl-text-primary text-xs font-extrabold">
                Add Role Option ({options.length}/25)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={optRoleId}
                  onChange={(e) => setOptRoleId(e.target.value)}
                  className="rl-input rounded-xl px-2.5 py-2 text-xs"
                >
                  <option value="">Select role...</option>
                  {assignableRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      @{r.name}
                    </option>
                  ))}
                </select>
                <input
                  value={optLabel}
                  onChange={(e) => setOptLabel(e.target.value)}
                  placeholder="Button / Option label"
                  className="rl-input rounded-xl px-2.5 py-2 text-xs"
                />
                <input
                  value={optEmoji}
                  onChange={(e) => setOptEmoji(e.target.value)}
                  placeholder={mode === "reaction" ? "Emoji * (e.g. 🎮)" : "Emoji (optional)"}
                  className="rl-input rounded-xl px-2.5 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input
                  value={optGroup}
                  onChange={(e) => setOptGroup(e.target.value)}
                  placeholder="Group (default)"
                  className="rl-input rounded-xl px-2.5 py-2 text-xs"
                />
                <select
                  value={optGroupMode}
                  onChange={(e) =>
                    setOptGroupMode(e.target.value as "exclusive" | "multi")
                  }
                  className="rl-input rounded-xl px-2.5 py-2 text-xs"
                >
                  <option value="multi">Multi-select</option>
                  <option value="exclusive">Exclusive (1)</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={25}
                  disabled={optGroupMode === "exclusive"}
                  value={optGroupMode === "exclusive" ? 1 : optMaxSelect}
                  onChange={(e) => setOptMaxSelect(Number(e.target.value))}
                  placeholder="Max"
                  className="rl-input rounded-xl px-2.5 py-2 font-mono text-xs disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={addOptionRow}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {options.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {options.map((opt) => {
                    const roleObj = roleMap.get(opt.role_id);
                    return (
                      <div
                        key={opt.role_id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span>{opt.emoji || "•"}</span>
                          <span className="truncate font-bold text-white">
                            {opt.label}
                          </span>
                          <span
                            className="truncate rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: `${roleObj?.hexColor || "#6366f1"}24`,
                              color: roleObj?.hexColor || "#a5b4fc",
                            }}
                          >
                            @{roleObj?.name || opt.role_id}
                          </span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                            {opt.group} · {opt.group_mode}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeOptionRow(opt.role_id)}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rl-inset rl-text-secondary rounded-xl px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {editingPanelId ? "Save & Refresh Discord" : "Publish to Discord"}
              </button>
            </div>
          </div>

          {/* Right: Live Discord Message Preview */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Live Discord Preview · #{channelMap.get(channelId)?.name || "roles"}
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#313338] p-4 text-slate-100 shadow-inner">
              <div className="mb-2 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-black text-white">
                  RL
                </span>
                <span className="text-xs font-bold text-white">
                  SSE RoleLogic
                </span>
                <span className="rounded bg-[#5865F2] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                  APP
                </span>
              </div>

              {messageType === "embed" ? (
                <div className="rounded-lg border-l-4 border-[#5865F2] bg-[#2B2D31] p-3.5 text-xs">
                  <div className="font-bold text-white">
                    {title || "Choose Your Roles"}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-[11px] text-slate-300">
                    {description || "Select the roles you want below."}
                  </p>
                  {groupedPreview.map(([gName, items]) => (
                    <div key={gName} className="mt-2.5 space-y-1 text-[11px]">
                      <div className="font-bold text-slate-200">
                        {gName} ·{" "}
                        {items[0]?.group_mode === "exclusive"
                          ? "Choose one"
                          : `Choose up to ${items[0]?.max_select || 25}`}
                      </div>
                      {items.map((opt) => (
                        <div key={opt.role_id} className="text-slate-300">
                          {opt.emoji ? `${opt.emoji} ` : ""}
                          <strong>{opt.label}</strong> —{" "}
                          <span className="rounded bg-[#5865F2]/25 px-1 text-[#c9cdfb]">
                            @{roleMap.get(opt.role_id)?.name || opt.role_id}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                  <div className="mt-3 text-[10px] text-slate-400">
                    {mode} role selection
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5 text-xs text-slate-200">
                  <div className="font-bold text-white">{title}</div>
                  <p className="whitespace-pre-wrap text-[11px] text-slate-300">
                    {description}
                  </p>
                  {groupedPreview.map(([gName, items]) => (
                    <div key={gName} className="pt-1.5 text-[11px]">
                      <div className="font-bold text-white">{gName}</div>
                      {items.map((opt) => (
                        <div key={opt.role_id}>
                          {opt.emoji ? `${opt.emoji} ` : ""}
                          {opt.label} — @{roleMap.get(opt.role_id)?.name || opt.role_id}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {/* Mock Interactive Components */}
              {options.length > 0 && (
                <div className="mt-3">
                  {mode === "buttons" ? (
                    <div className="flex flex-wrap gap-1.5">
                      {options.map((opt) => (
                        <span
                          key={opt.role_id}
                          className="inline-flex items-center gap-1 rounded-md bg-[#4E5058] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {opt.emoji && <span>{opt.emoji}</span>}
                          <span>{opt.label}</span>
                        </span>
                      ))}
                    </div>
                  ) : mode === "dropdown" ? (
                    <div className="space-y-1.5">
                      {groupedPreview.map(([gName]) => (
                        <div
                          key={gName}
                          className="flex items-center justify-between rounded-md border border-[#1E1F22] bg-[#1E1F22] px-3 py-2 text-[11px] text-slate-400"
                        >
                          <span>Select {gName} roles...</span>
                          <span>▾</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {options.map((opt) => (
                        <span
                          key={opt.role_id}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#5865F2]/50 bg-[#2B2D31] px-2 py-0.5 text-[11px]"
                        >
                          <span>{opt.emoji || "✨"}</span>
                          <span className="text-slate-300">1</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Existing Panels Grid */}
      {panels.length === 0 ? (
        <div className="rl-card rounded-3xl p-10 text-center">
          <Layers className="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <div className="rl-text-primary text-sm font-extrabold">
            No Reaction Role Panels Yet
          </div>
          <p className="rl-text-muted mx-auto mt-1 max-w-md text-xs">
            Create a panel with Buttons, Dropdowns, or Emoji Reactions and let
            SSE RoleLogic publish it directly to your chosen channel.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {panels.map((p) => (
            <div key={p.panelId} className="rl-card space-y-3 rounded-3xl p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rl-text-primary truncate text-sm font-extrabold">
                      {p.title}
                    </span>
                    <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                      {p.mode}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                      {p.messageType}
                    </span>
                    {p.pendingSync && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                        <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                        Syncing
                      </span>
                    )}
                  </div>
                  <div className="rl-text-muted mt-1 inline-flex items-center gap-1 text-[11px]">
                    <Hash className="h-3 w-3" />
                    {channelMap.get(p.channelId)?.name || p.channelId} ·{" "}
                    {p.options.length} role option(s)
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    title="Edit panel"
                    className="rl-inset rl-text-secondary rounded-lg p-1.5 hover:text-indigo-400"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.panelId}
                    onClick={() => void duplicatePanel(p)}
                    title="Duplicate panel"
                    className="rl-inset rl-text-secondary rounded-lg p-1.5 hover:text-emerald-400"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.panelId}
                    onClick={() => void deletePanel(p)}
                    title="Delete panel"
                    className="rl-inset rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p className="rl-text-secondary line-clamp-2 text-xs">
                {p.description}
              </p>

              {p.options.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {p.options.slice(0, 8).map((opt) => {
                    const r = roleMap.get(opt.role_id);
                    return (
                      <span
                        key={opt.role_id}
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{
                          borderColor: `${r?.hexColor || "#22c55e"}66`,
                          backgroundColor: `${r?.hexColor || "#22c55e"}1c`,
                        }}
                      >
                        {opt.emoji && <span>{opt.emoji}</span>}
                        <span>{opt.label}</span>
                      </span>
                    );
                  })}
                  {p.options.length > 8 && (
                    <span className="rl-text-muted text-[10px]">
                      +{p.options.length - 8} more
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
