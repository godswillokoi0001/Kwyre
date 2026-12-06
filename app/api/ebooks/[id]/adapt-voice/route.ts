import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { sanitizeChapterProse } from "@/lib/ebooks/sanitizeChapter";
import { GatewayUnavailableError, LLMGateway } from "@/lib/llm/gateway";
import { getGatewayKeys } from "@/lib/settings";
import type { EbookChapter, EbookProject, VerifiedSource } from "@/lib/types";
import {
  buildChapterVoicePrompt,
  buildVoiceExtractionPrompt,
  normalizeVoiceProfile,
  sanitizeAdaptedChapter,
  VOICE_SYSTEM,
  type VoiceInput,
} from "@/lib/voice/voiceProfile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Keeps each HTTP call well inside the 20 s budget even with a slow engine. */
const REQUEST_BUDGET_MS = 14_000;
const CHAPTER_CALL_TIMEOUT_MS = 10_000;
const MAX_CHAPTERS_PER_REQUEST = 3;

const ADAPT_SYSTEM = `You are a line editor applying one creator's voice to an existing paid guide chapter.
You preserve facts, structure, links, tables, and checklists exactly. You change rhythm and word choice only.
You never invent statistics, quotes, links, results, or creator achievements.
Return markdown only. No code fences, no commentary.`;

interface VoiceBody {
  handle?: unknown;
  name?: unknown;
  niche?: unknown;
  audienceNotes?: unknown;
  samples?: unknown;
  sampleText?: unknown;
  bio?: unknown;
  chapterIndex?: unknown;
  action?: unknown;
  adapt?: unknown;
  mode?: unknown;
}

function collectSamples(body: VoiceBody): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value !== "string") return;
    const clean = value.trim();
    if (clean.length < 20) return;
    out.push(clean.slice(0, 6_000));
  };

  if (Array.isArray(body.samples)) {
    for (const item of body.samples) {
      if (typeof item === "string") push(item);
      else if (item && typeof item === "object") push((item as { text?: unknown }).text);
    }
  }
  push(body.samples);
  push(body.sampleText);
  push(body.bio);
  return out.slice(0, 8);
}

function sourcesFor(project: EbookProject): VerifiedSource[] {
  const idea =
    project.research?.ideas.find((item) => item.topic === project.selectedTopic) ??
    project.research?.ideas[0];
  return idea?.verified_sources ?? [];
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);

  const body = (await readJsonBody<VoiceBody>(request)) ?? {};
  const chapters = await store.listChapters(auth.viewer.userId, id);
  const stored = await store.getVoiceProfile(auth.viewer.userId, id);
  const samples = collectSamples(body);
  const input: VoiceInput = {
    handle: typeof body.handle === "string" ? body.handle.trim().slice(0, 80) : stored?.handle ?? "",
    name: typeof body.name === "string" ? body.name.trim().slice(0, 80) : stored?.name ?? "",
    niche: typeof body.niche === "string" ? body.niche.trim().slice(0, 160) : stored?.niche ?? "",
    audienceNotes:
      typeof body.audienceNotes === "string"
        ? body.audienceNotes.trim().slice(0, 800)
        : stored?.audienceNotes ?? "",
    samples,
  };

  let gateway: LLMGateway | null = null;
  const gatewayFor = async (): Promise<LLMGateway> => {
    if (gateway) return gateway;
    gateway = new LLMGateway({
      keys: await getGatewayKeys(auth.viewer.userId),
      log: (entry) => store.logExecution(auth.viewer.userId, entry),
      maxAttempts: 3,
      attemptTimeoutMs: CHAPTER_CALL_TIMEOUT_MS,
    });
    return gateway;
  };
  const engineMissing = () =>
    errorResponse(
      "Voice work needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );

  let profile = stored;

  if (samples.length > 0) {
    const engine = await gatewayFor();
    if (!engine.configured) return engineMissing();
    try {
      const { data, result } = await engine.completeJSON<unknown>({
        taskName: "plan",
        system: VOICE_SYSTEM,
        prompt: buildVoiceExtractionPrompt(input),
        maxTokens: 1_500,
        timeoutMs: 11_000,
        projectId: project.id,
      });
      const extracted = normalizeVoiceProfile(data, input, {
        provider: result.provider,
        model: result.model,
        projectId: project.id,
      });
      extracted.adaptedChapters = stored?.adaptedChapters ?? [];
      profile = await store.saveVoiceProfile(auth.viewer.userId, extracted);
    } catch (error) {
      if (error instanceof GatewayUnavailableError) {
        return errorResponse(error.message, 503, { attempts: error.attempts });
      }
      return errorResponse(`Voice extraction failed. ${messageOf(error)}`, 502);
    }
  }

  if (!profile) {
    return errorResponse(
      "Paste at least one real caption, reel transcript, or bio so the voice profile is built from evidence.",
      400,
    );
  }

  const contentChapters = chapters
    .filter((chapter) => chapter.contentMarkdown.trim().length > 0)
    .sort((a, b) => a.chapterIndex - b.chapterIndex);
  const unadapted = contentChapters.filter(
    (chapter) => !profile?.adaptedChapters.includes(chapter.chapterIndex),
  );

  const wantsAdapt =
    body.adapt === true || body.action === "adapt" || body.chapterIndex !== undefined;
  const requestedIndex =
    typeof body.chapterIndex === "number"
      ? body.chapterIndex
      : typeof body.chapterIndex === "string" && /^\d+$/.test(body.chapterIndex)
        ? Number(body.chapterIndex)
        : null;

  let targets: EbookChapter[] = [];
  if (body.chapterIndex === "all" || body.mode === "batch") {
    targets = contentChapters;
  } else if (requestedIndex !== null) {
    targets = contentChapters.filter((chapter) => chapter.chapterIndex === requestedIndex);
    if (targets.length === 0) {
      return errorResponse("Write that chapter before adapting it to a voice.", 400);
    }
  } else if (wantsAdapt) {
    targets = unadapted.slice(0, 1);
  }

  if (!wantsAdapt) {
    return okResponse({
      profile,
      adapted: [],
      remaining: unadapted.map((chapter) => chapter.chapterIndex),
      done: unadapted.length === 0,
      provider: profile.provider,
      model: profile.model,
    });
  }

  if (targets.length === 0) {
    return okResponse({
      profile,
      adapted: [],
      remaining: [],
      done: true,
      warning:
        contentChapters.length === 0
          ? "No written chapters yet. Write a chapter first, then adapt its voice."
          : "Every written chapter already carries this voice.",
      provider: profile.provider,
      model: profile.model,
    });
  }

  const engine = await gatewayFor();
  if (!engine.configured) return engineMissing();

  const sources = sourcesFor(project);
  const startedAt = Date.now();
  const adapted: {
    chapterIndex: number;
    title: string;
    restoredCitations: number;
    chapter: EbookChapter;
  }[] = [];
  let warning: string | null = null;

  for (const chapter of targets.slice(0, MAX_CHAPTERS_PER_REQUEST)) {
    if (adapted.length > 0 && Date.now() - startedAt > REQUEST_BUDGET_MS - CHAPTER_CALL_TIMEOUT_MS) {
      break;
    }
    try {
      const result = await engine.complete({
        taskName: "write",
        system: ADAPT_SYSTEM,
        prompt: buildChapterVoicePrompt({
          profile,
          bookTitle: project.outline?.title ?? project.selectedTopic ?? "Untitled guide",
          chapterTitle: chapter.title,
          chapterIndex: chapter.chapterIndex,
          chapterCount: chapters.length,
          markdown: chapter.contentMarkdown,
          citations: chapter.citations,
          sources,
        }),
        maxTokens: 3_400,
        timeoutMs: CHAPTER_CALL_TIMEOUT_MS,
        projectId: project.id,
      });

      const clean = sanitizeAdaptedChapter(
        sanitizeChapterProse(result.text),
        sources,
        chapter.citations,
      );
      if (!clean.markdown.trim()) throw new Error("The editor returned an empty chapter.");

      const updated = await store.updateChapter(auth.viewer.userId, id, chapter.chapterIndex, {
        contentMarkdown: clean.markdown,
        citations: clean.citations,
        status: "done",
      });
      adapted.push({
        chapterIndex: chapter.chapterIndex,
        title: chapter.title,
        restoredCitations: clean.restoredCitations,
        chapter: updated,
      });
    } catch (error) {
      if (adapted.length === 0) {
        const status = error instanceof GatewayUnavailableError ? 503 : 502;
        return errorResponse(messageOf(error), status, {
          attempts: error instanceof GatewayUnavailableError ? error.attempts : undefined,
        });
      }
      warning = `Stopped at chapter ${chapter.chapterIndex}: ${messageOf(error)}`;
      break;
    }
  }

  const adaptedIndexes = Array.from(
    new Set([...(profile.adaptedChapters ?? []), ...adapted.map((item) => item.chapterIndex)]),
  ).sort((a, b) => a - b);
  profile = await store.saveVoiceProfile(auth.viewer.userId, {
    ...profile,
    adaptedChapters: adaptedIndexes,
  });

  const remaining = contentChapters
    .filter((chapter) => !adaptedIndexes.includes(chapter.chapterIndex))
    .map((chapter) => chapter.chapterIndex);

  return okResponse({
    profile,
    adapted,
    remaining,
    done: remaining.length === 0,
    warning,
    elapsedMs: Date.now() - startedAt,
  });
}
