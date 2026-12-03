import { LogicEditorLoader } from "@/components/logic/LogicEditorLoader";

export const dynamic = "force-dynamic";

export const metadata = { title: "Create logic rule — SSE RoleLogic" };

export default async function NewLogicPage({
  params,
}: {
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  return <LogicEditorLoader guildId={guildId} />;
}
