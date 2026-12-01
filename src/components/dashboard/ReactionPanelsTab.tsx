"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Copy,
  Edit3,
  ExternalLink,
  Hash,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MODE_META } from "@/lib/panel-rules";
import type {
  DiscordChannelDTO,
  DiscordRoleDTO,
  ReactionRolePanelDTO,
  SyncJobDTO,
} from "@/lib/types";

interface Props {
  guildId: string;
  roles: DiscordRoleDTO[];
  channels: DiscordChannelDTO[];
  panels: ReactionRolePanelDTO[];
  syncJobs: SyncJobDTO[];
  onChanged: (toastMsg: string) => Promise<void>;
  onError: (msg: string) => void;
}

/** A job that was never picked up / finished within this window counts as stalled. */
const STALL_MS = 90_000;

type PanelStatus =
  | { kind: "live" }
  | { kind: "syncing" }
  | { kind: "failed"; message: string }
  | { kind: "waiting" };

function statusFor(p: ReactionRolePanelDTO, jobs: SyncJobDTO[]): PanelStatus {
  const mine = jobs
    .filter((j) => j.panelId === p.panelId && j.action !== "panel_delete")
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const latest = mine[0];
  const age = latest ? Date.now() - +new Date(latest.createdAt) : Infinity;

  if (latest?.status === "error") {
    return { kind: "failed", message: latest.error || "The bot couldn't update this panel." };
  }
  if (latest && (latest.status === "pending" || latest.status === "processing")) {
    return age < STALL_MS ? { kind: "syncing" } : { kind: "waiting" };
  }
  if (p.pendingSync) return { kind: "waiting" };
  return { kind: "live" };
}

export function ReactionPanelsTab({
  guildId,
  roles,
  channels,
  panels,
  syncJobs,
  onChanged,
  onError,
}: Props) {
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);
  const channelMap = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ReactionRolePanelDTO | null>(null);

  async function call(
    p: ReactionRolePanelDTO,
    run: () => Promise<Response>,
    okMsg: string,
    failMsg: string
  ) {
    setBusyId(p.panelId);
    try {
      const res = await run();
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        onError(j.error || failMsg);
        return;
      }
      await onChanged(okMsg);
    } catch {
      onError("Network error — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  const json = { "Content-Type": "application/json" };

  const duplicatePanel = (p: ReactionRolePanelDTO) =>
    call(
      p,
      () =>
        fetch(`/api/guilds/${guildId}/panels`, {
          method: "PATCH",
          credentials: "include",
          headers: json,
          body: JSON.stringify({ action: "duplicate", panelId: p.panelId, targetChannelId: p.channelId }),
        }),
      `Duplicated “${p.title}” — the bot is posting the copy.`,
      "Could not duplicate the panel."
    );

  const retryPanel = (p: ReactionRolePanelDTO) =>
    call(
      p,
      () =>
        fetch(`/api/guilds/${guildId}/sync`, {
          method: "POST",
          credentials: "include",
          headers: json,
          body: JSON.stringify({ action: "panel_refresh", panelId: p.panelId }),
        }),
      `Retrying “${p.title}”…`,
      "Could not queue a retry."
    );

  async function confirmDelete() {
    const p = toDelete;
    if (!p) return;
    await call(
      p,
      () =>
        fetch(`/api/guilds/${guildId}/panels?panelId=${encodeURIComponent(p.panelId)}`, {
          method: "DELETE",
          credentials: "include",
        }),
      `Deleted “${p.title}” — the Discord message is being removed.`,
      "Could not delete the panel."
    );
    setToDelete(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 className="rl-text-primary flex items-center gap-2 text-lg font-black">
            <Layers className="h-5 w-5 shrink-0 text-emerald-400" />
            Reaction Role Panels ({panels.length})
          </h2>
          <p className="rl-text-muted text-xs">
            Emoji, button, and dropdown panels the bot keeps alive in your channels.
          </p>
        </div>

        <Link
          href={`/dashboard/${guildId}/panels/new`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-4 py-2.5 text-xs font-extrabold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Create panel
        </Link>
      </div>

      {panels.length === 0 ? (
        <div className="rl-card rounded-3xl p-8 text-center sm:p-10">
          <Layers className="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <div className="rl-text-primary text-sm font-extrabold">No panels yet</div>
          <p className="rl-text-muted mx-auto mt-1 max-w-md text-xs">
            Create your first panel — choose emoji reactions, buttons, or dropdowns and the bot will
            post it for you.
          </p>
          <Link
            href={`/dashboard/${guildId}/panels/new`}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Create panel
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {panels.map((p) => {
            const status = statusFor(p, syncJobs);
            const busy = busyId === p.panelId;
            const channelName = channelMap.get(p.channelId)?.name;
            const discordUrl =
              !p.pendingSync && /^\d+$/.test(p.messageId)
                ? `https://discord.com/channels/${guildId}/${p.channelId}/${p.messageId}`
                : null;
            return (
              <div key={p.panelId} className="rl-card min-w-0 space-y-3 rounded-3xl p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="rl-text-primary break-words text-sm font-extrabold">{p.title}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-400">
                        {MODE_META[p.mode].short}
                      </span>
                      <span className="rl-inset rl-text-muted rounded-full px-2 py-0.5 text-[10px] font-bold capitalize">
                        {p.messageType}
                      </span>
                      {status.kind === "syncing" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                          <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                          Syncing
                        </span>
                      )}
                      {status.kind === "waiting" && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                          Waiting for bot
                        </span>
                      )}
                      {status.kind === "failed" && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                          Sync failed
                        </span>
                      )}
                    </div>
                    <div className="rl-text-muted mt-1.5 flex items-center gap-1 text-[11px]">
                      <Hash className="h-3 w-3 shrink-0" />
                      <span className="truncate">{channelName || p.channelId}</span>
                      <span>· {p.options.length} role{p.options.length === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                </div>

                {status.kind === "failed" && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-400">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{status.message}</span>
                  </div>
                )}
                {status.kind === "waiting" && (
                  <p className="rl-text-muted text-[11px]">
                    The bot hasn&apos;t picked this up yet. Make sure it&apos;s online, then retry.
                  </p>
                )}

                <p className="rl-text-secondary line-clamp-2 break-words text-xs">{p.description}</p>

                {p.options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {p.options.slice(0, 8).map((opt) => {
                      const r = roleMap.get(opt.role_id);
                      const color = r?.hexColor || "#22c55e";
                      return (
                        <span
                          key={opt.role_id}
                          className="rl-text-primary inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                          style={{ borderColor: `${color}66`, backgroundColor: `${color}1c` }}
                        >
                          {opt.emoji && <span>{opt.emoji}</span>}
                          <span className="truncate">{opt.label}</span>
                        </span>
                      );
                    })}
                    {p.options.length > 8 && (
                      <span className="rl-text-muted text-[10px]">+{p.options.length - 8} more</span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t pt-3 rl-divider">
                  <Link
                    href={`/dashboard/${guildId}/panels/${p.panelId}/edit`}
                    className="rl-inset rl-text-primary rl-tap inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold hover:border-indigo-500/60"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Link>
                  {(status.kind === "failed" || status.kind === "waiting") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void retryPanel(p)}
                      className="rl-tap inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-[11px] font-bold text-amber-500 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void duplicatePanel(p)}
                    className="rl-inset rl-text-secondary rl-tap inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold hover:text-emerald-400 disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                    Duplicate
                  </button>
                  {discordUrl && (
                    <a
                      href={discordUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rl-inset rl-text-secondary rl-tap inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold hover:text-indigo-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setToDelete(p)}
                    aria-label={`Delete ${p.title}`}
                    className="rl-inset rl-tap ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold text-rose-400 hover:bg-rose-500/15 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        danger
        busy={Boolean(toDelete && busyId === toDelete.panelId)}
        title={`Delete “${toDelete?.title ?? ""}”?`}
        message="The panel and its Discord message will be removed. Roles members already have are not taken away."
        confirmLabel="Delete panel"
        onCancel={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
