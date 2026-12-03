import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DashboardEbooksWorkspace } from "@/components/DashboardEbooksWorkspace";
import { requireViewer } from "@/lib/auth";
import { listPublicKeys } from "@/lib/settings";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [projects, listings, sideHustles, creators, keys] = await Promise.all([
    store.listProjects(viewer.userId),
    store.listWhopListings(viewer.userId),
    store.listSideHustles(viewer.userId),
    store.listCreators(viewer.userId),
    listPublicKeys(viewer.userId),
  ]);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <DashboardEbooksWorkspace
        initialProjects={projects}
        initialListings={listings}
        sideHustles={sideHustles.map((item) => ({
          id: item.id,
          title: item.title,
          moduleType: item.moduleType,
          status: item.status,
        }))}
        creatorsCount={creators.length}
        activeProviders={keys.filter((key) => key.isActive).length}
        storeMode={store.mode}
      />
      <ViewerFooter email={viewer.email} signedIn={viewer.mode === "supabase"} />
    </AppShell>
  );
}

function ViewerFooter({ email, signedIn }: { email: string; signedIn: boolean }) {
  return (
    <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[11px] text-muted">
      <span className="min-w-0 truncate">
        {signedIn ? email : "Local workspace · no Supabase keys required"}
      </span>
      <Link href="/settings" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
        Engines &amp; keys →
      </Link>
    </footer>
  );
}
