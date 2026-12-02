import { apiViewer, errorResponse, okResponse, readJsonBody } from "@/lib/api";
import { getSearchKeys } from "@/lib/settings";
import { getStore } from "@/lib/store";
import { scanAcceptance, scanFailureMessage, scanRecentPain } from "@/lib/search/trendPipeline";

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
  const acceptance = scanAcceptance(scan.clusters.length);
  if (!acceptance.ok) {
    return errorResponse(scanFailureMessage(scan.diagnostics ?? []), 422, {
      scan,
      diagnostics: scan.diagnostics ?? [],
    });
  }
  return okResponse({
    scan,
    projectId: project?.id ?? null,
    warning: acceptance.warning,
    diagnostics: scan.diagnostics ?? [],
  });
}
