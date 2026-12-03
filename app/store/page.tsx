import { AppShell } from "@/components/AppShell";
import { StoreWorkspace } from "@/components/StoreWorkspace";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function StorePage() {
  const viewer = await requireViewer();
  const store = getStore();
  const listings = await store.listWhopListings(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <StoreWorkspace initialListings={listings} />
    </AppShell>
  );
}
