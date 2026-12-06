import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { getGatewayKeys, getSearchKeys } from "@/lib/settings";
import type { ResearchIdea, ResearchPayload } from "@/lib/types";
import {
  auditCandidates,
  BLUE_OCEAN_MIN_SCORE,
  evaluateBlueOceanWinner,
  MIN_ACCEPTED_CLUSTERS,
  scanAcceptance,
  scanFailureMessage,
  scanRecentPain,
  synthesizeAuditedCandidates,
} from "@/lib/search/trendPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface AutoPickBody {
  projectId?: unknown;
  seed?: unknown;
  round?: unknown;
  minScore?: unknown;
  lock?: unknown;
  evaluateOnly?: unknown;
}

/**
 * Evaluates existing research ideas or executes a single timeout-safe Blue-Ocean
 * hunting round (0..3) and applies the strict >= 89 winner gate without inflating scores.
 */
export async function POST(request: Request) {
  let stage = "init";
  try {
    stage = "authenticate viewer";
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;

    stage = "parse request JSON";
    let parsedBody: unknown;
    try {
      parsedBody = await request.json();
    } catch {
      return errorResponse("Request body must contain valid JSON.", 400);
    }
    const body =
      parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)
        ? (parsedBody as AutoPickBody)
        : {};
    if (typeof body.projectId !== "string" || !body.projectId.trim()) {
      return errorResponse("projectId is required for Blue-Ocean auto-pick.", 400);
    }

    stage = "initialize workspace store";
    const storeLookup = apiStore();
    if ("response" in storeLookup) return storeLookup.response;
    const store = storeLookup.store;
    stage = "load ebook project";
    const project = await store.getProject(auth.viewer.userId, body.projectId);
    if (!project) return errorResponse("Project not found.", 404);

    const minScore =
      typeof body.minScore === "number" && Number.isFinite(body.minScore)
        ? Math.max(50, Math.min(99, Math.floor(body.minScore)))
        : BLUE_OCEAN_MIN_SCORE;
    const round =
      typeof body.round === "number" && Number.isFinite(body.round)
        ? Math.max(0, Math.min(3, Math.floor(body.round)))
        : 0;
    const seed =
      typeof body.seed === "string"
        ? body.seed.trim().slice(0, 160)
        : (project.nicheQuery ?? "").trim().slice(0, 160);
    const lockWinner = body.lock !== false;

    if (body.evaluateOnly === true && (project.research?.ideas.length ?? 0) > 0) {
      const existingIdeas = project.research?.ideas ?? [];
      const gate = evaluateBlueOceanWinner(existingIdeas, minScore, seed);
      let updatedProject = project;
      if (gate.passedGate && gate.winner && lockWinner) {
        stage = "save selected winner to ebook_projects";
        updatedProject = await store.updateProject(auth.viewer.userId, project.id, {
          selectedTopic: gate.winner.topic,
          targetBuyer: gate.winner.target_buyer,
          corePromise: gate.winner.core_promise,
          beforeState: gate.winner.before_state,
          afterState: gate.winner.after_state,
          status: "researching",
        });
      }
      return okResponse({
        project: updatedProject,
        ideas: existingIdeas,
        round,
        ...gate,
      });
    }

    const priorHints =
      round > 0 && project.research?.meta?.seed === (seed || "Live trending pain discovery")
        ? project.research.ideas
            .slice(0, 2)
            .map((idea) => idea.topic.split(/\s+/).slice(0, 4).join(" "))
            .filter(Boolean)
        : [];

    stage = "load search credentials";
    const searchKeys = await getSearchKeys(auth.viewer.userId);
    stage = "scan recent pain";
    const scan = await scanRecentPain(seed, searchKeys, fetch, {
      round,
      focusFinalists: true,
      priorHints,
    });
    const acceptance = scanAcceptance(scan.clusters.length);
    if (!acceptance.ok) {
      return errorResponse(scanFailureMessage(scan.diagnostics ?? []), 422, {
        scan,
        diagnostics: scan.diagnostics ?? [],
        round,
      });
    }

    stage = "audit marketplace candidates";
    const audits = await auditCandidates(scan, searchKeys);
    if (audits.length < MIN_ACCEPTED_CLUSTERS) {
      return errorResponse("Marketplace audit could not verify two separate candidates.", 422, {
        round,
      });
    }

    stage = "load AI credentials";
    const gatewayKeys = await getGatewayKeys(auth.viewer.userId);
    stage = "synthesize research";
    let newIdeas: ResearchIdea[];
    try {
      newIdeas = await synthesizeAuditedCandidates(
        audits,
        gatewayKeys,
        project.id,
        (entry) => store.logExecution(auth.viewer.userId, entry),
      );
    } catch (error) {
      const err =
        error && typeof error === "object"
          ? (error as { code?: unknown; details?: unknown; hint?: unknown })
          : null;
      console.error("[auto-pick]", { stage, err: error });
      return errorResponse(
        messageOf(error) || "AI synthesis failed — check provider receipts in Settings.",
        503,
        {
          stage,
          code: err?.code ?? null,
          details: err?.details ?? null,
          hint: err?.hint ?? null,
        },
      );
    }

    // Merge with any previously verified ideas from earlier hunt rounds in this project
    // (only when hunting the same seed) and keep only the top 6 distinct finalists
    // so we never dump 15+ bloated angles onto the research page.
    const priorIdeas =
      round > 0 && project.research?.meta?.seed === (seed || "Live trending pain discovery")
        ? project.research.ideas
        : [];
    const seenTopics = new Set(newIdeas.map((i) => i.topic.toLowerCase()));
    const combinedIdeas = [
      ...newIdeas,
      ...priorIdeas.filter((i) => !seenTopics.has(i.topic.toLowerCase())),
    ]
      .sort((a, b) => (b.blue_ocean_score ?? 0) - (a.blue_ocean_score ?? 0) || b.demand_score - a.demand_score)
      .slice(0, 6);

    const meta: ResearchPayload["meta"] = {
      seed: seed || "Live trending pain discovery",
      generated_at: new Date().toISOString(),
      evidence_count: audits.reduce((sum, item) => sum + item.evidence.length, 0),
      queries_run:
        scan.queries.length + audits.reduce((sum, item) => sum + item.competitor_queries.length, 0),
      providers_used: Array.from(
        new Set([
          ...scan.providers_used,
          ...audits.flatMap((item) => item.marketplace_providers_used),
        ]),
      ),
      synthesis: "ai",
      notes: [
        `Blue-Ocean hunter round ${round + 1}/4 · Gate >= ${minScore}.`,
        "Scores reflect verified live demand, marketplace scarcity, and micro-niche specificity — never inflated.",
      ],
    };

    const gate = evaluateBlueOceanWinner(combinedIdeas, minScore, seed);
    stage = "save research to ebook_projects";
    const updatedProject = await store.updateProject(auth.viewer.userId, project.id, {
      research: { ideas: combinedIdeas, meta },
      nicheQuery: seed || project.nicheQuery || "Live trending pain discovery",
      status: "researching",
      ...(gate.passedGate && gate.winner && lockWinner
        ? {
            selectedTopic: gate.winner.topic,
            targetBuyer: gate.winner.target_buyer,
            corePromise: gate.winner.core_promise,
            beforeState: gate.winner.before_state,
            afterState: gate.winner.after_state,
          }
        : {}),
    });

    return okResponse({
      project: updatedProject,
      ideas: combinedIdeas,
      meta,
      round,
      ...gate,
    });
  } catch (error) {
    const err =
      error && typeof error === "object"
        ? (error as { code?: unknown; details?: unknown; hint?: unknown })
        : null;
    const message = messageOf(error) || "Auto-pick research round failed.";
    console.error("[auto-pick]", { stage, err: error });
    return errorResponse(message, 500, {
      stage,
      code: err?.code ?? null,
      details: err?.details ?? null,
      hint: err?.hint ?? null,
    });
  }
}
