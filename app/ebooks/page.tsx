import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { EbooksLibraryGrid } from "@/components/EbooksLibraryGrid";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function EbooksPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [projects, listings] = await Promise.all([
    store.listProjects(viewer.userId),
    store.listWhopListings(viewer.userId),
  ]);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <PageHeader
        title="Your ebooks."
        subtitle="Research, outline, write, design, and export every guide. Each project keeps its own chapters, voice profile, launch kit, and Whop listing."
        primary={
          <Link href="/ebooks/new" className="btn-primary w-full sm:w-auto">
            + New Ebook
          </Link>
        }
        secondary={
          <Link href="/creators" className="btn-secondary w-full sm:w-auto">
            Find Creators
          </Link>
        }
      />

      <EbooksLibraryGrid
        initialProjects={projects}
        publishedProjectIds={listings
          .filter((listing) => listing.mode === "live")
          .map((listing) => listing.projectId)}
      />
    </AppShell>
  );
}
