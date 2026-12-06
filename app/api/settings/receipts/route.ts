import { apiViewer, okResponse, apiStore } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const requested = Number(new URL(request.url).searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(requested) ? Math.max(1, Math.min(200, requested)) : 50;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const logs = await store.listExecutionLogs(auth.viewer.userId, limit);
  return okResponse({ logs, mode: store.mode });
}
