"use client";

import { useEffect, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";

/**
 * Warns before leaving a page with unsaved changes through an in-app link
 * (navbar, logo, server switcher...). The browser's own `beforeunload` prompt
 * only covers reloads/closing the tab, not client-side navigation.
 *
 * `skip.current = true` disables the guard (set it right before a deliberate
 * navigation such as after a successful save).
 */
export function useUnsavedGuard(dirty: boolean, skip: RefObject<boolean>) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;

    function onClick(e: MouseEvent) {
      if (skip.current || e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;

      let url: URL;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      // API links (sign in / out) do a full page load, which beforeunload already covers.
      if (url.pathname.startsWith("/api/")) return;
      if (url.pathname + url.search === window.location.pathname + window.location.search) return;

      e.preventDefault();
      e.stopPropagation();
      setPendingHref(url.pathname + url.search + url.hash);
    }

    // Capture phase: runs before Next's <Link> click handler.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [dirty, skip]);

  return {
    pendingHref,
    cancelLeave: () => setPendingHref(null),
    confirmLeave: () => {
      const href = pendingHref;
      setPendingHref(null);
      if (!href) return;
      skip.current = true;
      router.push(href);
    },
  };
}
