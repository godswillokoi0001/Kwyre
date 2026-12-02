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

export default async function SettingsPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [keys, logs] = await Promise.all([
    listPublicKeys(viewer.userId),
    store.listExecutionLogs(viewer.userId, 100),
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
      />
    </AppShell>
  );
}
