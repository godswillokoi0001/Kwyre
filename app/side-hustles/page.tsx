import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { SideHustlesWorkspace } from "@/components/side-hustles/SideHustlesWorkspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SideHustlesPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <PageHeader
        title="Three side hustles, one studio."
        subtitle="Deliver a finished asset, send a personal pitch, and push the package to Whop. Every studio runs without a paid key; optional AI and stock keys only sharpen the output."
        primary={
          <Link href="/side-hustles/airbnb" className="btn-primary w-full sm:w-auto">
            Start a Studio
          </Link>
        }
        secondary={
          <Link href="/creators" className="btn-secondary w-full sm:w-auto">
            Find Creators
          </Link>
        }
      />

      <SideHustlesWorkspace initialProjects={projects} storeMode={store.mode} />
    </AppShell>
  );
}
