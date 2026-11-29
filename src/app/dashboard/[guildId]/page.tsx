import { GuildDashboardClient } from "@/components/dashboard/GuildDashboardClient";

export const dynamic = "force-dynamic";

export default async function GuildDashboardPage({
  params,
}: {
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  return <GuildDashboardClient guildId={guildId} />;
}
