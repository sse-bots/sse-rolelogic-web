import { LogicEditorLoader } from "@/components/logic/LogicEditorLoader";

export const dynamic = "force-dynamic";

export const metadata = { title: "Edit logic rule — SSE RoleLogic" };

export default async function EditLogicPage({
  params,
}: {
  params: Promise<{ guildId: string; logicId: string }>;
}) {
  const { guildId, logicId } = await params;
  return <LogicEditorLoader guildId={guildId} logicId={logicId} />;
}
