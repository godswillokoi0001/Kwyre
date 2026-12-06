import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { getSearchKeys } from "@/lib/settings";
import { researchErrorResponse } from "@/lib/search/researchErrors";
import { scanAcceptance, scanFailureMessage, scanRecentPain } from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface ScanBody {
  seed?: unknown;
  projectId?: unknown;
  round?: unknown;
}

export async function POST(request: Request) {
  let stage = "init";
  try {
    stage = "authenticate viewer";
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;

    stage = "parse request body";
    const body = (await readJsonBody<ScanBody>(request)) ?? {};
    const seed = typeof body.seed === "string" ? body.seed.trim().slice(0, 160) : "";
    const round =
      typeof body.round === "number" && Number.isFinite(body.round)
        ? Math.max(0, Math.min(3, Math.floor(body.round)))
        : 0;

    stage = "initialize workspace store";
    const storeLookup = apiStore();
    if ("response" in storeLookup) return storeLookup.response;
    const store = storeLookup.store;
    let project = null;
    if (typeof body.projectId === "string") {
      stage = "load ebook project";
      project = await store.getProject(auth.viewer.userId, body.projectId);
    }
    if (typeof body.projectId === "string" && !project) {
      return errorResponse("Project not found.", 404);
    }

    stage = "load search credentials";
    const searchKeys = await getSearchKeys(auth.viewer.userId);
    stage = "scan recent pain";
    const scan = await scanRecentPain(seed, searchKeys, fetch, { round });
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
  } catch (error) {
    return researchErrorResponse("research/scan", stage, error);
  }
}
