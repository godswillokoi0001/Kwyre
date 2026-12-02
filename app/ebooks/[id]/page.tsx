import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { EbookStudio } from "@/components/studio/EbookStudio";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function EbookStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  const store = getStore();

  const project = await store.getProject(viewer.userId, id);
  if (!project) notFound();

  const chapters = await store.listChapters(viewer.userId, id);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <EbookStudio project={project} chapters={chapters} storeMode={store.mode} />
    </AppShell>
  );
}
