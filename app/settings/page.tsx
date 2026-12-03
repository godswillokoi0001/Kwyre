import { AppShell } from "@/components/AppShell";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { authConfigured, requireViewer } from "@/lib/auth";
import {
  KEYLESS_BANNER,
  PROVIDER_UI,
  listPublicKeys,
} from "@/lib/settings";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const TABS = ["ai", "search", "media", "store", "receipts"] as const;
type SettingsTab = (typeof TABS)[number];

function readTab(value: string | string[] | undefined): SettingsTab | undefined {
  const requested = Array.isArray(value) ? value[0] : value;
  return TABS.find((tab) => tab === requested);
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const store = getStore();
  const [keys, logs, query] = await Promise.all([
    listPublicKeys(viewer.userId),
    store.listExecutionLogs(viewer.userId, 100),
    searchParams,
  ]);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <SettingsClient
        providers={PROVIDER_UI}
        initialKeys={keys}
        initialLogs={logs}
        mode={store.mode}
        supabaseAuth={authConfigured()}
        keylessBanner={KEYLESS_BANNER}
        initialTab={readTab(query.tab)}
      />
    </AppShell>
  );
}
