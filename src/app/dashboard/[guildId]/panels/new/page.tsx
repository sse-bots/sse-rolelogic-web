import { PanelEditorLoader } from "@/components/panels/PanelEditorLoader";

export const dynamic = "force-dynamic";

export const metadata = { title: "Create reaction role panel — SSE RoleLogic" };

export default async function NewPanelPage({
  params,
}: {
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  return <PanelEditorLoader guildId={guildId} />;
}
