import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { EbookStudio, type StudioTab } from "@/components/studio/EbookStudio";
import { requireViewer } from "@/lib/auth";
import { resolveCredential } from "@/lib/settings";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const STUDIO_TABS: StudioTab[] = ["research", "titles", "plan", "design", "export", "voice", "store"];

function readTab(value: string | string[] | undefined): StudioTab | undefined {
  const requested = Array.isArray(value) ? value[0] : value;
  if (!requested) return undefined;
  return STUDIO_TABS.find((tab) => tab === requested);
}

export default async function EbookStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const { id } = await params;
  const query = await searchParams;
  const store = getStore();

  const project = await store.getProject(viewer.userId, id);
  if (!project) notFound();

  const [chapters, voiceProfile, launchKit, whopListing, whopCredential] = await Promise.all([
    store.listChapters(viewer.userId, id),
    store.getVoiceProfile(viewer.userId, id),
    store.getLaunchKit(viewer.userId, id),
    store.getWhopListing(viewer.userId, id),
    resolveCredential(viewer.userId, "whop"),
  ]);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <EbookStudio
        project={project}
        chapters={chapters}
        storeMode={store.mode}
        voiceProfile={voiceProfile}
        launchKit={launchKit}
        whopListing={whopListing}
        whopConfigured={Boolean(whopCredential)}
        initialTab={readTab(query.tab)}
        autoBuildOnMount={query.autobuild === "1"}
      />
    </AppShell>
  );
}
