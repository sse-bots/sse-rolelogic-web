import Link from "next/link";
import {
  ArrowRight,
  GitBranch,
  Layers,
  Lock,
  Orbit,
  Plus,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Zap,
} from "lucide-react";
import { getRoleLogicCollections } from "@/lib/mongodb";
import { buildBotInviteUrl } from "@/lib/discord";
import { DemoRoleOrbitHero } from "@/components/RoleOrbitCanvas";

export const dynamic = "force-dynamic";

async function getGlobalStats() {
  try {
    const cols = await getRoleLogicCollections();
    const [totalLogics, totalAutoroles, totalPanels, totalManaged, totalReaction] =
      await Promise.all([
        cols.logics.countDocuments({}),
        cols.autoroles.countDocuments({ enabled: { $ne: false } }),
        cols.panels.countDocuments({}),
        cols.managed.countDocuments({}),
        cols.panelAssignments.countDocuments({}),
      ]);
    return {
      totalLogics,
      totalAutoroles,
      totalPanels,
      totalTracked: totalManaged + totalReaction,
    };
  } catch {
    return {
      totalLogics: 0,
      totalAutoroles: 0,
      totalPanels: 0,
      totalTracked: 0,
    };
  }
}

export default async function LandingPage() {
  const stats = await getGlobalStats();
  const inviteUrl = buildBotInviteUrl();

  return (
    <div className="space-y-12">
      {/* Cosmic Hero + Live Solar System */}
      <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            Discord Role Automation · SSE Ecosystem
          </span>

          <h1 className="rl-text-primary text-3xl font-black tracking-tight sm:text-5xl">
            Every Discord role in{" "}
            <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-cyan-400 bg-clip-text text-transparent">
              perfect orbit
            </span>
            .
          </h1>

          <p className="rl-text-secondary text-sm leading-relaxed sm:text-base">
            <strong>SSE RoleLogic</strong> is a dedicated Discord role
            management dashboard unifying{" "}
            <strong>Conditional RoleLogic (AND/OR)</strong>,{" "}
            <strong>Autorole</strong>, and persistent{" "}
            <strong>Reaction Role Panels</strong> — with hierarchy safeguards
            and separate ownership tracking built in.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 py-3 text-xs font-extrabold text-white shadow-xl shadow-indigo-500/25 transition hover:brightness-110"
            >
              Open Role Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>

            {inviteUrl && (
              <a
                href={inviteUrl}
                target="_blank"
                rel="noreferrer"
                className="rl-card rl-text-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-extrabold transition hover:border-indigo-500/60"
              >
                <Plus className="h-4 w-4 text-emerald-400" />
                Invite RoleLogic Bot
              </a>
            )}
          </div>

          {/* Live MongoDB Counters */}
          <div className="grid grid-cols-2 gap-3 pt-3 sm:grid-cols-4 lg:grid-cols-2">
            <div className="rl-card rounded-2xl p-3.5">
              <div className="rl-text-muted text-[10px] font-bold uppercase tracking-wider">
                RoleLogics
              </div>
              <div className="rl-text-primary mt-1 text-2xl font-black">
                {stats.totalLogics}
              </div>
            </div>
            <div className="rl-card rounded-2xl p-3.5">
              <div className="rl-text-muted text-[10px] font-bold uppercase tracking-wider">
                Autorole Guilds
              </div>
              <div className="mt-1 text-2xl font-black text-cyan-400">
                {stats.totalAutoroles}
              </div>
            </div>
            <div className="rl-card rounded-2xl p-3.5">
              <div className="rl-text-muted text-[10px] font-bold uppercase tracking-wider">
                Reaction Panels
              </div>
              <div className="mt-1 text-2xl font-black text-emerald-400">
                {stats.totalPanels}
              </div>
            </div>
            <div className="rl-card rounded-2xl p-3.5">
              <div className="rl-text-muted text-[10px] font-bold uppercase tracking-wider">
                Tracked Roles
              </div>
              <div className="mt-1 text-2xl font-black text-violet-400">
                {stats.totalTracked}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <DemoRoleOrbitHero />
        </div>
      </section>

      {/* Three Independent Role Engines */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Orbit className="h-5 w-5 text-indigo-400" />
          <h2 className="rl-text-primary text-xl font-black">
            Three Independent Role Engines, Zero Conflicts
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rl-card space-y-3 rounded-3xl p-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
              <GitBranch className="h-5 w-5" />
            </div>
            <h3 className="rl-text-primary text-base font-extrabold">
              Conditional RoleLogic
            </h3>
            <p className="rl-text-muted text-xs leading-relaxed">
              Automatically grant a target role whenever a member matches your{" "}
              <strong>AND</strong> or <strong>OR</strong> condition roles.
              Pausing a rule freezes existing managed roles safely without
              stripping members.
            </p>
            <div className="rl-inset rounded-xl px-3 py-2 font-mono text-[11px] text-indigo-300">
              IF @VIP AND @Active → GRANT @Legend
            </div>
          </div>

          <div className="rl-card space-y-3 rounded-3xl p-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-400">
              <UserPlus className="h-5 w-5" />
            </div>
            <h3 className="rl-text-primary text-base font-extrabold">
              Human-Only Autorole
            </h3>
            <p className="rl-text-muted text-xs leading-relaxed">
              Assign welcome or verification roles the instant new human members
              join. Bots are skipped automatically, and Autorole roles are
              protected from accidental removal by other engines.
            </p>
            <div className="rl-inset rounded-xl px-3 py-2 font-mono text-[11px] text-cyan-300">
              ON JOIN → +@Member +@Verified
            </div>
          </div>

          <div className="rl-card space-y-3 rounded-3xl p-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="rl-text-primary text-base font-extrabold">
              Reaction Role Panels
            </h3>
            <p className="rl-text-muted text-xs leading-relaxed">
              Build persistent <strong>Button</strong>,{" "}
              <strong>Dropdown</strong>, or <strong>Emoji Reaction</strong>{" "}
              panels in Embed or Plain text mode with Exclusive and Multi-Select
              groups (up to 25 roles per panel).
            </p>
            <div className="rl-inset rounded-xl px-3 py-2 font-mono text-[11px] text-emerald-300">
              Buttons · Dropdowns · Emoji · 5 Groups
            </div>
          </div>
        </div>
      </section>

      {/* Built-in Safeguards */}
      <section className="rl-card grid grid-cols-1 gap-4 rounded-3xl p-6 md:grid-cols-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <div className="rl-text-primary text-xs font-extrabold">
              Live Hierarchy Ceiling Check
            </div>
            <p className="rl-text-muted mt-1 text-[11px] leading-relaxed">
              Instantly flags any role sitting at or above the bot&apos;s
              highest role so you never configure an unassignable rule.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <div className="rl-text-primary text-xs font-extrabold">
              Separate Ownership Tracking
            </div>
            <p className="rl-text-muted mt-1 text-[11px] leading-relaxed">
              RoleLogic only removes roles that RoleLogic itself added — never
              stripping roles held via Autorole or Reaction Role panels.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <div className="rl-text-primary text-xs font-extrabold">
              Instant Discord Bot Sync
            </div>
            <p className="rl-text-muted mt-1 text-[11px] leading-relaxed">
              Every web panel edit, role rule change, or reconciliation syncs
              directly with your running bot and MongoDB in seconds.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
