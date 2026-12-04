"use client";

import { useEffect, useState } from "react";

/**
 * Integer input that lets you clear the box and retype (a plain controlled number
 * input snaps back on every keystroke). The value is committed while valid and
 * normalised to the allowed range on blur.
 */
export function NumberField({
  id,
  value,
  min,
  max,
  onValue,
  disabled = false,
  label,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  onValue: (n: number) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [text, setText] = useState(String(value));

  // Follow outside changes (e.g. switching to "one role only" forces 1).
  useEffect(() => {
    setText(String(value));
  }, [value]);

  return (
    <input
      id={id}
      aria-label={label}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      disabled={disabled}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d]/g, "").slice(0, 2);
        setText(raw);
        if (raw !== "") {
          const n = Number(raw);
          if (n >= min && n <= max) onValue(n);
        }
      }}
      onBlur={() => {
        const n = Number(text);
        const fixed = text === "" || !Number.isFinite(n) ? value : Math.max(min, Math.min(max, n));
        setText(String(fixed));
        if (fixed !== value) onValue(fixed);
      }}
      className="rl-input w-full rounded-xl px-3 py-2 text-center text-xs disabled:opacity-50"
    />
  );
}
