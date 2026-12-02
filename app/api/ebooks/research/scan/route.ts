import { apiViewer, errorResponse, okResponse, readJsonBody } from "@/lib/api";
import { getSearchKeys } from "@/lib/settings";
import { getStore } from "@/lib/store";
import { scanRecentPain } from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface ScanBody {
  seed?: unknown;
  projectId?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const body = (await readJsonBody<ScanBody>(request)) ?? {};
  const seed = typeof body.seed === "string" ? body.seed.trim().slice(0, 160) : "";
  const store = getStore();
  const project =
    typeof body.projectId === "string"
      ? await store.getProject(auth.viewer.userId, body.projectId)
      : null;
  if (typeof body.projectId === "string" && !project) {
    return errorResponse("Project not found.", 404);
  }

  const scan = await scanRecentPain(seed, await getSearchKeys(auth.viewer.userId));
  if (scan.clusters.length < 4) {
    return errorResponse(
      "Recent live search found fewer than four distinct pain clusters. Narrow the niche or retry after checking search-provider receipts in Settings.",
      422,
      { scan },
    );
  }
  return okResponse({ scan, projectId: project?.id ?? null });
}
