import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { SideHustlesWorkspace } from "@/components/side-hustles/SideHustlesWorkspace";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SideHustlesPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Sprint 4 · Cash-flow studios</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Three side hustles, one workspace.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Deliver a finished asset, send a personal pitch, and push the package to Whop. Every
            studio runs without a paid key; optional AI and stock keys only sharpen the output.
          </p>
        </div>
        <Link href="/creators" className="btn-secondary w-full sm:w-auto">
          Find creators
        </Link>
      </div>

      <SideHustlesWorkspace initialProjects={projects} storeMode={store.mode} />
    </AppShell>
  );
}
