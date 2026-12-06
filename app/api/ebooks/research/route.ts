import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { sanitizeForPostgresJson } from "@/lib/json/postgresSanitize";
import { getGatewayKeys, getSearchKeys } from "@/lib/settings";
import type { ResearchIdea } from "@/lib/types";
import { logResearchFailure } from "@/lib/search/researchErrors";
import {
  auditCandidates,
  MIN_ACCEPTED_CLUSTERS,
  scanAcceptance,
  scanFailureMessage,
  scanRecentPain,
  synthesizeAuditedCandidates,
} from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ResearchBody {
  seed?: unknown;
  nicheOrSeed?: unknown;
  projectId?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const body = (await readJsonBody<ResearchBody>(request)) ?? {};
  const rawSeed =
    typeof body.seed === "string"
      ? body.seed
      : typeof body.nicheOrSeed === "string"
        ? body.nicheOrSeed
        : "";
  const seed = rawSeed.trim().slice(0, 160);
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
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
  const audits = await auditCandidates(scan, await getSearchKeys(auth.viewer.userId));
  if (audits.length < MIN_ACCEPTED_CLUSTERS) {
    return errorResponse("Marketplace audit could not verify two separate candidates.", 422);
  }

  const savedProject =
    project ?? (await store.createProject(auth.viewer.userId, { nicheQuery: seed || null }));
  let ideas: ResearchIdea[];
  try {
    ideas = await synthesizeAuditedCandidates(
      audits,
      await getGatewayKeys(auth.viewer.userId),
      savedProject.id,
      (entry) => store.logExecution(auth.viewer.userId, entry),
    );
  } catch {
    return errorResponse("AI synthesis failed — check provider receipts in Settings", 503);
  }

  const meta = {
    seed: seed || "Live trending pain discovery",
    generated_at: new Date().toISOString(),
    evidence_count: audits.reduce((sum, item) => sum + item.evidence.length, 0),
    queries_run:
      scan.queries.length + audits.reduce((sum, item) => sum + item.competitor_queries.length, 0),
    providers_used: Array.from(new Set([
      ...scan.providers_used,
      ...audits.flatMap((item) => item.marketplace_providers_used),
    ])),
    synthesis: "ai" as const,
    notes: [
      "Scores are comparative signals from dated public conversations and marketplace search samples, not sales guarantees.",
      ...(scan.auto_discovered ? ["Candidates came from recent live evidence; no evergreen seed topic was substituted."] : []),
      ...(audits.some((item) => item.audit_errors.length > 0 || item.marketplace_coverage < 4)
        ? ["Some marketplace probes failed; inspect provider receipts in Settings before treating competition scores as complete."]
        : []),
    ],
  };
  let updated;
  try {
    updated = await store.updateProject(auth.viewer.userId, savedProject.id, sanitizeForPostgresJson({
      research: { ideas, meta },
      nicheQuery: seed || savedProject.nicheQuery || "Live trending pain discovery",
      status: "researching",
    }));
  } catch (error) {
    logResearchFailure("research", "save research to ebook_projects", error);
    return errorResponse(messageOf(error) || "Could not save synthesized research.", 500);
  }
  return okResponse({ project: updated, projectId: updated.id, ideas, meta, synthesis: "ai" });
}
