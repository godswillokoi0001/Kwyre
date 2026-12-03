import { apiViewer, errorResponse, okResponse, readJsonBody } from "@/lib/api";
import { getSearchKeys } from "@/lib/settings";
import { researchErrorResponse } from "@/lib/search/researchErrors";
import { auditCandidates, MIN_ACCEPTED_CLUSTERS, validateTrendScan } from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface AuditBody {
  scan?: unknown;
}

export async function POST(request: Request) {
  let stage = "init";
  try {
    stage = "authenticate viewer";
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;

    stage = "parse request body";
    const body = (await readJsonBody<AuditBody>(request)) ?? {};
    stage = "validate scan payload";
    const scan = validateTrendScan(body.scan);
    if (!scan) {
      return errorResponse("The scan payload is invalid or too old. Run the live pain scan again.", 400);
    }

    stage = "load search credentials";
    const searchKeys = await getSearchKeys(auth.viewer.userId);
    stage = "audit marketplace candidates";
    const audits = await auditCandidates(scan, searchKeys);
    if (audits.length < MIN_ACCEPTED_CLUSTERS) {
      return errorResponse("Marketplace audit could not verify two separate candidates.", 422);
    }
    if (audits.some((candidate) => candidate.marketplace_coverage === 0)) {
      return errorResponse(
        "Marketplace search failed for one or more candidates. Check search-provider receipts in Settings and retry the audit.",
        502,
      );
    }
    return okResponse({
      audits,
      rankings: audits.map(({ id, demand_score, competition_score, blue_ocean_score, saturated }) => ({
        id,
        demand_score,
        competition_score,
        blue_ocean_score,
        saturated,
      })),
    });
  } catch (error) {
    return researchErrorResponse("research/audit", stage, error);
  }
}
