"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  GitBranch,
  Layers,
  LogIn,
  Orbit,
  Plus,
  RefreshCw,
  Search,
  Server,
  UserPlus,
} from "lucide-react";
import type { DiscordGuildSummary } from "@/lib/types";

export default function ServerPickerPage() {
  const [guilds, setGuilds] = useState<DiscordGuildSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [unauth, setUnauth] = useState(false);
  const [discordLinked, setDiscordLinked] = useState(true);
  const [inviteBase, setInviteBase] = useState("");
  const [accountsUrl, setAccountsUrl] = useState("https://sse-account.vercel.app");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch("/api/me", { cache: "no-store", credentials: "include" });
      if (meRes.ok) {
        const me = await meRes.json();
        if (me.accountsUrl) setAccountsUrl(me.accountsUrl);
        if (!me.authenticated) {
          setUnauth(true);
          setLoading(false);
          return;
        }
      }

      const res = await fetch("/api/guilds", { cache: "no-store", credentials: "include" });
      if (res.status === 401) {
        setUnauth(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not load your Discord servers.");
        return;
      }
      setGuilds(data.guilds || []);
      setDiscordLinked(Boolean(data.discordLinked));
      setInviteBase(data.botInviteBase || "");
    } catch {
      setError("Network error while loading Discord servers.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (unauth) {
    return (
      <div className="rl-card mx-auto mt-14 max-w-md rounded-3xl p-8 text-center shadow-2xl">
        <Orbit className="mx-auto mb-3 h-10 w-10 text-indigo-400" />
        <h1 className="rl-text-primary text-xl font-black">Sign In Required</h1>
        <p className="rl-text-muted mt-2 text-xs">
          Sign in with your SSE Account to view and manage Discord servers running
          SSE RoleLogic.
        </p>
        <a
          href="/api/auth/login?next=/dashboard"
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-indigo-500"
        >
          <LogIn className="h-4 w-4" />
          Sign in with SSE Accounts
        </a>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? guilds.filter(
        (g) => g.name.toLowerCase().includes(q) || g.id.includes(q)
      )
    : guilds;

  const installed = filtered.filter((g) => g.botInstalled);
  const notInstalled = filtered.filter((g) => !g.botInstalled);

  function buildGuildInvite(guildId: string) {
    if (!inviteBase) return "#";
    try {
      const u = new URL(inviteBase);
      u.searchParams.set("guild_id", guildId);
      u.searchParams.set("disable_guild_select", "true");
      return u.toString();
    } catch {
      return inviteBase;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="rl-text-primary text-2xl font-black sm:text-3xl">
            Select a Discord Server
          </h1>
          <p className="rl-text-muted mt-1 text-xs">
            Choose a server where you have Administrator or Manage Roles
            permissions to launch its live Role Orbit dashboard.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="rl-text-muted pointer-events-none absolute left-3.5 top-2.5 h-4 w-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search server name..."
              aria-label="Search servers"
              className="rl-input w-full rounded-xl py-2 pl-9 pr-3 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => void load()}
            title="Refresh servers"
            className="rl-card rl-text-secondary rounded-xl p-2 hover:border-indigo-500/60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {!loading && !discordLinked && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your SSE Account does not have Discord linked yet. Link Discord in{" "}
              <strong>SSE Accounts → Security &amp; Links</strong> so your
              manageable servers appear here.
            </span>
          </div>
          <a
            href={`${accountsUrl}/account/security`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-zinc-950"
          >
            Link Discord
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="rl-card h-36 animate-pulse rounded-3xl p-5"
            />
          ))}
        </div>
      ) : guilds.length === 0 ? (
        <div className="rl-card rounded-3xl p-10 text-center">
          <Server className="mx-auto mb-3 h-10 w-10 text-indigo-400" />
          <h2 className="rl-text-primary text-base font-extrabold">
            No Manageable Servers Found
          </h2>
          <p className="rl-text-muted mx-auto mt-1.5 max-w-md text-xs">
            Make sure Discord is linked to your SSE Account and you have
            Administrator or Manage Roles permission in at least one server.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rl-card rounded-3xl p-8 text-center">
          <Search className="rl-text-muted mx-auto mb-2 h-8 w-8" />
          <p className="rl-text-primary text-sm font-extrabold">No servers match “{query.trim()}”</p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-2 text-xs font-bold text-indigo-400 hover:underline"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Active RoleLogic Servers */}
          {installed.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                RoleLogic Installed ({installed.length})
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {installed.map((g) => (
                  <Link
                    key={g.id}
                    href={`/dashboard/${g.id}`}
                    className="rl-card group flex flex-col justify-between gap-4 rounded-3xl p-5 transition hover:border-indigo-500/70"
                  >
                    <div className="flex items-center gap-3.5">
                      {g.iconUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={g.iconUrl}
                          alt={g.name}
                          className="h-12 w-12 shrink-0 rounded-2xl border border-indigo-400/30 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-black text-white">
                          {g.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="rl-text-primary truncate text-sm font-extrabold group-hover:text-indigo-400">
                          {g.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                            Active Bot
                          </span>
                          {g.owner && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-400">
                              Owner
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-800/70 pt-3 text-[11px]">
                      <div className="rl-text-muted flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="h-3 w-3 text-violet-400" />
                          {g.logicCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <UserPlus className="h-3 w-3 text-cyan-400" />
                          {g.autoroleCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3 text-emerald-400" />
                          {g.panelCount}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-bold text-indigo-400">
                        Manage
                        <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Servers Without Bot Yet */}
          {notInstalled.length > 0 && (
            <section className="space-y-3">
              <div className="rl-text-muted text-xs font-extrabold uppercase tracking-wider">
                Add SSE RoleLogic ({notInstalled.length})
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {notInstalled.map((g) => (
                  <div
                    key={g.id}
                    className="rl-card flex items-center justify-between gap-3 rounded-3xl p-4 opacity-90"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {g.iconUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={g.iconUrl}
                          alt={g.name}
                          className="h-10 w-10 shrink-0 rounded-xl object-cover grayscale"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-xs font-bold text-slate-300">
                          {g.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="rl-text-primary truncate text-xs font-bold">
                          {g.name}
                        </div>
                        <div className="rl-text-muted text-[10px]">
                          Bot not installed
                        </div>
                      </div>
                    </div>

                    {inviteBase ? (
                      <a
                        href={buildGuildInvite(g.id)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-bold text-indigo-300 hover:bg-indigo-500/25"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Invite
                      </a>
                    ) : (
                      <span className="rl-text-muted text-[10px]">
                        Set DISCORD_CLIENT_ID
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
