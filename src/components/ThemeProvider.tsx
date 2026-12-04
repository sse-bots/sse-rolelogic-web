"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Mode = "dark" | "light";

interface ThemeCtx {
  mode: Mode;
  toggleMode: () => void;
}

const Context = createContext<ThemeCtx>({
  mode: "dark",
  toggleMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("dark");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem("sse_rolelogic_theme");
    } catch {
      /* storage blocked */
    }
    const next: Mode = saved === "light" ? "light" : "dark";
    setMode(next);
    document.documentElement.classList.toggle("light", next === "light");
    document.documentElement.classList.toggle("dark", next === "dark");
  }, []);

  function toggleMode() {
    const next: Mode = mode === "dark" ? "light" : "dark";
    setMode(next);
    try {
      window.localStorage.setItem("sse_rolelogic_theme", next);
    } catch {
      /* storage can be blocked (private mode); the theme still switches for this visit */
    }
    document.documentElement.classList.toggle("light", next === "light");
    document.documentElement.classList.toggle("dark", next === "dark");
  }

  return (
    <Context.Provider value={{ mode, toggleMode }}>
      {children}
    </Context.Provider>
  );
}

export function useThemeMode() {
  return useContext(Context);
}
