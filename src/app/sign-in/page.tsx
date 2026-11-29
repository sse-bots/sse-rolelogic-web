"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, LogIn, Orbit, ShieldCheck } from "lucide-react";

function SignInInner() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const next = searchParams.get("next") || "/dashboard";

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center py-8">
      <div className="rl-card w-full space-y-5 rounded-3xl p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-lg shadow-indigo-500/30">
          <Orbit className="h-7 w-7" />
        </div>

        <div>
          <h1 className="rl-text-primary text-2xl font-black">
            Sign in to SSE RoleLogic
          </h1>
          <p className="rl-text-muted mt-1.5 text-xs leading-relaxed">
            Authenticate once with your central <strong>SSE Account</strong> to
            manage Discord servers where you have Administrator or Manage Roles
            permissions.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-left text-xs text-rose-400">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <a
          href={`/api/auth/login?next=${encodeURIComponent(next)}`}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 py-3.5 text-xs font-extrabold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110"
        >
          <LogIn className="h-4 w-4" />
          Continue with SSE Accounts
        </a>

        <div className="rl-inset flex items-center justify-center gap-2 rounded-2xl px-3.5 py-2.5 text-[11px] text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>OAuth 2.1 PKCE · No Discord password ever shared</span>
        </div>
      </div>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="rl-text-muted py-24 text-center text-sm">
          Loading sign-in...
        </div>
      }
    >
      <SignInInner />
    </Suspense>
  );
}
