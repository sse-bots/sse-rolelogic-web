"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { LogicEditor, type LogicEditorContext } from "@/components/logic/LogicEditor";
import type { RoleLogicRuleDTO } from "@/lib/types";

interface LoadedData extends LogicEditorContext {
  logic: RoleLogicRuleDTO | null;
}

/**
 * Fetches live roles (and the rule when editing) and hands them to the shared
 * editor. Used by /logics/new and /logics/[logicId]/edit.
 */
export function LogicEditorLoader({
  guildId,
  logicId,
}: {
  guildId: string;
  logicId?: string;
}) {
  const router = useRouter();
  const [data, setData] = useState<LoadedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = logicId ? `?id=${encodeURIComponent(logicId)}` : "";
      const res = await fetch(`/api/guilds/${guildId}/logics${qs}`, {
        cache: "no-store",
        credentials: "include",
      });
      if (res.status === 401) {
        setRedirecting(true);
        router.replace(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      const j = (await res.json().catch(() => ({}))) as Partial<LoadedData> & {
        error?: string;
      };
      if (!res.ok || !j.roles || !j.botCheck || !j.guild) {
        setError(j.error || "Could not load this server from Discord.");
        return;
      }
      setData({
        guild: j.guild,
        roles: j.roles,
        botCheck: j.botCheck,
        existingNames: j.existingNames || [],
        logic: j.logic ?? null,
      });
    } catch {
      setError("Network error while loading the rule editor.");
    } finally {
      setLoading(false);
    }
  }, [guildId, logicId, router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || redirecting) {
    return (
      <div className="space-y-5" aria-busy="true">
        <div className="rl-card h-16 animate-pulse rounded-2xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rl-card h-72 animate-pulse rounded-3xl lg:col-span-8" />
          <div className="rl-card hidden h-72 animate-pulse rounded-3xl lg:col-span-4 lg:block" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rl-card mx-auto mt-10 max-w-md space-y-3 rounded-3xl p-6 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-400" />
        <div className="rl-text-primary text-sm font-extrabold">
          {logicId ? "Can't open this rule" : "Can't open the rule editor"}
        </div>
        <p className="text-xs text-rose-400">{error}</p>
        <div className="flex flex-col justify-center gap-2 pt-1 sm:flex-row">
          <button
            type="button"
            onClick={() => void load()}
            className="rl-inset rl-text-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
          <Link
            href={`/dashboard/${guildId}?tab=logics`}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500"
          >
            Back to Logic Studio
          </Link>
        </div>
      </div>
    );
  }

  const { logic, ...ctx } = data;
  return <LogicEditor key={logic?.id || "new"} guildId={guildId} ctx={ctx} logic={logic || undefined} />;
}
