import { PanelEditorLoader } from "@/components/panels/PanelEditorLoader";

export const dynamic = "force-dynamic";

export const metadata = { title: "Edit reaction role panel — SSE RoleLogic" };

export default async function EditPanelPage({
  params,
}: {
  params: Promise<{ guildId: string; panelId: string }>;
}) {
  const { guildId, panelId } = await params;
  return <PanelEditorLoader guildId={guildId} panelId={panelId} />;
}
