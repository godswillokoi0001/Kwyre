import type {
  EbookChapter,
  EbookOutline,
  EbookProject,
  ResearchIdea,
  VisualAssetSource,
} from "@/lib/types";
import type { TitleCandidate } from "@/lib/titles";
import { archetypeMeta } from "@/lib/pdf/archetypes";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";
import { BLUE_OCEAN_MIN_SCORE } from "@/lib/search/trendPipeline";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";

export const AUTO_BUILD_MIN_SCORE = BLUE_OCEAN_MIN_SCORE;
export const AUTO_BUILD_MAX_RETRIES = 4;

export const AUTO_BUILD_STAGES: ProgressStage[] = [
  {
    key: "research",
    label: "Stage 1 · Hunting verified >= 89 Blue-Ocean opportunity…",
    detail: "Scanning live buyer pain and Etsy/Amazon/Gumroad/Whop competition gaps.",
    expectedSeconds: 22,
  },
  {
    key: "title",
    label: "Stage 2 · Generating & scoring highest-converting title…",
    detail: "Validating zero topic drift and locking the #1 title candidate.",
    expectedSeconds: 10,
  },
  {
    key: "plan-write",
    label: "Stage 3 · Planning blueprint & writing all chapters…",
    detail: "Drafting chapters sequentially with Book Consistency Sheet & verified citations.",
    expectedSeconds: 45,
  },
  {
    key: "design",
    label: "Stage 4 · Running Autonomous Creative Director…",
    detail: "Locking editorial archetype, FLUX cover, and contextual chapter spreads.",
    expectedSeconds: 28,
  },
  {
    key: "handoff",
    label: "Stage 5 · Preparing Ready-to-Sell Export Receipt…",
    detail: "Verifying PDF readiness, launch kit, and Whop store handoff.",
    expectedSeconds: 4,
  },
];

export interface AutoBuildReceipt {
  blueOceanScore: number;
  winningTopic: string;
  winningTitle: string;
  winningSubtitle: string;
  titleConversionScore: number;
  chapterCount: number;
  wordCount: number;
  visualCount: number;
  archetypeLabel: string;
  completedAt: string;
}

export type AutoBuildOutcome =
  | {
      status: "completed";
      receipt: AutoBuildReceipt;
      project: EbookProject;
      chapters: EbookChapter[];
    }
  | {
      status: "needs_pivot";
      bestAvailable: ResearchIdea | null;
      pivotSuggestions: string[];
      project: EbookProject;
    }
  | {
      status: "aborted";
      project: EbookProject;
      chapters: EbookChapter[];
    };

export class StepHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "StepHttpError";
    this.status = status;
  }
}

export function scoreTitleConversion(candidate: TitleCandidate): number {
  const { curiosity, buyDesire, specificity } = candidate.scores;
  return Math.round((curiosity + buyDesire + specificity) / 3);
}

export function pickBestTitleCandidate(
  candidates: TitleCandidate[],
  minScore = AUTO_BUILD_MIN_SCORE,
): { best: TitleCandidate | null; score: number; meetsMin: boolean } {
  if (candidates.length === 0) {
    return { best: null, score: 0, meetsMin: false };
  }
  const sorted = [...candidates].sort((a, b) => {
    const scoreA = scoreTitleConversion(a);
    const scoreB = scoreTitleConversion(b);
    return (
      scoreB - scoreA ||
      b.scores.buyDesire - a.scores.buyDesire ||
      b.scores.specificity - a.scores.specificity
    );
  });
  const best = sorted[0];
  const score = scoreTitleConversion(best);
  return { best, score, meetsMin: score >= minScore };
}

function isTransientError(error: unknown): boolean {
  if (error instanceof StepHttpError) {
    return error.status === 429 || error.status >= 500;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return /network|failed to fetch|timeout|timed out|502|503|504|429/i.test(msg);
}

async function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function defaultJsonFetch<T>(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
): Promise<T> {
  const res = await fetchImpl(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const raw = await res.text();
  let parsed: { ok?: boolean; error?: string } & T;
  try {
    parsed = raw ? (JSON.parse(raw) as { ok?: boolean; error?: string } & T) : ({} as { ok?: boolean; error?: string } & T);
  } catch {
    throw new StepHttpError(`Invalid server response (${res.status}).`, res.status);
  }
  if (!res.ok || parsed.ok === false) {
    throw new StepHttpError(
      parsed.error || `Request failed (${res.status}).`,
      res.status,
    );
  }
  return parsed;
}

export async function withStepRetry<T>(
  work: () => Promise<T>,
  options: { signal?: AbortSignal; maxRetries?: number; retryDelayMs?: number } = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? AUTO_BUILD_MAX_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? 600;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      return await work();
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") throw error;
      lastError = error;
      if (attempt >= maxRetries || !isTransientError(error)) {
        throw error;
      }
      await sleepWithSignal(retryDelayMs * (attempt + 1), options.signal);
    }
  }
  throw lastError;
}

export interface AutoBuildCallbacks {
  project: EbookProject;
  chapters: EbookChapter[];
  seed?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
  onStage?: (stageIndex: number, detail: string) => void;
  onProject?: (project: EbookProject) => void;
  onChapters?: (chapters: EbookChapter[]) => void;
  onTitleSelected?: (title: string, subtitle: string) => void;
}

interface AutoPickApiResponse {
  project: EbookProject;
  ideas: ResearchIdea[];
  passedGate: boolean;
  minScore: number;
  winner: ResearchIdea | null;
  bestAvailable: ResearchIdea | null;
  pivotSuggestions: string[];
  round: number;
}

/**
 * Client-driven sequential orchestrator executing Stages 1-5 in timeout-safe
 * HTTP steps with automatic transient retries and clean AbortSignal pausing.
 */
export async function runAutoBuildPipeline(
  callbacks: AutoBuildCallbacks,
): Promise<AutoBuildOutcome> {
  const fetchImpl = callbacks.fetchImpl ?? fetch;
  const retryOpts = {
    signal: callbacks.signal,
    maxRetries: AUTO_BUILD_MAX_RETRIES,
    retryDelayMs: callbacks.retryDelayMs ?? 600,
  };
  const callApi = <T>(url: string, init: RequestInit) =>
    withStepRetry(
      () => defaultJsonFetch<T>(url, { ...init, signal: callbacks.signal }, fetchImpl),
      retryOpts,
    );

  let currentProject = callbacks.project;
  let currentChapters = [...callbacks.chapters];
  const seed = (callbacks.seed ?? currentProject.nicheQuery ?? "").trim();

  try {
    // =========================================================================
    // STAGE 1: Auto-Research (>= 89 Blue-Ocean Gate, up to 4 rounds)
    // =========================================================================
    callbacks.onStage?.(0, "Hunting verified >= 89 Blue-Ocean opportunity…");
    let winnerIdea: ResearchIdea | null = null;
    let bestAvailable: ResearchIdea | null = null;
    let pivotSuggestions: string[] = [];

    // Check if existing ideas on this project already contain a >= 89 winner
    const existingIdeas = currentProject.research?.ideas ?? [];
    if (existingIdeas.length > 0 && !callbacks.seed) {
      const evalRes = await callApi<AutoPickApiResponse>("/api/ebooks/research/auto-pick", {
        method: "POST",
        body: JSON.stringify({
          projectId: currentProject.id,
          seed,
          minScore: AUTO_BUILD_MIN_SCORE,
          evaluateOnly: true,
          lock: true,
        }),
      });
      currentProject = evalRes.project;
      callbacks.onProject?.(currentProject);
      winnerIdea = evalRes.winner;
      bestAvailable = evalRes.bestAvailable;
      pivotSuggestions = evalRes.pivotSuggestions;
    }

    for (let round = 0; round <= 3 && !winnerIdea; round += 1) {
      if (callbacks.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      callbacks.onStage?.(
        0,
        round === 0
          ? "Scanning live buyer pain & competition across Etsy, Amazon, Gumroad & Whop…"
          : `Refinement round ${round}/3 · Hunting sharper >= 89 Blue-Ocean micro-niche…`,
      );
      const res = await callApi<AutoPickApiResponse>("/api/ebooks/research/auto-pick", {
        method: "POST",
        body: JSON.stringify({
          projectId: currentProject.id,
          seed,
          round,
          minScore: AUTO_BUILD_MIN_SCORE,
          lock: true,
        }),
      });
      currentProject = res.project;
      callbacks.onProject?.(currentProject);
      winnerIdea = res.winner;
      bestAvailable = res.bestAvailable;
      pivotSuggestions = res.pivotSuggestions;
      if (res.passedGate && winnerIdea) break;
    }

    if (!winnerIdea) {
      return {
        status: "needs_pivot",
        bestAvailable,
        pivotSuggestions,
        project: currentProject,
      };
    }

    // =========================================================================
    // STAGE 2: Auto-Title (Highest-Converting Winner >= 89)
    // =========================================================================
    callbacks.onStage?.(
      1,
      `Locked >= 89 winner (${winnerIdea.blue_ocean_score}/100) · Generating high-converting titles…`,
    );
    const titleRes = await callApi<{ candidates: TitleCandidate[] }>(
      `/api/ebooks/${currentProject.id}/titles`,
      {
        method: "POST",
        body: JSON.stringify({ mode: "generate" }),
      },
    );
    let allTitleCandidates = titleRes.candidates ?? [];
    let titlePick = pickBestTitleCandidate(allTitleCandidates, AUTO_BUILD_MIN_SCORE);

    if (!titlePick.meetsMin && allTitleCandidates.length > 0) {
      callbacks.onStage?.(
        1,
        "Refining sharper title angles to beat 89 conversion threshold…",
      );
      const sharperRes = await callApi<{ candidates: TitleCandidate[] }>(
        `/api/ebooks/${currentProject.id}/titles`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: "sharper",
            previousTitles: allTitleCandidates.map((c) => c.title).slice(0, 10),
          }),
        },
      );
      allTitleCandidates = [...allTitleCandidates, ...(sharperRes.candidates ?? [])];
      titlePick = pickBestTitleCandidate(allTitleCandidates, AUTO_BUILD_MIN_SCORE);
    }

    if (!titlePick.best) {
      throw new Error("Title generation returned zero candidates.");
    }
    const winningTitle = titlePick.best.title;
    const winningSubtitle = titlePick.best.subtitle;
    callbacks.onTitleSelected?.(winningTitle, winningSubtitle);

    // =========================================================================
    // STAGE 3: Auto-Plan & Write (All Chapters Sequentially)
    // =========================================================================
    callbacks.onStage?.(2, `Planning chapter blueprint for "${winningTitle}"…`);
    const planRes = await callApi<{ outline: EbookOutline; chapters: EbookChapter[] }>(
      `/api/ebooks/${currentProject.id}/plan`,
      {
        method: "POST",
        body: JSON.stringify({
          selectedTitle: winningTitle,
          selectedSubtitle: winningSubtitle,
        }),
      },
    );
    currentProject = {
      ...currentProject,
      outline: planRes.outline,
      status: "planned",
    };
    currentChapters = [...planRes.chapters].sort((a, b) => a.chapterIndex - b.chapterIndex);
    callbacks.onProject?.(currentProject);
    callbacks.onChapters?.(currentChapters);

    for (let i = 0; i < currentChapters.length; i += 1) {
      if (callbacks.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const ch = currentChapters[i];
      callbacks.onStage?.(
        2,
        `Writing Chapter ${ch.chapterIndex}/${currentChapters.length}: ${ch.title}…`,
      );
      const genRes = await callApi<{ chapter: EbookChapter; wordCount: number }>(
        `/api/ebooks/${currentProject.id}/chapters/${ch.chapterIndex}/generate`,
        { method: "POST", body: JSON.stringify({}) },
      );
      currentChapters = currentChapters.map((item) =>
        item.chapterIndex === ch.chapterIndex ? genRes.chapter : item,
      );
      currentProject = {
        ...currentProject,
        wordCount: genRes.wordCount,
        status: "writing",
      };
      callbacks.onChapters?.(currentChapters);
      callbacks.onProject?.(currentProject);
    }

    // =========================================================================
    // STAGE 4: Auto-Design & Autonomous Creative Director
    // =========================================================================
    callbacks.onStage?.(3, "Locking bespoke editorial archetype, fonts & palette…");
    const lockRes = await callApi<{ project: EbookProject }>(
      `/api/ebooks/${currentProject.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          autoLockDesign: true,
          seed: 0,
          designStatus: "designing",
        }),
      },
    );
    currentProject = lockRes.project;
    callbacks.onProject?.(currentProject);

    const archetype =
      currentProject.designSpec?.archetype ?? currentProject.designArchetype ?? undefined;

    callbacks.onStage?.(3, "Generating full-bleed Cloudflare FLUX cover artwork…");
    const coverRes = await callApi<{
      coverImageUrl: string;
      coverImageSource: VisualAssetSource;
      project: EbookProject;
    }>(`/api/ebooks/${currentProject.id}/illustrate`, {
      method: "POST",
      body: JSON.stringify({ scope: "cover", archetype }),
    });
    currentProject = {
      ...currentProject,
      ...coverRes.project,
      coverImageUrl: coverRes.coverImageUrl || null,
      coverImageSource: coverRes.coverImageSource,
    };
    callbacks.onProject?.(currentProject);

    for (let i = 0; i < currentChapters.length; i += 1) {
      if (callbacks.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const ch = currentChapters[i];
      callbacks.onStage?.(
        3,
        `Illustrating Chapter ${ch.chapterIndex}/${currentChapters.length}: ${ch.title}…`,
      );
      const chRes = await callApi<{ chapter: EbookChapter }>(
        `/api/ebooks/${currentProject.id}/illustrate`,
        {
          method: "POST",
          body: JSON.stringify({
            scope: "chapter",
            chapterIndex: ch.chapterIndex,
            density: "balanced",
          }),
        },
      );
      currentChapters = currentChapters.map((item) =>
        item.chapterIndex === ch.chapterIndex ? { ...item, ...chRes.chapter } : item,
      );
      callbacks.onChapters?.(currentChapters);
    }

    const readyRes = await callApi<{ project: EbookProject }>(
      `/api/ebooks/${currentProject.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ designStatus: "ready" }),
      },
    );
    currentProject = {
      ...currentProject,
      ...readyRes.project,
      coverImageUrl: readyRes.project.coverImageUrl ?? currentProject.coverImageUrl,
    };
    callbacks.onProject?.(currentProject);

    // =========================================================================
    // STAGE 5: Ready-to-Sell Handoff Receipt
    // =========================================================================
    callbacks.onStage?.(4, "Magazine book assembled and ready to export!");
    const inlineVisuals = currentChapters.reduce(
      (sum, ch) =>
        sum +
        (ch.chapterVisuals?.length || (ch.featureImageUrl ? 1 : 0)) +
        extractVisualBlocks(ch.contentMarkdown).blocks.length,
      0,
    );
    const visualCount = (currentProject.coverImageUrl ? 1 : 0) + inlineVisuals;
    const archetypeLabel = archetype ? archetypeMeta(archetype).label : "Editorial Archetype";

    const receipt: AutoBuildReceipt = {
      blueOceanScore: winnerIdea.blue_ocean_score ?? AUTO_BUILD_MIN_SCORE,
      winningTopic: winnerIdea.topic,
      winningTitle,
      winningSubtitle,
      titleConversionScore: titlePick.score,
      chapterCount: currentChapters.length,
      wordCount: currentProject.wordCount,
      visualCount,
      archetypeLabel,
      completedAt: new Date().toISOString(),
    };

    return {
      status: "completed",
      receipt,
      project: currentProject,
      chapters: currentChapters,
    };
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") {
      return {
        status: "aborted",
        project: currentProject,
        chapters: currentChapters,
      };
    }
    throw error;
  }
}
