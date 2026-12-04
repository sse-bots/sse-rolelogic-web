"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Smile } from "lucide-react";
import { customEmojiUrl, resolveEmojiInput } from "@/lib/panel-rules";
import type { DiscordEmojiDTO } from "@/lib/types";

const QUICK_EMOJI = [
  "🎮", "🎧", "🎨", "📚", "💻", "🎬", "🎵", "⚽",
  "🏀", "🍕", "☕", "🌙", "🔔", "📢", "🎉", "⭐",
  "🔥", "💎", "🚀", "🛡️", "⚔️", "🧙", "🐉", "🦊",
  "🐱", "🐶", "🌍", "🇮🇳", "🇺🇸", "🇬🇧", "✅", "❤️",
  "💜", "💙", "💚", "💛", "🧡", "🖤", "👑", "🤖",
];

interface Props {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  /** Show the error even if the field hasn't been touched yet (after a submit attempt). */
  forceValidate?: boolean;
  id?: string;
  /** This server's custom emoji: enables `:name:`, suggestions and the server tab. */
  emojis?: DiscordEmojiDTO[];
}

/** Shows an emoji, using the image for server emoji. */
export function EmojiGlyph({ value, size = 18 }: { value: string; size?: number }) {
  const url = customEmojiUrl(value);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className="inline-block align-text-bottom" />;
  }
  return <span>{value}</span>;
}

export function EmojiField({
  value,
  onChange,
  required = false,
  forceValidate = false,
  id,
  emojis = [],
}: Props) {
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const trimmed = value.trim();
  const resolved = trimmed ? resolveEmojiInput(trimmed, emojis) : null;
  let error: string | null = null;
  if (trimmed) {
    if (resolved && !resolved.ok) error = resolved.error;
  } else if (required) {
    error = "Emoji is required.";
  }
  const showError = Boolean(error) && (touched || forceValidate);

  // `:po` -> suggestions from this server while the shortcode is still being typed
  const suggestions = useMemo(() => {
    const m = /^:([A-Za-z0-9_]{1,32})$/.exec(trimmed);
    if (!m || emojis.length === 0) return [];
    const q = m[1].toLowerCase();
    return emojis.filter((e) => e.available && e.name.toLowerCase().includes(q)).slice(0, 6);
  }, [trimmed, emojis]);

  // Show what `:name:` turned into, so it's clear the server emoji was found.
  const isShortcode = /^:[A-Za-z0-9_]{2,32}:$/.test(trimmed);
  const resolvedValue = resolved && resolved.ok ? resolved.value : null;

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => setTouched(true)}
            maxLength={64}
            autoComplete="off"
            placeholder={required ? "Emoji or :name: *" : "Emoji or :name:"}
            aria-invalid={showError}
            className={`rl-input w-full rounded-xl py-2 pl-3 text-center text-base ${
              isShortcode && resolvedValue ? "pr-9" : "pr-3"
            } ${showError ? "!border-rose-500/70" : ""}`}
          />
          {isShortcode && resolvedValue && (
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" title="Found">
              <EmojiGlyph value={resolvedValue} size={18} />
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Pick an emoji"
          aria-expanded={open}
          className="rl-inset rl-text-secondary rl-tap flex shrink-0 items-center justify-center rounded-xl px-2.5 hover:text-indigo-400"
        >
          <Smile className="h-4 w-4" />
        </button>
      </div>

      {suggestions.length > 0 && !open && (
        <div
          role="listbox"
          aria-label="Matching server emoji"
          className="absolute left-0 top-full z-30 mt-1.5 w-[min(18rem,calc(100vw-2.5rem))] rounded-2xl border border-slate-700/80 bg-[#0b1124] p-1.5 shadow-2xl"
        >
          {suggestions.map((e) => (
            <button
              key={e.id}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => {
                onChange(`:${e.name}:`);
                setTouched(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.imageUrl} alt="" width={22} height={22} />
              <span className="truncate">:{e.name}:</span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div
          className="absolute left-0 top-full z-30 mt-1.5 w-[min(19rem,calc(100vw-2.5rem))] space-y-2 rounded-2xl border border-slate-700/80 bg-[#0b1124] p-2 shadow-2xl"
          role="listbox"
          aria-label="Emoji"
        >
          {emojis.filter((e) => e.available).length > 0 && (
            <div>
              <div className="px-1 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                This server
              </div>
              <div className="grid max-h-36 grid-cols-8 gap-1 overflow-y-auto">
                {emojis
                  .filter((e) => e.available)
                  .map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      title={`:${e.name}:`}
                      onClick={() => {
                        onChange(`:${e.name}:`);
                        setTouched(true);
                        setOpen(false);
                      }}
                      className="flex h-9 items-center justify-center rounded-lg hover:bg-slate-800"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={e.imageUrl} alt={e.name} width={24} height={24} />
                    </button>
                  ))}
              </div>
            </div>
          )}
          <div>
            <div className="px-1 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Standard
            </div>
            <div className="grid grid-cols-8 gap-1">
              {QUICK_EMOJI.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    onChange(e);
                    setTouched(true);
                    setOpen(false);
                  }}
                  className="flex h-9 items-center justify-center rounded-lg text-lg hover:bg-slate-800"
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <p className="px-1 text-[10px] leading-snug text-slate-400">
            Type an emoji, or <code className="text-slate-300">:name:</code> like in Discord
            (e.g. <code className="text-slate-300">:fire:</code>
            {emojis.length > 0 ? " or one of this server's emoji" : ""}).
          </p>
        </div>
      )}

      {showError && <p className="mt-1 text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
