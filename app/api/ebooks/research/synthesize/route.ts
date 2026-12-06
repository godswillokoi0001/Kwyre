import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { sanitizeForPostgresJson } from "@/lib/json/postgresSanitize";
import { getGatewayKeys } from "@/lib/settings";
import type { ResearchIdea } from "@/lib/types";
import { researchErrorResponse } from "@/lib/search/researchErrors";
import {
  synthesizeAuditedCandidates,
  validateAudits,
  validateTrendScan,
} from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface SynthesizeBody {
  projectId?: unknown;
  scan?: unknown;
  audits?: unknown;
}

export async function POST(request: Request) {
  let stage = "init";
  try {
    stage = "authenticate viewer";
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;

    stage = "parse request body";
    const body = (await readJsonBody<SynthesizeBody>(request)) ?? {};
    if (typeof body.projectId !== "string") {
      return errorResponse("A project is required to save synthesized research.", 400);
    }

    stage = "initialize workspace store";
    const storeLookup = apiStore();
    if ("response" in storeLookup) return storeLookup.response;
    const store = storeLookup.store;
    stage = "load ebook project";
    const project = await store.getProject(auth.viewer.userId, body.projectId);
    if (!project) return errorResponse("Project not found.", 404);

    stage = "validate scan and audits";
    const scan = validateTrendScan(body.scan);
    if (!scan) {
      return errorResponse("The recent pain scan is invalid or too old. Run the scan again.", 400);
    }
    const audits = validateAudits(scan, body.audits);
    if (!audits) {
      return errorResponse("The candidate audit is incomplete or invalid. Run the marketplace audit again.", 400);
    }

    stage = "load AI credentials";
    const gatewayKeys = await getGatewayKeys(auth.viewer.userId);
    stage = "synthesize research";
    let ideas: ResearchIdea[];
    try {
      ideas = await synthesizeAuditedCandidates(
        audits,
        gatewayKeys,
        project.id,
        (entry) => store.logExecution(auth.viewer.userId, entry),
      );
    } catch (error) {
      return researchErrorResponse("research/synthesize", stage, error, 503);
    }

    const generatedAt = new Date().toISOString();
    const providers = Array.from(new Set([
      ...scan.providers_used,
      ...audits.flatMap((item) => item.marketplace_providers_used),
    ]));
    const meta = {
      seed: scan.seed || "Live trending pain discovery",
      generated_at: generatedAt,
      evidence_count: audits.reduce((sum, item) => sum + item.evidence.length, 0),
      queries_run:
        scan.queries.length + audits.reduce((sum, item) => sum + item.competitor_queries.length, 0),
      providers_used: providers,
      synthesis: "ai" as const,
      notes: [
        "Scores are comparative signals from dated public conversations and marketplace search samples, not sales guarantees.",
        ...(scan.auto_discovered ? ["Candidates came from recent live evidence; no evergreen seed topic was substituted."] : []),
        ...(audits.some((item) => item.audit_errors.length > 0 || item.marketplace_coverage < 4)
          ? ["Some marketplace probes failed; inspect provider receipts in Settings before treating competition scores as complete."]
          : []),
      ],
    };

    stage = "save research to ebook_projects";
    const updated = await store.updateProject(auth.viewer.userId, project.id, sanitizeForPostgresJson({
      research: { ideas, meta },
      nicheQuery: scan.seed || project.nicheQuery || "Live trending pain discovery",
      status: "researching",
    }));
    return okResponse({ project: updated, ideas, meta, synthesis: "ai" });
  } catch (error) {
    return researchErrorResponse("research/synthesize", stage, error);
  }
}
