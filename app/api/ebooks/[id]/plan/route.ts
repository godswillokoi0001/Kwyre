import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { checkTopicDrift } from "@/lib/ebooks/topicGuard";
import {
  GatewayFormatError,
  GatewayRefusalError,
  GatewayUnavailableError,
  LLMGateway,
} from "@/lib/llm/gateway";
import { PLAN_SYSTEM, buildPlanPrompt } from "@/lib/prompts";
import { getGatewayKeys } from "@/lib/settings";
import type { ChapterSeed } from "@/lib/store/types";
import type { EbookOutline, OutlineChapter, ResearchIdea } from "@/lib/types";
import { truncate } from "@/lib/text";
import { validateSelectedSubtitle, validateSelectedTitle } from "@/lib/titles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function strings(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => truncate(item.trim(), 240))
    .slice(0, limit);
}

function normalizeOutline(raw: unknown, idea: ResearchIdea): EbookOutline {
  const record = (raw ?? {}) as Record<string, unknown>;
  const rawChapters = Array.isArray(record.chapters) ? record.chapters : [];
  if (rawChapters.length < 8 || rawChapters.length > 10) {
    throw new Error(
      `The planner returned ${rawChapters.length} chapters; exactly 8-10 are required. Retry to get a complete blueprint.`,
    );
  }

  const chapters: OutlineChapter[] = rawChapters.slice(0, 10).map((entry, position) => {
    const chapter = (entry ?? {}) as Record<string, unknown>;
    const summary = truncate(String(chapter.summary ?? "").trim(), 320);
    return {
      index: position + 1,
      title: truncate(String(chapter.title ?? "").trim() || `Chapter ${position + 1}`, 120),
      summary: summary || "A concrete mechanism the reader can execute today.",
      key_takeaways: strings(chapter.key_takeaways, 4),
      action_checklist: strings(chapter.action_checklist, 6),
    };
  });

  return {
    title: truncate(String(record.title ?? "").trim() || idea.topic, 120),
    subtitle: truncate(
      String(record.subtitle ?? "").trim() || idea.core_promise || idea.topic,
      180,
    ),
    target_buyer: truncate(String(record.target_buyer ?? "").trim() || idea.target_buyer, 280),
    core_promise: truncate(String(record.core_promise ?? "").trim() || idea.core_promise, 280),
    chapters,
    bonus: truncate(String(record.bonus ?? "").trim(), 240),
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const body = (await readJsonBody<{ selectedTitle?: unknown; selectedSubtitle?: unknown }>(request)) ?? {};
  let selectedTitle: string | null = null;
  let selectedSubtitle: string | null = null;
  if (
    (body.selectedTitle === undefined) !==
    (body.selectedSubtitle === undefined)
  ) {
    return errorResponse("Choose both a title and subtitle in the Title Lab.", 400);
  }
  if (body.selectedTitle !== undefined) {
    selectedTitle = validateSelectedTitle(body.selectedTitle);
    if (!selectedTitle) return errorResponse("Enter a specific title between 3 and 120 characters.", 400);
  }
  if (body.selectedSubtitle !== undefined) {
    selectedSubtitle = validateSelectedSubtitle(body.selectedSubtitle);
    if (!selectedSubtitle) return errorResponse("Enter a specific subtitle between 5 and 180 characters.", 400);
  }
  const { id } = await context.params;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  if (!project.selectedTopic) {
    return errorResponse("Choose a research angle before planning the outline.", 400);
  }

  const idea = project.research?.ideas.find((item) => item.topic === project.selectedTopic);
  if (!idea) {
    return errorResponse("The selected research angle is unavailable for this project.", 400);
  }

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 4,
  });
  if (!gateway.configured) {
    return errorResponse(
      "Writing needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );
  }

  let outline: EbookOutline;
  try {
    const { data } = await gateway.completeJSON<EbookOutline>({
      taskName: "plan",
      system: PLAN_SYSTEM,
      prompt: `${buildPlanPrompt({ idea, sources: idea.verified_sources })}${
        selectedTitle
          ? `\n\nTITLE LAB SELECTION (use this exact title and subtitle):\nTitle: ${selectedTitle}\nSubtitle: ${selectedSubtitle ?? idea.core_promise}`
          : ""
      }`,
      maxTokens: 4_200,
      maxJsonProviderAttempts: 3,
      validateJSON: (raw) => {
        const parsed = normalizeOutline(raw, idea);
        if (selectedTitle) parsed.title = selectedTitle;
        if (selectedSubtitle) parsed.subtitle = selectedSubtitle;
        const drift = checkTopicDrift({
          expectedTopic: project.selectedTopic ?? idea.topic,
          nicheSeed: project.nicheQuery,
          targetBuyer: idea.target_buyer,
          generatedText: [
            parsed.title,
            parsed.subtitle,
            ...parsed.chapters.map((ch) => `${ch.title} ${ch.summary}`),
          ].join(" "),
          candidateTitles: [parsed.title],
        });
        if (drift.drifted) {
          throw new Error(drift.reason);
        }
        return parsed;
      },
      projectId: project.id,
    });
    outline = data;
  } catch (error) {
    if (error instanceof GatewayRefusalError) {
      return errorResponse(error.message, 422, { refused: true, attempts: error.attempts });
    }
    if (error instanceof GatewayUnavailableError) {
      return errorResponse(error.message, 503, { attempts: error.attempts });
    }
    if (error instanceof GatewayFormatError) {
      return errorResponse(
        `The planner drifted or returned malformed JSON across providers. ${error.message}`,
        422,
      );
    }
    return errorResponse(messageOf(error), 422);
  }

  const seeds: ChapterSeed[] = outline.chapters.map((chapter) => ({
    chapterIndex: chapter.index,
    title: chapter.title,
    summary: chapter.summary,
    keyTakeaways: chapter.key_takeaways,
    actionChecklist: chapter.action_checklist,
  }));

  await store.updateProject(auth.viewer.userId, id, {
    outline,
    status: "planned",
    targetBuyer: project.targetBuyer || outline.target_buyer,
    corePromise: project.corePromise || outline.core_promise,
  });
  const chapters = await store.replaceChapters(auth.viewer.userId, id, seeds);

  return okResponse({ outline, chapters });
}
