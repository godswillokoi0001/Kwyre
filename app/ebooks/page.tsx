import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { EbooksLibraryGrid } from "@/components/EbooksLibraryGrid";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function EbooksPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listProjects(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Library</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Your ebooks.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Research, outline, write, design, and export every guide. Each project keeps its own
            chapters, voice profile, launch kit, and Whop listing.
          </p>
        </div>
        <Link href="/ebooks/new" className="btn-primary w-full sm:w-auto">
          + Build new ebook
        </Link>
      </div>

      <EbooksLibraryGrid initialProjects={projects} />
    </AppShell>
  );
}
