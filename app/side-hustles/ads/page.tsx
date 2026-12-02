import { AppShell } from "@/components/AppShell";
import { AdsStudio } from "@/components/side-hustles/AdsStudio";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function AdsStudioPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId, "ads");

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <AdsStudio initialProject={projects[0] ?? null} />
    </AppShell>
  );
}
