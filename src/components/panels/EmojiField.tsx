"use client";

import { useEffect, useRef, useState } from "react";
import { Smile } from "lucide-react";
import { checkEmoji } from "@/lib/panel-rules";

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
}

export function EmojiField({ value, onChange, required = false, forceValidate = false, id }: Props) {
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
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
  let error: string | null = null;
  if (trimmed) {
    const c = checkEmoji(trimmed);
    if (!c.ok) error = c.error;
  } else if (required) {
    error = "Emoji is required.";
  }
  const showError = Boolean(error) && (touched || forceValidate);

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex gap-1.5">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setTouched(true)}
          maxLength={64}
          autoComplete="off"
          placeholder={required ? "Emoji *" : "Emoji"}
          aria-invalid={showError}
          className={`rl-input min-w-0 flex-1 rounded-xl px-3 py-2 text-center text-base ${
            showError ? "!border-rose-500/70" : ""
          }`}
        />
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

      {open && (
        <div
          className="absolute left-0 top-full z-30 mt-1.5 w-[min(18rem,calc(100vw-2.5rem))] rounded-2xl border border-slate-700/80 bg-[#0b1124] p-2 shadow-2xl"
          role="listbox"
          aria-label="Quick emoji"
        >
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
          <p className="mt-2 px-1 text-[10px] leading-snug text-slate-400">
            Or type any emoji with your keyboard. For a server emoji, paste it like{" "}
            <code className="text-slate-300">{"<:name:123…>"}</code>.
          </p>
        </div>
      )}

      {showError && <p className="mt-1 text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
