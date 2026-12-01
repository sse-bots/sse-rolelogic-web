import { Suspense } from "react";
import { GuildDashboardClient } from "@/components/dashboard/GuildDashboardClient";

export const dynamic = "force-dynamic";

export default async function GuildDashboardPage({
  params,
}: {
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  return (
    <Suspense
      fallback={<div className="rl-card h-16 animate-pulse rounded-2xl" aria-label="Loading" />}
    >
      <GuildDashboardClient guildId={guildId} />
    </Suspense>
  );
}
