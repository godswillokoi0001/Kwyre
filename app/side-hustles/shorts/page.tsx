import { AppShell } from "@/components/AppShell";
import { ShortsStudio } from "@/components/side-hustles/ShortsStudio";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function ShortsStudioPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId, "shorts");

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <ShortsStudio initialProject={projects[0] ?? null} />
    </AppShell>
  );
}
