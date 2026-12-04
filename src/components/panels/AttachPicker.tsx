"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, MessageSquare } from "lucide-react";
import { parseMessageLink, type PanelMode } from "@/lib/panel-rules";
import type { DiscordChannelDTO } from "@/lib/types";
import type { DiscordMessageInfo } from "@/lib/discord";

export interface AttachTarget {
  channelId: string;
  messageId: string;
  channelName: string;
  info: DiscordMessageInfo;
  /** Another panel already uses this message. */
  alreadyPanelId: string | null;
}

interface Props {
  guildId: string;
  mode: PanelMode;
  channels: DiscordChannelDTO[];
  value: AttachTarget | null;
  onChange: (target: AttachTarget | null) => void;
  /** Editing an existing attached panel: show the message but don't allow changing it. */
  locked?: { channelId: string; messageId: string };
  /** The panel being edited, so its own id isn't reported as "already used". */
  ownPanelId?: string;
}

/**
 * "Just paste the message": accepts a message link (or a plain message ID plus a channel),
 * fetches it from Discord and shows what it found, with the rules for this panel type.
 */
export function AttachPicker({ guildId, mode, channels, value, onChange, locked, ownPanelId }: Props) {
  const [text, setText] = useState("");
  const [channelId, setChannelId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ticket = useRef(0);

  const isBareId = /^\d{15,22}$/.test(text.trim());

  useEffect(() => {
    const query = locked
      ? `channelId=${locked.channelId}&messageId=${locked.messageId}`
      : (() => {
          const t = text.trim();
          if (!t) return null;
          if (parseMessageLink(t)) return `link=${encodeURIComponent(t)}`;
          if (isBareId && channelId) return `channelId=${channelId}&messageId=${t}`;
          return "";
        })();

    if (query === null) {
      setError(null);
      setLoading(false);
      onChange(null);
      return;
    }
    if (query === "") {
      onChange(null);
      setLoading(false);
      setError(
        isBareId
          ? "Choose the channel this message is in."
          : "Paste a Discord message link (right-click the message → Copy Message Link)."
      );
      return;
    }

    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(
      async () => {
        try {
          const res = await fetch(`/api/guilds/${guildId}/panels/message?${query}`, {
            credentials: "include",
            cache: "no-store",
          });
          const j = (await res.json().catch(() => ({}))) as {
            error?: string;
            message?: DiscordMessageInfo;
            channelName?: string;
            alreadyPanelId?: string | null;
          };
          if (mine !== ticket.current) return; // a newer lookup superseded this one
          if (!res.ok || !j.message) {
            onChange(null);
            setError(j.error || "Couldn't look up that message.");
            return;
          }
          onChange({
            channelId: j.message.channelId,
            messageId: j.message.id,
            channelName: j.channelName || "",
            info: j.message,
            alreadyPanelId: j.alreadyPanelId ?? null,
          });
        } catch {
          if (mine === ticket.current) {
            onChange(null);
            setError("Network error while looking up the message.");
          }
        } finally {
          if (mine === ticket.current) setLoading(false);
        }
      },
      locked ? 0 : 500 // debounce typing / pasting
    );
    return () => window.clearTimeout(timer);
    // `onChange` is intentionally not a dependency: the parent passes a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, channelId, guildId, locked?.channelId, locked?.messageId]);

  const needsBot = mode !== "reaction";
  const wrongAuthor = Boolean(value && needsBot && !value.info.sentByThisBot);
  const usedElsewhere = Boolean(value && value.alreadyPanelId && value.alreadyPanelId !== ownPanelId);

  return (
    <div className="space-y-3">
      {!locked && (
        <div className="space-y-2">
          <label htmlFor="rr-attach" className="rl-text-secondary block text-xs font-bold">
            Message link *
          </label>
          <input
            id="rr-attach"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="https://discord.com/channels/…  (or a message ID)"
            autoComplete="off"
            className="rl-input w-full rounded-xl px-3.5 py-2.5 text-xs"
          />
          {isBareId && (
            <select
              aria-label="Channel of the message"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="rl-input w-full rounded-xl px-3 py-2.5 text-xs"
            >
              <option value="">Which channel is it in?</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </select>
          )}
          <p className="rl-text-muted text-[11px]">
            Right-click (or long-press) the message in Discord → <strong>Copy Message Link</strong>, then paste it
            here. It&apos;s looked up automatically.
          </p>
        </div>
      )}

      {loading && (
        <div className="rl-inset rl-text-muted flex items-center gap-2 rounded-2xl p-3 text-xs">
          <Loader2 className="h-4 w-4 animate-spin" />
          Looking up the message…
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {!loading && value && (
        <div
          className={`rounded-2xl border p-3 ${
            wrongAuthor || usedElsewhere ? "border-rose-500/40 bg-rose-500/5" : "border-emerald-500/40 bg-emerald-500/5"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {wrongAuthor || usedElsewhere ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            )}
            <div className="min-w-0 flex-1">
              <div className="rl-text-primary flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-extrabold">
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5" />#{value.channelName || "channel"}
                </span>
                <span className="rl-text-muted font-semibold">by {value.info.authorName}</span>
                {value.info.sentByThisBot && (
                  <span className="rounded bg-[#5865F2] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                    Sent by the bot
                  </span>
                )}
              </div>
              <p className="rl-text-secondary mt-1 break-words text-[11px]">
                {value.info.contentPreview ||
                  (value.info.hasEmbeds ? "(embed message)" : "(no text)")}
              </p>
              {value.info.hasComponents && (
                <p className="mt-1 text-[10px] text-amber-500">
                  This message already has buttons or menus; they will be replaced.
                </p>
              )}
              {wrongAuthor && (
                <p className="mt-1.5 text-[11px] font-semibold text-rose-400">
                  Buttons and dropdowns can only be added to messages the bot sent. Switch the panel type to
                  “Emoji reactions”, or pick a message the bot sent.
                </p>
              )}
              {usedElsewhere && (
                <p className="mt-1.5 text-[11px] font-semibold text-rose-400">
                  That message already has a role panel. Edit that panel instead.
                </p>
              )}
              {!wrongAuthor && !usedElsewhere && (
                <p className="rl-text-muted mt-1.5 text-[11px]">
                  The message text stays exactly as it is — only the{" "}
                  {mode === "reaction" ? "emoji reactions" : mode === "buttons" ? "buttons" : "dropdown menus"} are added.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
