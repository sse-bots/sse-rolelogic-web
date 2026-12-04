"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  Hash,
  ListChecks,
  Loader2,
  Lock,
  MousePointerClick,
  Plus,
  Save,
  Send,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useUnsavedGuard } from "@/components/useUnsavedGuard";
import { DiscordPreview } from "@/components/panels/DiscordPreview";
import { AttachPicker, type AttachTarget } from "@/components/panels/AttachPicker";
import { EmojiField } from "@/components/panels/EmojiField";
import { GroupSettings } from "@/components/panels/GroupSettings";
import {
  draftsFromPanel,
  flattenDrafts,
  newGroup,
  newOption,
  type DraftGroup,
  type DraftOption,
} from "@/components/panels/draft";
import {
  MAX_DROPDOWN_GROUPS,
  MAX_OPTIONS,
  MODE_META,
  PLAIN_DESCRIPTION_LIMIT,
  cleanLabel,
  estimatePanelTextLength,
  groupKey,
  resolveEmojiInput,
  textLimitFor,
  type MessageType,
  type PanelMode,
} from "@/lib/panel-rules";
import type {
  BotPermissionsCheck,
  DiscordChannelDTO,
  DiscordEmojiDTO,
  DiscordRoleDTO,
  ReactionRolePanelDTO,
} from "@/lib/types";

export interface PanelEditorContext {
  guild: { id: string; name: string; iconUrl: string | null };
  roles: DiscordRoleDTO[];
  channels: DiscordChannelDTO[];
  /** Server emoji for `:name:` and the picker. */
  emojis: DiscordEmojiDTO[];
  botCheck: BotPermissionsCheck;
}

interface Props {
  guildId: string;
  ctx: PanelEditorContext;
  /** Present when editing an existing panel. */
  panel?: ReactionRolePanelDTO;
}

const MODE_ICONS: Record<PanelMode, typeof Smile> = {
  reaction: Smile,
  buttons: MousePointerClick,
  dropdown: ListChecks,
};

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="rl-inset grid gap-1 rounded-xl p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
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

function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="mb-1 flex items-baseline justify-between gap-2">
      <label htmlFor={htmlFor} className="rl-text-secondary text-xs font-bold">
        {children}
      </label>
      {hint && <span className="rl-text-muted text-[10px]">{hint}</span>}
    </div>
  );
}

export function PanelEditor({ guildId, ctx, panel }: Props) {
  const router = useRouter();
  const isEdit = Boolean(panel);

  const initial = useMemo(() => {
    if (panel) {
      const d = draftsFromPanel(panel);
      return {
        mode: panel.mode,
        channelId: panel.channelId,
        title: panel.title,
        description: panel.description,
        messageType: panel.messageType,
        groups: d.groups,
        options: d.options,
        showRoleList: panel.showRoleList,
        placement: (panel.attached ? "existing" : "new") as "new" | "existing",
      };
    }
    const g = newGroup();
    return {
      mode: "buttons" as PanelMode,
      channelId: ctx.channels[0]?.id || "",
      title: "Choose Your Roles",
      description: "Pick the roles you want from the options below.",
      messageType: "embed" as MessageType,
      groups: [g],
      options: [newOption(g.id)],
      showRoleList: true,
      placement: "new" as "new" | "existing",
    };
    // Only compute once per mount; edits live in state below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [mode, setMode] = useState<PanelMode>(initial.mode);
  const [channelId, setChannelId] = useState(initial.channelId);
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [messageType, setMessageType] = useState<MessageType>(initial.messageType);
  const [groups, setGroups] = useState<DraftGroup[]>(initial.groups);
  const [options, setOptions] = useState<DraftOption[]>(initial.options);
  const [showRoleList, setShowRoleList] = useState(initial.showRoleList);
  const [placement, setPlacement] = useState<"new" | "existing">(initial.placement);
  const [attachTarget, setAttachTarget] = useState<AttachTarget | null>(null);
  // New panel: send now by default. A saved draft stays a draft unless asked to send.
  const isDraft = Boolean(panel?.draft);
  const [sendNow, setSendNow] = useState(isEdit ? false : true);
  const attached = placement === "existing";
  const emojis = ctx.emojis;

  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const skipGuard = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const snapshot = (): string =>
    JSON.stringify({
      mode, channelId, title, description, messageType, groups, options,
      showRoleList, placement, sendNow,
      // When editing, the message is fixed and loaded asynchronously: it is not a user edit.
      attach: isEdit ? null : attachTarget?.messageId ?? null,
    });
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

  // Close the mobile preview sheet on Escape and lock body scroll while open.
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

  // ----- derived data ------------------------------------------------------
  const roleMap = useMemo(() => new Map(ctx.roles.map((r) => [r.id, r])), [ctx.roles]);
  const usableRoles = useMemo(
    () => ctx.roles.filter((r) => !r.isDefault && r.assignableByBot),
    [ctx.roles]
  );
  const blockedRoles = useMemo(
    () => ctx.roles.filter((r) => !r.isDefault && !r.assignableByBot),
    [ctx.roles]
  );
  const usedRoleIds = useMemo(
    () => new Set(options.map((o) => o.roleId).filter(Boolean)),
    [options]
  );
  const channelName = ctx.channels.find((c) => c.id === channelId)?.name || "";
  const maxOptions = MAX_OPTIONS[mode];
  const multiGroup = groups.length > 1;
  // Min/max apply to every panel type. Emoji panels keep ONE group (just the limits) unless an
  // older panel already has several.
  const allowGroups = mode !== "reaction" || groups.length > 1;
  const roleCounts: Record<string, number> = {};
  for (const o of options) roleCounts[o.groupId] = (roleCounts[o.groupId] || 0) + 1;

  // Resolve `:name:` (and the pasted full form) to the final emoji once, for validation and saving.
  const resolveEmoji = (raw: string): string => {
    const r = resolveEmojiInput(raw, emojis);
    return r.ok ? r.value : raw.trim();
  };

  // ----- validation (mirrors the server + the bot) --------------------------
  const validation = useMemo(() => {
    const field: Record<string, string> = {};
    const optionErrors: Record<string, { role?: string; emoji?: string }> = {};

    if (attached) {
      if (!isEdit) {
        if (!attachTarget) field.attach = "Paste the link of the message to add the roles to.";
        else if (mode !== "reaction" && !attachTarget.info.sentByThisBot)
          field.attach =
            "Buttons and dropdowns can only be added to messages the bot sent. Use emoji reactions, or pick a message the bot sent.";
        else if (attachTarget.alreadyPanelId && attachTarget.alreadyPanelId !== panel?.panelId)
          field.attach = "That message already has a role panel.";
      }
    } else {
      if (!title.trim()) field.title = "Give the panel a title.";
      if (!description.trim()) field.description = "Add a short instruction for members.";
      else if (messageType === "plain" && description.length > PLAIN_DESCRIPTION_LIMIT)
        field.description = `Plain messages show only ${PLAIN_DESCRIPTION_LIMIT} characters. Shorten it or switch to Embed.`;
      if (!isEdit && !channelId) field.channel = "Choose the channel to post in.";
    }

    if (options.length === 0) field.roles = "Add at least one role.";
    else if (options.length > maxOptions)
      field.roles =
        mode === "reaction"
          ? "Discord allows at most 20 reactions on one message."
          : `A panel can hold at most ${maxOptions} roles.`;

    const seenRole = new Set<string>();
    const seenEmoji = new Set<string>();
    for (const o of options) {
      const e: { role?: string; emoji?: string } = {};
      if (!o.roleId) e.role = "Choose a role.";
      else {
        const r = roleMap.get(o.roleId);
        if (!r) e.role = "This role no longer exists. Remove it.";
        else if (!r.assignableByBot)
          e.role = `@${r.name} is above the bot's highest role or managed — pick another.`;
        else if (seenRole.has(o.roleId)) e.role = "This role is already in the panel.";
        seenRole.add(o.roleId);
      }

      if (mode === "reaction" || o.emoji.trim()) {
        const c = resolveEmojiInput(o.emoji, emojis);
        if (!c.ok) e.emoji = c.error;
        else if (mode === "reaction") {
          if (seenEmoji.has(c.value)) e.emoji = "Each role needs a different emoji.";
          seenEmoji.add(c.value);
        }
      }
      if (e.role || e.emoji) optionErrors[o.key] = e;
    }

    // Reaction panels added to an existing message share its 20-reaction limit.
    if (attached && attachTarget && mode === "reaction" && !field.roles) {
      const ours = new Set(options.filter((o) => o.emoji.trim()).map((o) => resolveEmoji(o.emoji)));
      const others = attachTarget.info.reactions.filter((r) => !ours.has(r));
      if (others.length + ours.size > MAX_OPTIONS.reaction)
        field.roles = `That message already has ${others.length} other reactions; Discord allows 20 per message in total.`;
    }

    const groupErrors: Record<string, string> = {};
    const names = new Map<string, string>();
    for (const g of groups) {
      const k = groupKey(g.name);
      if (names.has(k)) groupErrors[g.id] = `Another group is already called “${k}”.`;
      names.set(k, g.id);
      const count = options.filter((o) => o.groupId === g.id).length;
      if (g.mode === "multi") {
        if (g.min > g.max) groupErrors[g.id] = "The minimum can't be higher than the maximum.";
        else if (count > 0 && g.min > count)
          groupErrors[g.id] = `The minimum is ${g.min}, but this group only has ${count} role${count === 1 ? "" : "s"}.`;
      }
    }
    if (mode === "dropdown") {
      const used = new Set(options.map((o) => o.groupId));
      if (used.size > 5) field.groups = "Dropdown panels support at most 5 groups.";
    }

    const flat = flattenDrafts(mode, groups, options).map((o) => ({
      ...o,
      emoji: o.emoji ? resolveEmoji(o.emoji) : "",
      label: o.label || roleMap.get(o.role_id)?.name || "Role",
    }));
    const textLength = estimatePanelTextLength({
      messageType, title, description, options: flat, showRoleList,
    });
    const textLimit = textLimitFor(messageType);
    if (!attached && textLength > textLimit && !field.description)
      field.description = `The panel text is too long for Discord (${textLength}/${textLimit}). Shorten the description or labels, or remove the automatic role list.`;

    const first =
      Object.values(field)[0] ||
      Object.values(groupErrors)[0] ||
      Object.values(optionErrors).flatMap((x) => [x.role, x.emoji]).find(Boolean) ||
      null;

    return { field, optionErrors, groupErrors, textLength, textLimit, blocking: first };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    title, description, messageType, channelId, options, groups, mode, maxOptions, roleMap,
    isEdit, showRoleList, attached, attachTarget, emojis, panel?.panelId,
  ]);

  // ----- permission hints (server-wide; channel overrides may differ) -------
  const missingPerms = useMemo(() => {
    const b = ctx.botCheck;
    const out: string[] = [];
    if (!b.hasManageRoles) out.push("Manage Roles");
    if (!b.hasViewChannel) out.push("View Channels");
    if (!attached && !b.hasSendMessages) out.push("Send Messages");
    if (!b.hasReadHistory) out.push("Read Message History");
    if (!attached && messageType === "embed" && !b.hasEmbedLinks) out.push("Embed Links");
    if (mode === "reaction" && !b.hasAddReactions) out.push("Add Reactions");
    return out;
  }, [ctx.botCheck, messageType, mode, attached]);

  // ----- option / group mutations ------------------------------------------
  function updateOption(key: string, patch: Partial<DraftOption>) {
    setOptions((prev) => prev.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  }

  function addOption() {
    if (options.length >= maxOptions) return;
    const last = options[options.length - 1];
    const gid = last?.groupId && groups.some((g) => g.id === last.groupId) ? last.groupId : groups[0].id;
    setOptions((prev) => [...prev, newOption(gid)]);
  }

  function removeOption(key: string) {
    setOptions((prev) => prev.filter((o) => o.key !== key));
  }

  function updateGroup(id: string, patch: Partial<DraftGroup>) {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g;
        const next = { ...g, ...patch };
        if (next.mode === "exclusive") {
          next.max = 1;
          next.min = Math.min(next.min, 1);
        } else if (patch.mode === "multi" && g.mode === "exclusive") {
          next.max = 25;
        }
        return next;
      })
    );
  }

  function addGroup() {
    if (mode === "dropdown" && groups.length >= MAX_DROPDOWN_GROUPS) return;
    let n = groups.length + 1;
    const taken = new Set(groups.map((g) => groupKey(g.name)));
    while (taken.has(`group ${n}`)) n += 1;
    setGroups((prev) => [...prev, newGroup(`group ${n}`)]);
  }

  function removeGroup(id: string) {
    if (groups.length <= 1) return;
    const remaining = groups.filter((g) => g.id !== id);
    setGroups(remaining);
    // Roles from the removed group move to the first remaining group.
    setOptions((prev) =>
      prev.map((o) => (o.groupId === id ? { ...o, groupId: remaining[0].id } : o))
    );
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

    // `:name:` is stored as the real emoji so the bot never has to guess.
    const flat = flattenDrafts(mode, groups, options).map((o) => ({
      ...o,
      emoji: o.emoji ? resolveEmoji(o.emoji) : "",
      // Don't store a duplicated emoji ("🎮 Gamer" + 🎮); the bot cleans labels the same way.
      label: o.label
        ? cleanLabel(o.label, o.emoji ? resolveEmoji(o.emoji) : "", roleMap.get(o.role_id)?.name)
        : "",
    }));
    setSaving(true);
    try {
      let body: Record<string, unknown>;
      if (isEdit) {
        body = attached
          ? { action: "update", panelId: panel!.panelId, options: flat, sendNow: isDraft ? sendNow : undefined }
          : {
              action: "update",
              panelId: panel!.panelId,
              title: title.trim(),
              description: description.trim(),
              messageType,
              showRoleList,
              options: flat,
              sendNow: isDraft ? sendNow : undefined,
            };
      } else if (attached) {
        body = {
          mode,
          options: flat,
          sendNow,
          attach: { channelId: attachTarget!.channelId, messageId: attachTarget!.messageId },
        };
      } else {
        body = {
          channelId,
          title: title.trim(),
          description: description.trim(),
          mode,
          messageType,
          showRoleList,
          sendNow,
          options: flat,
        };
      }
      const res = await fetch(`/api/guilds/${guildId}/panels`, {
        method: isEdit ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        skipGuard.current = true;
        router.push(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (!res.ok) {
        setServerError(j.error || "Could not save the panel. Please try again.");
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      skipGuard.current = true;
      const name = attached ? "the panel" : `“${title.trim()}”`;
      const where = attached ? `#${attachTarget?.channelName || panel?.channelId}` : `#${channelName || "your channel"}`;
      let flash: string;
      if (isEdit && isDraft && !sendNow) flash = `Saved ${name} as a draft.`;
      else if (isEdit && isDraft && sendNow) flash = `Saved and sending ${name} to ${where}.`;
      else if (isEdit) flash = `Saved ${name} — the bot is updating Discord.`;
      else if (!sendNow) flash = `Saved ${name} as a draft — press Send when you're ready.`;
      else if (attached) flash = `Adding the roles to the existing message in ${where}.`;
      else flash = `Created ${name} — the bot is posting it to ${where}.`;
      try {
        sessionStorage.setItem("rl_flash", flash);
      } catch {
        /* storage can be unavailable in private mode; the redirect still works */
      }
      router.push(`/dashboard/${guildId}?tab=panels`);
    } catch {
      setServerError("Network error — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  function leave() {
    skipGuard.current = true;
    router.push(`/dashboard/${guildId}?tab=panels`);
  }

  const showErr = (msg?: string) => (attempted ? msg : undefined);
  const shownError = serverError;
  const countLimit = messageType === "plain" ? PLAIN_DESCRIPTION_LIMIT : 3000;

  // ----- render --------------------------------------------------------------
  const preview = (
    <DiscordPreview
      mode={mode}
      messageType={messageType}
      title={title}
      description={description}
      groups={groups}
      options={options}
      roleMap={roleMap}
      channelName={attached ? attachTarget?.channelName || "" : channelName}
      showRoleList={showRoleList}
      emojis={emojis}
      attached={
        attached && attachTarget
          ? { authorName: attachTarget.info.authorName, contentPreview: attachTarget.info.contentPreview }
          : null
      }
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
            {isEdit ? "Edit reaction role panel" : "Create a reaction role panel"}
          </h1>
          <p className="rl-text-muted mt-1 text-xs">
            {isEdit
              ? isDraft
                ? "This draft hasn't been sent yet. Save it, or send it to Discord now."
                : "Changes are saved, then the bot updates the message in Discord within a few seconds."
              : "Pick a type, write the message, add your roles — the bot posts it for you."}
          </p>
        </div>
      </div>

      {panel?.draft && (
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs text-indigo-400">
          Draft — nothing has been posted to Discord yet.
        </div>
      )}

      {panel?.pendingSync && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-400">
          This panel hasn&apos;t been posted to Discord yet. Saving will ask the bot to post it.
        </div>
      )}

      {missingPerms.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The bot looks like it&apos;s missing <strong>{missingPerms.join(", ")}</strong> server-wide.
            Channel permissions can override this, but if publishing fails, fix it in Server Settings → Roles.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7 xl:col-span-8">
          {/* 1 · Type */}
          <section className="rl-card space-y-3 rounded-3xl p-4 sm:p-5">
            <h2 className="rl-text-primary text-sm font-extrabold">1 · Panel type</h2>

            {isEdit ? (
              <div className="rl-inset flex items-start gap-3 rounded-2xl p-3.5">
                {(() => {
                  const Icon = MODE_ICONS[mode];
                  return (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                      <Icon className="h-4 w-4" />
                    </span>
                  );
                })()}
                <div className="min-w-0">
                  <div className="rl-text-primary flex items-center gap-1.5 text-xs font-extrabold">
                    {MODE_META[mode].label}
                    <Lock className="rl-text-muted h-3 w-3" />
                  </div>
                  <p className="rl-text-muted mt-0.5 text-[11px] leading-relaxed">
                    The type can&apos;t change after the panel is created. To use a different type,
                    create a new panel.
                  </p>
                </div>
              </div>
            ) : (
              <div role="radiogroup" aria-label="Panel type" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(Object.keys(MODE_META) as PanelMode[]).map((m) => {
                  const Icon = MODE_ICONS[m];
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setMode(m)}
                      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition sm:flex-col ${
                        active
                          ? "border-indigo-400 bg-indigo-500/15"
                          : "rl-inset hover:border-indigo-500/50"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          active ? "bg-indigo-600 text-white" : "bg-indigo-500/15 text-indigo-400"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="rl-text-primary block text-xs font-extrabold">
                          {MODE_META[m].label}
                        </span>
                        <span className="rl-text-muted mt-0.5 block text-[11px] leading-snug">
                          {MODE_META[m].blurb}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Where do the roles go: a new message, or one that already exists */}
            <div className="space-y-2 border-t pt-3 rl-divider">
              <div className="rl-text-secondary text-xs font-bold">Where should the roles go?</div>
              {isEdit ? (
                <p className="rl-text-muted text-[11px]">
                  {attached
                    ? "These roles are added to an existing message. That can't be changed here."
                    : "A message posted by the bot."}
                </p>
              ) : (
                <div role="radiogroup" aria-label="Where should the roles go" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {([
                    ["new", "Post a new message", "The bot posts a fresh message with your text."],
                    ["existing", "Add to an existing message", "Paste a message link — its text stays untouched."],
                  ] as const).map(([value, label, blurb]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={placement === value}
                      onClick={() => setPlacement(value)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        placement === value ? "border-indigo-400 bg-indigo-500/15" : "rl-inset hover:border-indigo-500/50"
                      }`}
                    >
                      <span className="rl-text-primary block text-xs font-extrabold">{label}</span>
                      <span className="rl-text-muted mt-0.5 block text-[11px] leading-snug">{blurb}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 2 · Message */}
          <section className="rl-card space-y-4 rounded-3xl p-4 sm:p-5">
            <h2 className="rl-text-primary text-sm font-extrabold">
              2 · {attached ? "Existing message" : "Message"}
            </h2>

            {attached ? (
              <>
                <AttachPicker
                  guildId={guildId}
                  mode={mode}
                  channels={ctx.channels}
                  value={attachTarget}
                  onChange={setAttachTarget}
                  locked={isEdit ? { channelId: panel!.channelId, messageId: panel!.messageId } : undefined}
                  ownPanelId={panel?.panelId}
                />
                {showErr(validation.field.attach) && (
                  <p className="text-[11px] text-rose-400">{validation.field.attach}</p>
                )}
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="rl-channel">Post in channel *</FieldLabel>
                    {isEdit ? (
                      <div className="rl-inset rl-text-secondary flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs">
                        <Hash className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{channelName || panel?.channelId}</span>
                        <Lock className="rl-text-muted ml-auto h-3 w-3 shrink-0" />
                      </div>
                    ) : (
                      <select
                        id="rl-channel"
                        value={channelId}
                        onChange={(e) => setChannelId(e.target.value)}
                        className="rl-input w-full rounded-xl px-3 py-2.5 text-xs"
                      >
                        <option value="">Pick a channel…</option>
                        {ctx.channels.map((c) => (
                          <option key={c.id} value={c.id}>
                            #{c.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {showErr(validation.field.channel) && (
                      <p className="mt-1 text-[11px] text-rose-400">{validation.field.channel}</p>
                    )}
                  </div>

                  <div>
                    <FieldLabel>Message style</FieldLabel>
                    <Segmented<MessageType>
                      label="Message style"
                      value={messageType}
                      onChange={setMessageType}
                      options={[
                        { value: "embed", label: "Embed (recommended)" },
                        { value: "plain", label: "Plain message" },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="rl-title" hint={`${title.length}/256`}>
                    Title *
                  </FieldLabel>
                  <input
                    id="rl-title"
                    value={title}
                    maxLength={256}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Choose your region & ping roles"
                    className="rl-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  />
                  {showErr(validation.field.title) && (
                    <p className="mt-1 text-[11px] text-rose-400">{validation.field.title}</p>
                  )}
                </div>

                <div>
                  <FieldLabel htmlFor="rl-desc" hint={`${description.length}/${countLimit}`}>
                    Instructions *
                  </FieldLabel>
                  <textarea
                    id="rl-desc"
                    rows={3}
                    value={description}
                    maxLength={3000}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell members what to do, e.g. “Pick the roles you want.”"
                    className="rl-input w-full resize-y rounded-xl px-3.5 py-2.5 text-xs"
                  />
                  {(showErr(validation.field.description) ||
                    (validation.field.description && messageType === "plain")) && (
                    <p className="mt-1 text-[11px] text-rose-400">{validation.field.description}</p>
                  )}
                </div>

                {/* Predefined role list: keep it or remove it */}
                <div className="rl-inset space-y-2.5 rounded-2xl p-3.5">
                  <div>
                    <div className="rl-text-primary text-xs font-extrabold">Automatic role list</div>
                    <p className="rl-text-muted mt-0.5 text-[11px]">
                      Under your text, the bot can list every role for you. Keep it, or remove it and use only
                      your own text.
                    </p>
                  </div>
                  <Segmented<"auto" | "none">
                    label="Automatic role list"
                    value={showRoleList ? "auto" : "none"}
                    onChange={(v) => setShowRoleList(v === "auto")}
                    options={[
                      { value: "auto", label: "Keep the list" },
                      { value: "none", label: "Remove it" },
                    ]}
                  />
                  {showRoleList && (
                    <div className="rounded-xl bg-[#2B2D31] p-3 text-[11px] text-slate-300">
                      <div className="font-bold text-slate-100">Default</div>
                      <div>🎮 <strong>Gamer</strong> — @Gamer</div>
                      <div>🎨 <strong>Artist</strong> — @Artist</div>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          {/* 3 · Roles (z-10 keeps the emoji popover above the sticky action bar's siblings) */}
          <section className="rl-card relative z-10 space-y-4 rounded-3xl p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="rl-text-primary text-sm font-extrabold">
                  3 · {mode === "reaction" ? "Emoji & roles" : mode === "buttons" ? "Buttons" : "Dropdown options"}
                </h2>
                <p className="rl-text-muted mt-0.5 text-[11px]">
                  {mode === "reaction" &&
                    "For each role, choose an emoji. Members react with it to get the role."}
                  {mode === "buttons" &&
                    "Each role becomes one button. Set the button text and an optional emoji."}
                  {mode === "dropdown" &&
                    "Each role becomes a menu entry. Add an optional emoji and a short description."}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                  options.length > maxOptions
                    ? "bg-rose-500/15 text-rose-400"
                    : "rl-inset rl-text-muted"
                }`}
              >
                {options.length}/{maxOptions}
              </span>
            </div>

            {/* Selection rules: minimum / maximum (and groups for buttons + dropdowns) */}
            <GroupSettings
              groups={groups}
              mode={mode}
              roleCounts={roleCounts}
              groupErrors={validation.groupErrors}
              onUpdate={updateGroup}
              onAdd={addGroup}
              onRemove={removeGroup}
              allowGroups={allowGroups}
            />
            {validation.field.groups && (
              <p className="text-[11px] text-rose-400">{validation.field.groups}</p>
            )}

            {/* Option cards */}
            <div className="space-y-3">
              {options.map((o, i) => {
                const err = attempted ? validation.optionErrors[o.key] : undefined;
                const selected = o.roleId ? roleMap.get(o.roleId) : undefined;
                return (
                  <div key={o.key} className="rl-inset space-y-3 rounded-2xl p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
                        {mode === "buttons" ? "Button" : mode === "dropdown" ? "Option" : "Reaction"} {i + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeOption(o.key)}
                        aria-label={`Remove ${mode === "buttons" ? "button" : "option"} ${i + 1}`}
                        className="rl-card rl-tap flex items-center justify-center rounded-lg px-2.5 text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Role select — shared by every type */}
                    {(() => {
                      const roleField = (
                        <div className="min-w-0">
                          <FieldLabel htmlFor={`role-${o.key}`}>Role *</FieldLabel>
                          <div className="relative">
                            <span
                              className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                              style={{ backgroundColor: selected?.hexColor || "transparent" }}
                            />
                            <select
                              id={`role-${o.key}`}
                              value={o.roleId}
                              onChange={(e) =>
                                updateOption(o.key, {
                                  roleId: e.target.value,
                                  // emoji panels have no label field, so never keep a stale one
                                  ...(mode === "reaction" ? { label: "" } : {}),
                                })
                              }
                              className={`rl-input w-full rounded-xl py-2.5 pl-8 pr-3 text-xs ${
                                err?.role ? "!border-rose-500/70" : ""
                              }`}
                            >
                              <option value="">Select a role…</option>
                              {usableRoles.map((r) => (
                                <option
                                  key={r.id}
                                  value={r.id}
                                  disabled={usedRoleIds.has(r.id) && r.id !== o.roleId}
                                >
                                  @{r.name}
                                  {usedRoleIds.has(r.id) && r.id !== o.roleId ? " (already added)" : ""}
                                </option>
                              ))}
                              {blockedRoles.length > 0 && (
                                <optgroup label="Unavailable (above the bot / managed)">
                                  {blockedRoles.map((r) => (
                                    <option key={r.id} value={r.id} disabled>
                                      @{r.name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {o.roleId && !roleMap.has(o.roleId) && (
                                <option value={o.roleId} disabled>
                                  Deleted role
                                </option>
                              )}
                            </select>
                          </div>
                          {err?.role && <p className="mt-1 text-[11px] text-rose-400">{err.role}</p>}
                        </div>
                      );

                      if (mode === "reaction") {
                        return (
                          <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-[10rem_minmax(0,1fr)]">
                            <div>
                              <FieldLabel htmlFor={`emoji-${o.key}`}>Emoji *</FieldLabel>
                              <EmojiField
                                id={`emoji-${o.key}`}
                                value={o.emoji}
                                onChange={(v) => updateOption(o.key, { emoji: v })}
                                required
                                forceValidate={attempted}
                                emojis={emojis}
                              />
                            </div>
                            {roleField}
                          </div>
                        );
                      }

                      return (
                        <>
                          {roleField}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                            <div className="min-w-0">
                              <FieldLabel
                                htmlFor={`label-${o.key}`}
                                hint={`${o.label.length}/${mode === "buttons" ? 80 : 100}`}
                              >
                                {mode === "buttons" ? "Button text" : "Option text"}
                              </FieldLabel>
                              <input
                                id={`label-${o.key}`}
                                value={o.label}
                                maxLength={mode === "buttons" ? 80 : 100}
                                onChange={(e) => updateOption(o.key, { label: e.target.value })}
                                placeholder={
                                  selected
                                    ? cleanLabel(selected.name, o.emoji.trim() ? resolveEmoji(o.emoji) : "", selected.name)
                                    : "Defaults to the role name"
                                }
                                className="rl-input w-full rounded-xl px-3 py-2.5 text-xs"
                              />
                            </div>
                            <div>
                              <FieldLabel htmlFor={`emoji-${o.key}`}>Emoji (optional)</FieldLabel>
                              <EmojiField
                                id={`emoji-${o.key}`}
                                value={o.emoji}
                                onChange={(v) => updateOption(o.key, { emoji: v })}
                                forceValidate={attempted}
                                emojis={emojis}
                              />
                            </div>
                          </div>

                          {mode === "dropdown" && (
                            <div>
                              <FieldLabel htmlFor={`desc-${o.key}`} hint={`${o.description.length}/100`}>
                                Description (optional)
                              </FieldLabel>
                              <input
                                id={`desc-${o.key}`}
                                value={o.description}
                                maxLength={100}
                                onChange={(e) => updateOption(o.key, { description: e.target.value })}
                                placeholder={selected?.name || "Shown under the option text"}
                                className="rl-input w-full rounded-xl px-3 py-2.5 text-xs"
                              />
                            </div>
                          )}

                          {multiGroup && (
                            <div>
                              <FieldLabel htmlFor={`group-${o.key}`}>Group</FieldLabel>
                              <select
                                id={`group-${o.key}`}
                                value={o.groupId}
                                onChange={(e) => updateOption(o.key, { groupId: e.target.value })}
                                className="rl-input w-full rounded-xl px-3 py-2.5 text-xs"
                              >
                                {groups.map((g) => (
                                  <option key={g.id} value={g.id}>
                                    {g.name || "default"} ·{" "}
                                    {g.mode === "exclusive" ? "one role" : `up to ${g.max}`}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                );
              })}

              {showErr(validation.field.roles) && (
                <p className="text-[11px] text-rose-400">{validation.field.roles}</p>
              )}

              <button
                type="button"
                onClick={addOption}
                disabled={options.length >= maxOptions}
                className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-indigo-500/50 px-4 py-3 text-xs font-extrabold text-indigo-400 transition hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                {mode === "reaction" ? "Add emoji & role" : mode === "buttons" ? "Add button" : "Add option"}
              </button>
            </div>
          </section>

          {/* 4 · Publish: send now, or keep it as a draft */}
          {(!isEdit || isDraft) && (
            <section className="rl-card space-y-3 rounded-3xl p-4 sm:p-5">
              <h2 className="rl-text-primary text-sm font-extrabold">4 · {isEdit ? "Send" : "Publish"}</h2>
              <Segmented<"now" | "draft">
                label="Send now or save as draft"
                value={sendNow ? "now" : "draft"}
                onChange={(v) => setSendNow(v === "now")}
                options={[
                  { value: "now", label: attached ? "Add it now" : "Send to Discord now" },
                  { value: "draft", label: "Save as a draft" },
                ]}
              />
              <p className="rl-text-muted text-[11px]">
                {sendNow
                  ? attached
                    ? "The roles are added to the message as soon as you save."
                    : "The bot posts the message as soon as you save."
                  : "Nothing is sent. The draft appears in your list, and you can send it later with one click."}
              </p>
            </section>
          )}
        </div>

        {/* Desktop live preview */}
        <aside className="hidden min-w-0 lg:col-span-5 lg:block xl:col-span-4">
          <div className="sticky top-20 space-y-2.5">
            <div className="rl-text-muted text-[10px] font-extrabold uppercase tracking-wider">
              Live Discord preview
            </div>
            {preview}
            <div
              className={`text-right text-[10px] ${
                validation.textLength > validation.textLimit ? "text-rose-400" : "rl-text-muted"
              }`}
            >
              Message size {validation.textLength}/{validation.textLimit}
            </div>
          </div>
        </aside>
      </div>

      {/* Errors */}
      <div ref={errorRef}>
        {shownError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">{shownError}</span>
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
              Preview
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-5 py-2.5 text-xs font-extrabold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isEdit ? (
                <Save className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {isEdit
                ? isDraft
                  ? sendNow ? "Save & send" : "Save draft"
                  : "Save changes"
                : !sendNow
                  ? "Save draft"
                  : attached ? "Add to message" : "Publish to Discord"}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile preview sheet */}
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
            aria-label="Live Discord preview"
            className="max-h-[85dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl p-4"
            style={{
              background: "var(--rl-bg-elevated)",
              paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="rl-text-primary text-sm font-extrabold">Live Discord preview</div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="rl-inset rl-text-secondary rl-tap flex items-center justify-center rounded-xl px-2.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {preview}
            <div
              className={`text-right text-[10px] ${
                validation.textLength > validation.textLimit ? "text-rose-400" : "rl-text-muted"
              }`}
            >
              Message size {validation.textLength}/{validation.textLimit}
            </div>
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
        message="You have unsaved changes to this panel. If you leave now they will be lost."
        confirmLabel="Discard & leave"
        cancelLabel="Keep editing"
        danger
        onCancel={() => setLeaveConfirm(false)}
        onConfirm={() => {
          setLeaveConfirm(false);
          leave();
        }}
      />

      {!isEdit && (
        <p className="rl-text-muted pb-2 text-center text-[10px]">
          Need a server emoji? Type <code>\:emoji_name:</code> in Discord and copy what it shows.
          <Link href={`/dashboard/${guildId}?tab=panels`} className="ml-1 text-indigo-400 hover:underline">
            Back to panels
          </Link>
        </p>
      )}
    </form>
  );
}
