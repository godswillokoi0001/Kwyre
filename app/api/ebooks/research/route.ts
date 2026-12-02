import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { LLMGateway } from "@/lib/llm/gateway";
import {
  buildEvidenceDigest,
  buildResearchMeta,
  collectEvidence,
  DEFAULT_DISCOVERY_SEEDS,
  ensureFourIdeas,
  validateResearchIdeas,
} from "@/lib/search/marketResearch";
import { getGatewayKeys, getSearchKeys } from "@/lib/settings";
import { getStore } from "@/lib/store";
import type { ResearchIdea } from "@/lib/types";
import { RESEARCH_SYSTEM, buildResearchPrompt } from "@/lib/prompts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ResearchBody {
  seed?: unknown;
  nicheOrSeed?: unknown;
  projectId?: unknown;
}

function pickDiscoverySeed(): string {
  const day = Math.floor(Date.now() / 86_400_000);
  return DEFAULT_DISCOVERY_SEEDS[day % DEFAULT_DISCOVERY_SEEDS.length];
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { viewer } = auth;
  const store = getStore();

  const body = (await readJsonBody<ResearchBody>(request)) ?? {};
  const rawSeed =
    typeof body.seed === "string"
      ? body.seed
      : typeof body.nicheOrSeed === "string"
        ? body.nicheOrSeed
        : "";
  const requestedSeed = rawSeed.trim().slice(0, 160);
  const autoDiscovered = !requestedSeed;
  const seed = requestedSeed || pickDiscoverySeed();

  let project =
    typeof body.projectId === "string"
      ? await store.getProject(viewer.userId, body.projectId)
      : null;
  if (!project) project = await store.createProject(viewer.userId, { nicheQuery: seed });

  const searchKeys = await getSearchKeys(viewer.userId);
  const evidence = await collectEvidence(seed, searchKeys);

  if (evidence.items.length === 0) {
    return errorResponse(
      "Live search returned nothing to verify. Try a more specific niche, or add a free search key in Settings for a richer index.",
      422,
      { queries: evidence.queries, errors: evidence.errors },
    );
  }

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(viewer.userId),
    log: (entry) => store.logExecution(viewer.userId, entry),
    maxAttempts: 4,
  });

  let ideas: ResearchIdea[] = [];
  let synthesis: "ai" | "evidence" = "evidence";
  const notes: string[] = [];
  if (autoDiscovered) notes.push(`Auto-discovered evergreen niche: ${seed}.`);

  if (gateway.configured) {
    try {
      const { data } = await gateway.completeJSON<{ ideas?: unknown }>({
        taskName: "research",
        system: RESEARCH_SYSTEM,
        prompt: buildResearchPrompt(seed, buildEvidenceDigest(evidence)),
        maxTokens: 4_500,
        projectId: project.id,
      });
      ideas = validateResearchIdeas(data?.ideas, evidence);
      if (ideas.length > 0) synthesis = "ai";
      else notes.push("AI returned no verifiable angle; ideas were built from live evidence instead.");
    } catch (error) {
      notes.push(`AI synthesis unavailable: ${messageOf(error).slice(0, 240)}`);
    }
  } else {
    notes.push("No AI key saved yet, so angles were built directly from live evidence.");
  }

  ideas = ensureFourIdeas(ideas, seed, evidence);

  if (ideas.length === 0) {
    return errorResponse(
      "Evidence arrived but no usable angle could be built. Try a narrower niche.",
      422,
    );
  }

  const meta = buildResearchMeta(seed, evidence, synthesis, notes);
  const updated = await store.updateProject(viewer.userId, project.id, {
    research: { ideas, meta },
    nicheQuery: seed,
    status: "researching",
  });

  return okResponse({
    projectId: updated.id,
    ideas,
    meta,
    storeMode: store.mode,
    synthesis,
    keylessSearch: evidence.providersUsed,
  });
}
