import { AppShell } from "@/components/AppShell";
import { CreatorsClient } from "@/components/creators/CreatorsClient";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [creators, projects] = await Promise.all([
    store.listCreators(viewer.userId),
    store.listProjects(viewer.userId),
  ]);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <CreatorsClient
        initialCreators={creators}
        projects={projects.map((project) => ({
          id: project.id,
          title:
            project.outline?.title ||
            project.selectedTopic ||
            project.nicheQuery ||
            "Untitled project",
        }))}
        storeMode={store.mode}
      />
    </AppShell>
  );
}
