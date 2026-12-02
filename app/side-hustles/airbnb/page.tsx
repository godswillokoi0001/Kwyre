import { AppShell } from "@/components/AppShell";
import { AirbnbStudio } from "@/components/side-hustles/AirbnbStudio";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function AirbnbStudioPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId, "airbnb");

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <AirbnbStudio initialProject={projects[0] ?? null} />
    </AppShell>
  );
}
