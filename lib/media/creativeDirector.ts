import crypto from "node:crypto";
import { buildCoverArtPrompt, type CoverResult } from "@/lib/cover/cover";
import { isCoverLayoutId, type CoverLayoutId } from "@/lib/cover/layouts";
import type { LLMGateway } from "@/lib/llm/gateway";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { sanitizeImageSrc } from "@/lib/pdf/markdown";
import {
  extractVisualBlocks,
  MAX_VISUAL_BLOCKS_PER_CHAPTER,
  validateVisualBlock,
  type VisualBlock,
} from "@/lib/pdf/visualBlocks";
import type {
  ArtDirection,
  ChapterVisualItem,
  EbookChapter,
  EbookProject,
  EditorialArchetypeId,
  ThemeId,
  VisualAssetSource,
} from "@/lib/types";
import { isEditorialArchetypeId } from "@/lib/types";
import { designSpecToArtDirection, selectArchetypeForTopic } from "@/lib/pdf/archetypes";
import {
  cleanImagePrompt,
  CLOUDFLARE_FLUX_MODEL,
  compressImageDataUri,
  compressImageToPreset,
  imageContentHash,
  type ImagePoolCredentials,
  requestCloudflareFluxImage,
  requestPixabayImage,
  requestPollinationsImage,
  requestUnsplashImage,
} from "./imagePool";
import {
  acceptImage,
  buildImageContext,
  evaluateStockQuery,
  refineStockQuery,
  type ImagePurpose,
  type ImageRelevanceContext,
  type ImageVerifier,
} from "./relevance";

export const runtime = "nodejs";

export type VisualDensity = "balanced" | "rich";

export interface PlannedImageSlot {
  afterHeadingIndex: number;
  sourceIntent: "ai_illustration" | "real_photo";
  prompt: string;
  stockQuery: string;
  caption: string;
}

export interface PlannedChapterVisuals {
  slots: PlannedImageSlot[];
  blocks: VisualBlock[];
  plannedBy: "llm" | "deterministic";
}

export interface ProviderDiagnostic {
  code: "ok" | "auth_error" | "quota_exceeded" | "no_key" | "partial";
  message: string;
}

export interface IllustrateCoverOutput {
  coverImageUrl: string;
  coverImageSource: VisualAssetSource;
  coverImagePrompt: string;
  diagnostic: ProviderDiagnostic;
}

export interface IllustrateChapterOutput {
  chapterVisuals: ChapterVisualItem[];
  heroImageUrl: string | null;
  heroImageSource: VisualAssetSource | null;
  contentMarkdown: string;
  counts: {
    totalVisuals: number;
    images: number;
    fluxIllustrations: number;
    realPhotos: number;
    visualBlocks: number;
  };
  diagnostic: ProviderDiagnostic;
}

function targetImageCount(density: VisualDensity): number {
  return density === "rich" ? 3 : 2;
}

function targetBlockCount(density: VisualDensity): number {
  return density === "rich" ? Math.min(2, MAX_VISUAL_BLOCKS_PER_CHAPTER) : 1;
}

function artStylePromptSuffix(art: ArtDirection): string {
  const bible = (art.visualStyleBible ?? "").trim();
  return [
    // Every image in the book inherits the one locked visual style bible first.
    ...(bible ? [`book art bible: ${bible}`] : []),
    `editorial art style for ${art.topic} with palette tones ${art.palette.paper}, ${art.palette.accent}, ${art.palette.ink}`,
    art.note ? `atmosphere: ${art.note}` : "atmosphere: warm magazine editorial",
    "crisp magazine framing, natural lighting, high visual depth",
    "strictly zero embedded text, zero letters, zero words, zero numbers, zero logos, zero watermarks",
  ].join(", ");
}

function extractChapterHeadings(markdown: string): { heading: string; excerpt: string }[] {
  const lines = (markdown ?? "").replace(/\r\n/g, "\n").split("\n");
  const sections: { heading: string; excerpt: string }[] = [];
  let currentHeading = "Introduction";
  let currentBody: string[] = [];

  for (const line of lines) {
    const match = line.match(/^#{2,3}\s+(.+)$/);
    if (match) {
      sections.push({
        heading: currentHeading,
        excerpt: currentBody.join(" ").replace(/\s+/g, " ").trim().slice(0, 220),
      });
      currentHeading = match[1].replace(/\*\*/g, "").trim();
      currentBody = [];
    } else if (line.trim() && !line.trim().startsWith("```")) {
      currentBody.push(line.trim());
    }
  }
  sections.push({
    heading: currentHeading,
    excerpt: currentBody.join(" ").replace(/\s+/g, " ").trim().slice(0, 220),
  });
  return sections;
}

function classifyProviderFailure(errors: string[]): ProviderDiagnostic {
  const joined = errors.join(" | ");
  if (/\b401\b|\b403\b|permission|Unauthorized|authentication/i.test(joined)) {
    return {
      code: "auth_error",
      message:
        "Cloudflare Workers AI rejected the token (401/403). Grant Workers AI: Edit for your exact Account ID in Settings → Media & PDF.",
    };
  }
  if (/\b429\b|quota|neuron|rate limit/i.test(joined)) {
    return {
      code: "quota_exceeded",
      message:
        "Cloudflare Workers AI hit its daily free Neuron cap (429). Remaining visuals used commercial-free Pixabay/Unsplash fallbacks.",
    };
  }
  if (errors.length > 0) {
    return {
      code: "partial",
      message: errors[0],
    };
  }
  return { code: "ok", message: "All visuals generated cleanly." };
}

function normalizePlannedIntent(
  raw: unknown,
  index: number,
  maxRealPhotos: number,
  currentRealPhotos: number,
): "ai_illustration" | "real_photo" {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    (val === "real_photo" || val === "photo") &&
    currentRealPhotos < maxRealPhotos &&
    index > 0
  ) {
    return "real_photo";
  }
  return "ai_illustration";
}

function looksConcreteRealWorldTopic(text: string): boolean {
  return /\b(desk|workspace|kitchen|meal|coffee|studio|camera|notebook|office|workout|gym|garden|home|tools|setup|team|meeting|recipe|food|cash|invoice|ledger|budget|client)\b/i.test(
    text,
  );
}

/**
 * Domain words that raise a query above a generic object list. They are only
 * appended when the section itself already names a concrete subject, so a
 * chapter about sleep can never fall back to "office desk" photography.
 */
const DOMAIN_STOCK_ANCHORS: { pattern: RegExp; anchor: string }[] = [
  { pattern: /\b(cash|invoice|finance|pricing|profit|tax|bookkeep|retainer|budget|revenue|bank|money)\b/, anchor: "ledger finance" },
  { pattern: /\b(creator|youtube|tiktok|instagram|newsletter|podcast|writing|content|studio|media)\b/, anchor: "studio production" },
  { pattern: /\b(food|recipe|cook|bak|sourdough|coffee|kitchen|meal|ferment)\b/, anchor: "kitchen craft" },
  { pattern: /\b(fitness|workout|strength|gym|training|run|mobility|posture)\b/, anchor: "training" },
  { pattern: /\b(sleep|insomnia|rest|circadian|melatonin|wellness|meditation)\b/, anchor: "rest recovery" },
  { pattern: /\b(accessib|screenread|braille|contrast|typograph)\b/, anchor: "typography accessibility" },
  { pattern: /\b(server|database|api|terminal|compiler|network|security|code|programming)\b/, anchor: "engineering systems" },
];

function domainAnchorFor(text: string): string {
  const clean = (text ?? "").toLowerCase();
  return DOMAIN_STOCK_ANCHORS.find((entry) => entry.pattern.test(clean))?.anchor ?? "";
}

/**
 * Objects that make every book look auto-assembled when they become the default
 * stock subject. They are only used when a section offers nothing subject-specific.
 */
const GENERIC_SUBJECT_WORDS = new Set([
  "desk", "desks", "laptop", "laptops", "coffee", "cup", "cups", "notebook", "notebooks",
  "stationery", "pen", "pens", "table", "tables", "plant", "plants", "interior",
  "office", "workspace", "books", "book", "paper", "papers", "ceramic", "ceramics",
  "decorative", "still", "life", "staged", "minimalist", "modern", "clean", "quiet",
]);

const FOCUS_STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "our", "how",
  "why", "what", "when", "where", "who", "which", "about", "into", "before", "after",
  "first", "next", "then", "than", "more", "less", "every", "each", "chapter",
  "section", "step", "steps", "part", "using", "use", "used", "make", "makes",
  "made", "will", "have", "has", "are", "was", "were", "can", "not", "one", "two",
  "three", "get", "gets", "set", "sets", "start", "starts", "build", "builds",
]);

/** Pulls 1-3 concrete, non-generic subjects out of a section heading/excerpt. */
function focusSubjectWords(text: string): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const token of (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)) {
    if (token.length < 4 || FOCUS_STOP_WORDS.has(token) || GENERIC_SUBJECT_WORDS.has(token)) continue;
    if (/^\d+$/.test(token) || seen.has(token)) continue;
    seen.add(token);
    words.push(token);
    if (words.length >= 3) break;
  }
  return words;
}

/**
 * Generates photographic search keywords strictly from the section's own
 * subject. Returns an empty string when the section offers no concrete subject:
 * the caller then renders a typographic layout instead of requesting generic
 * desk/laptop/coffee photography.
 */
export function buildCleanStockPhotoQuery(
  nicheContext: string,
  _chapterIndex = 0,
  _slotIndex = 0,
  focusText = "",
): string {
  const subject = focusSubjectWords(focusText);
  if (subject.length < 2) return "";
  // Rotate deterministically so neighbouring slots do not request the same
  // photo, without ever falling back to a generic object list.
  const offset = Math.abs(_chapterIndex * 3 + _slotIndex) % subject.length;
  const ordered = [...subject.slice(offset), ...subject.slice(0, offset)].slice(0, 3);
  const anchor = domainAnchorFor(`${focusText} ${nicheContext}`);
  return cleanImagePrompt([...ordered, anchor].filter(Boolean).join(" "), 90);
}

/** Context used for every image decision in a chapter. */
function slotRelevanceContext(input: {
  project: EbookProject;
  chapter: EbookChapter;
  slot: PlannedImageSlot;
  heading: string;
  excerpt: string;
  purpose: ImagePurpose;
}): ImageRelevanceContext {
  return buildImageContext({
    subject:
      input.project.selectedTopic ||
      input.project.outline?.title ||
      input.project.nicheQuery ||
      input.chapter.title,
    niche: input.project.nicheQuery,
    audience: input.project.targetBuyer,
    chapterTitle: input.chapter.title,
    heading: input.heading,
    excerpt: input.excerpt || input.chapter.summary,
    purpose: input.purpose,
  });
}

interface StockAttempt {
  dataUrl: string | null;
  source: "pixabay" | "unsplash" | null;
  assetKey?: string;
  attribution: string | null;
  reason: string;
}

/**
 * Stock photo attempt with relevance gates around it.
 *
 * 1. The planned/metadata query is validated against the section context.
 * 2. A rejected query is rebuilt from the section's subject words; if the
 *    section has no subject, no stock request is made at all.
 * 3. The returned provider metadata is checked; a mismatch triggers exactly one
 *    retry with a more specific query.
 */
async function attemptStockPhoto(input: {
  credentials: ImagePoolCredentials;
  rawQuery: string;
  context: ImageRelevanceContext;
  orientation: "horizontal" | "vertical";
  excludeAssetKeys?: Set<string>;
  verifier?: ImageVerifier | null;
  fetchImpl?: typeof fetch;
}): Promise<StockAttempt> {
  const first = refineStockQuery(input.rawQuery, input.context, 0);
  if (!first.query) {
    return {
      dataUrl: null,
      source: null,
      attribution: null,
      reason: first.reason,
    };
  }

  const run = async (query: string): Promise<StockAttempt> => {
    if (input.credentials.pixabay?.trim()) {
      const px = await requestPixabayImage({
        apiKey: input.credentials.pixabay,
        query,
        imageType: "photo",
        orientation: input.orientation,
        editorsChoiceFirst: true,
        excludeAssetKeys: input.excludeAssetKeys,
        fetchImpl: input.fetchImpl,
      });
      if (px.imageUrl) {
        const acceptance = await acceptImage({
          dataUrl: px.imageUrl,
          query,
          context: input.context,
          metadata: px.metadata,
          verifier: input.verifier,
        });
        if (acceptance.accepted) {
          return {
            dataUrl: px.imageUrl,
            source: "pixabay",
            assetKey: px.assetKey,
            attribution: px.note ?? null,
            reason: acceptance.reason,
          };
        }
        if (px.error) return { dataUrl: null, source: null, attribution: null, reason: acceptance.reason };
        return { dataUrl: null, source: null, attribution: null, reason: acceptance.reason };
      }
    }

    if (input.credentials.unsplash?.trim()) {
      const un = await requestUnsplashImage({
        apiKey: input.credentials.unsplash,
        query,
        orientation: input.orientation === "vertical" ? "portrait" : "landscape",
        excludeAssetKeys: input.excludeAssetKeys,
        fetchImpl: input.fetchImpl,
      });
      if (un.imageUrl) {
        const acceptance = await acceptImage({
          dataUrl: un.imageUrl,
          query,
          context: input.context,
          metadata: un.metadata,
          verifier: input.verifier,
        });
        if (acceptance.accepted) {
          return {
            dataUrl: un.imageUrl,
            source: "unsplash",
            assetKey: un.assetKey,
            attribution: un.colophonCredit ?? un.note ?? null,
            reason: acceptance.reason,
          };
        }
        return { dataUrl: null, source: null, attribution: null, reason: acceptance.reason };
      }
    }

    return { dataUrl: null, source: null, attribution: null, reason: "No stock provider returned a usable photo." };
  };

  const firstAttempt = await run(first.query);
  if (firstAttempt.dataUrl) return firstAttempt;

  const second = refineStockQuery(first.query, input.context, 1);
  if (second.query && second.query !== first.query) {
    const retried = await run(second.query);
    if (retried.dataUrl) return retried;
  }
  return firstAttempt;
}

function buildCleanEditorialCaption(
  heading: string,
  excerpt: string,
  chapterTitle: string,
): string {
  const cleanExcerpt = (excerpt ?? "")
    .replace(/\[[^\]]+\]\([^)]+\)/g, "")
    .replace(/[`*_#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const firstSentence = cleanExcerpt.split(/[.!?]/)[0]?.trim() ?? "";
  const words = firstSentence.split(/\s+/).filter(Boolean);
  if (words.length >= 6 && words.length <= 12) {
    return words.join(" ");
  }
  const source = heading && heading !== "Introduction" ? heading : chapterTitle;
  const cleanSource = source.replace(/^Chapter\s+\d+\s*[:.-]?\s*/i, "").trim();
  if (words.length > 12) {
    return `${words.slice(0, 9).join(" ")}…`.replace(/…$/, "");
  }
  return cleanImagePrompt(`Applied workflow view: ${cleanSource}`, 95);
}

export function collectUsedBookImageHashes(
  project: EbookProject,
  chapters: EbookChapter[],
  excludeChapterIndex?: number,
): Set<string> {
  const hashes = new Set<string>();
  const add = (src: string | null | undefined) => {
    const clean = (src ?? "").trim();
    if (!clean) return;
    hashes.add(imageContentHash(clean));
  };
  add(project.coverImageUrl);
  for (const ch of chapters) {
    if (excludeChapterIndex !== undefined && ch.chapterIndex === excludeChapterIndex) continue;
    add(ch.heroImageUrl);
    add(ch.featureImageUrl);
    for (const v of ch.chapterVisuals ?? []) add(v.dataUrl);
  }
  return hashes;
}

export function buildDeterministicChapterPlan(input: {
  project: EbookProject;
  chapter: EbookChapter;
  density: VisualDensity;
  artDirection: ArtDirection;
}): PlannedChapterVisuals {
  const { chapter, density, project, artDirection } = input;
  const cleanMd = extractVisualBlocks(chapter.contentMarkdown).markdown;
  const sections = extractChapterHeadings(cleanMd);
  const count = targetImageCount(density);
  const maxSectionIdx = Math.max(0, sections.length - 1);

  const candidateIndices: number[] = [];
  if (count === 2) {
    candidateIndices.push(0);
    candidateIndices.push(maxSectionIdx >= 2 ? 2 : Math.min(1, maxSectionIdx));
  } else {
    candidateIndices.push(0);
    candidateIndices.push(Math.min(1, maxSectionIdx));
    candidateIndices.push(maxSectionIdx >= 3 ? 3 : Math.min(2, maxSectionIdx));
  }

  const usedIndices = new Set<number>();
  const slots: PlannedImageSlot[] = [];
  let realPhotoCount = 0;
  const styleSuffix = artStylePromptSuffix(artDirection);
  const nicheDomain =
    project.nicheQuery || project.selectedTopic || project.outline?.title || chapter.title;

  for (let i = 0; i < count; i += 1) {
    let idx = candidateIndices[i] ?? Math.min(i, maxSectionIdx);
    while (usedIndices.has(idx) && idx < maxSectionIdx + 2) idx += 1;
    usedIndices.add(idx);

    const section = sections[Math.min(idx, sections.length - 1)] ?? {
      heading: chapter.title,
      excerpt: chapter.summary,
    };
    const contextText = `${section.heading} ${section.excerpt} ${project.selectedTopic ?? ""}`;
    const wantRealPhoto =
      i === count - 1 && realPhotoCount === 0 && looksConcreteRealWorldTopic(contextText);
    if (wantRealPhoto) realPhotoCount += 1;

    const subject =
      section.heading !== "Introduction"
        ? `${section.heading} — ${project.selectedTopic ?? project.nicheQuery ?? chapter.title}`
        : `${chapter.title} — ${chapter.summary || project.corePromise || project.selectedTopic || ""}`;

    slots.push({
      afterHeadingIndex: idx,
      sourceIntent: wantRealPhoto ? "real_photo" : "ai_illustration",
      prompt: cleanImagePrompt(
        wantRealPhoto
          ? `Editorial candid photograph capturing ${subject}, ${styleSuffix}`
          : `Editorial bespoke illustration depicting the core concept of ${subject}, ${styleSuffix}`,
      ),
      stockQuery: buildCleanStockPhotoQuery(
        nicheDomain,
        chapter.chapterIndex,
        i,
        `${section.heading} ${section.excerpt}`,
      ),
      caption: buildCleanEditorialCaption(section.heading, section.excerpt, chapter.title),
    });
  }

  const blocks: VisualBlock[] = [];
  const wantedBlocks = targetBlockCount(density);
  const existingBlocks = extractVisualBlocks(chapter.contentMarkdown).blocks;

  if (existingBlocks.length < wantedBlocks) {
    const checklistSteps = (chapter.actionChecklist ?? []).slice(0, 4).map((step, idx) => ({
      label: `Step ${idx + 1}`,
      detail: cleanImagePrompt(step, 260),
    }));
    if (checklistSteps.length >= 2) {
      const stepBlock = validateVisualBlock({
        kind: "step_flow",
        title: cleanImagePrompt(`How ${chapter.title} runs`, 74),
        steps: checklistSteps,
      });
      if (stepBlock) blocks.push(stepBlock);
    }

    if (blocks.length + existingBlocks.length < wantedBlocks && (chapter.keyTakeaways ?? []).length >= 2) {
      const takeaways = chapter.keyTakeaways.slice(0, 3);
      const statBlock = validateVisualBlock({
        kind: "stat_grid",
        title: cleanImagePrompt(`Anchors for ${chapter.title}`, 74),
        stats: takeaways.map((item, idx) => ({
          value: `0${idx + 1}`,
          label: cleanImagePrompt(item, 150),
        })),
      });
      if (statBlock) blocks.push(statBlock);
    }

    // Contextual rotation: quote, script, matrix or pro-rule modules only when
    // the chapter actually supplies the material for them.
    if (blocks.length + existingBlocks.length < wantedBlocks) {
      const quoteSource = (chapter.keyTakeaways ?? [])[0] || chapter.summary;
      const quoteBlock = validateVisualBlock({
        kind: "pull_quote",
        title: cleanImagePrompt(`From ${chapter.title}`, 74),
        quote: cleanImagePrompt(quoteSource ?? "", 240),
        attribution: cleanImagePrompt(chapter.title, 60),
      });
      if (quoteBlock) blocks.push(quoteBlock);
    }
  }

  return { slots, blocks, plannedBy: "deterministic" };
}

/**
 * Plans 3 to 5 contextual visuals per chapter (2-3 inline images + 1-2 print-ready HTML/CSS blocks),
 * using the fast LLM seat when available and falling back deterministically if no LLM responds.
 */
export async function planChapterVisuals(input: {
  project: EbookProject;
  chapter: EbookChapter;
  density?: VisualDensity;
  gateway?: LLMGateway | null;
}): Promise<PlannedChapterVisuals> {
  const density = input.density ?? "balanced";
  const artDirection =
    input.project.artDirection ??
    autoArtDirection(
      input.project.nicheQuery || input.project.selectedTopic || input.chapter.title,
      input.chapter.chapterIndex,
    );

  const fallback = buildDeterministicChapterPlan({
    project: input.project,
    chapter: input.chapter,
    density,
    artDirection,
  });

  if (!input.gateway) return fallback;

  const cleanMd = extractVisualBlocks(input.chapter.contentMarkdown).markdown;
  const sections = extractChapterHeadings(cleanMd);
  const imgTarget = targetImageCount(density);
  const existingBlocks = extractVisualBlocks(input.chapter.contentMarkdown).blocks;
  const neededBlocks = Math.max(0, targetBlockCount(density) - existingBlocks.length);
  const maxRealPhotos = 1; // Keeps ~70-80% Cloudflare FLUX AI illustration / ~20-30% real photo ratio

  const system = [
    "You are an autonomous magazine Creative Director.",
    "Return strict JSON only with keys: slots (array) and blocks (array).",
    `Plan exactly ${imgTarget} inline image slots spread across different headings (never clustered in one place).`,
    "Use source_intent: 'ai_illustration' for ~70-80% of slots (bespoke conceptual editorial art via Cloudflare FLUX).",
    "Use source_intent: 'real_photo' ONLY when concrete real-world photography adds genuine credibility (at most 1 slot).",
    "Every image prompt MUST specify magazine framing, lighting, the book's exact color palette, and ZERO text/letters/watermarks.",
    neededBlocks > 0
      ? `Also provide ${neededBlocks} factual print visual block(s) with kind one of stat_grid | comparison_card | step_flow | bar_chart | pull_quote | script_template | diagnostic_matrix | tactical_callout, chosen contextually and never the same module twice in one chapter.`
      : "Return blocks: [] because the chapter already has enough visual blocks.",
  ].join(" ");

  const prompt = [
    `Book Title: ${input.project.outline?.title ?? input.project.selectedTopic ?? "Playbook"}`,
    `Niche: ${input.project.nicheQuery ?? ""} | Audience: ${input.project.targetBuyer ?? ""}`,
    `Palette: paper=${artDirection.palette.paper}, accent=${artDirection.palette.accent}, ink=${artDirection.palette.ink}`,
    `Art Mood: ${artDirection.note}`,
    `Chapter ${input.chapter.chapterIndex + 1}: ${input.chapter.title}`,
    `Summary: ${input.chapter.summary}`,
    "Section Headings by index (0 = opening intro):",
    ...sections.map((s, idx) => `  [${idx}] ${s.heading}: ${s.excerpt}`),
    'Return JSON shape: {"slots":[{"afterHeadingIndex":0,"source_intent":"ai_illustration","prompt":"...","stockQuery":"2-4 words","caption":"6-12 words"}],"blocks":[]}',
  ].join("\n");

  try {
    const { data } = await input.gateway.completeJSON<{
      slots?: unknown[];
      blocks?: unknown[];
    }>({
      taskName: "illustrate",
      seat: "fast",
      system,
      prompt,
      maxTokens: 1200,
      projectId: input.project.id,
      timeoutMs: 10_000,
    });

    const rawSlots = Array.isArray(data?.slots) ? data.slots : [];
    const parsedSlots: PlannedImageSlot[] = [];
    const usedHeadingIndices = new Set<number>();
    let realPhotos = 0;
    const styleSuffix = artStylePromptSuffix(artDirection);

    for (let i = 0; i < rawSlots.length && parsedSlots.length < imgTarget; i += 1) {
      const item = rawSlots[i];
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const rawIdx =
        typeof obj.afterHeadingIndex === "number" && Number.isFinite(obj.afterHeadingIndex)
          ? Math.max(0, Math.min(Math.max(0, sections.length - 1), Math.floor(obj.afterHeadingIndex)))
          : Math.min(i, Math.max(0, sections.length - 1));
      let afterHeadingIndex = rawIdx;
      while (usedHeadingIndices.has(afterHeadingIndex)) {
        afterHeadingIndex += 1;
      }
      usedHeadingIndices.add(afterHeadingIndex);

      const intent = normalizePlannedIntent(
        obj.source_intent ?? obj.sourceIntent,
        parsedSlots.length,
        maxRealPhotos,
        realPhotos,
      );
      if (intent === "real_photo") realPhotos += 1;

      const basePrompt =
        typeof obj.prompt === "string" && obj.prompt.trim().length > 15
          ? obj.prompt.trim()
          : fallback.slots[parsedSlots.length]?.prompt ?? input.chapter.title;
      const fullPrompt = /zero\s+(?:embedded\s+)?text|no\s+text/i.test(basePrompt)
        ? cleanImagePrompt(basePrompt)
        : cleanImagePrompt(`${basePrompt}, ${styleSuffix}`);

      const llmQuery =
        typeof obj.stockQuery === "string"
          ? obj.stockQuery.replace(/\s+/g, " ").trim()
          : "";
      const sectionContext = `${sections[afterHeadingIndex]?.heading ?? ""} ${
        sections[afterHeadingIndex]?.excerpt ?? ""
      }`;
      const stockQuery =
        llmQuery.length >= 3 && llmQuery.split(" ").length <= 6
          ? llmQuery
          : buildCleanStockPhotoQuery(
              input.project.nicheQuery || input.project.selectedTopic || input.chapter.title,
              input.chapter.chapterIndex,
              parsedSlots.length,
              sectionContext,
            );
      const caption = cleanImagePrompt(
        typeof obj.caption === "string" && obj.caption.trim()
          ? obj.caption
          : fallback.slots[parsedSlots.length]?.caption ?? input.chapter.title,
        120,
      );

      parsedSlots.push({
        afterHeadingIndex,
        sourceIntent: intent,
        prompt: fullPrompt,
        stockQuery,
        caption,
      });
    }

    const parsedBlocks: VisualBlock[] = [];
    if (neededBlocks > 0 && Array.isArray(data?.blocks)) {
      for (const candidate of data.blocks) {
        if (parsedBlocks.length >= neededBlocks) break;
        const valid = validateVisualBlock(candidate);
        if (valid) parsedBlocks.push(valid);
      }
    }

    if (parsedSlots.length === 0) return fallback;
    while (parsedSlots.length < imgTarget && fallback.slots[parsedSlots.length]) {
      const fb = fallback.slots[parsedSlots.length];
      let idx = fb.afterHeadingIndex;
      while (usedHeadingIndices.has(idx)) idx += 1;
      usedHeadingIndices.add(idx);
      parsedSlots.push({ ...fb, afterHeadingIndex: idx });
    }

    return {
      slots: parsedSlots,
      blocks: parsedBlocks.length > 0 ? parsedBlocks : fallback.blocks.slice(0, neededBlocks),
      plannedBy: "llm",
    };
  } catch {
    return fallback;
  }
}

/**
 * Generates and compresses a full-bleed cover via Cloudflare FLUX first (strict `{ prompt, steps: 4 }`),
 * falling back across Pixabay/Unsplash/Pollinations, or returning a pure typographic cover when none respond.
 */
export async function illustrateCover(input: {
  project: EbookProject;
  credentials: ImagePoolCredentials;
  layout?: CoverLayoutId;
  archetype?: EditorialArchetypeId;
  excludeHashes?: Set<string>;
  excludeAssetKeys?: Set<string>;
  includePollinations?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<IllustrateCoverOutput> {
  const theme: ThemeId = input.project.designTheme ?? "editorial_serif";
  const layout: CoverLayoutId = isCoverLayoutId(input.layout) ? input.layout : "stripe_press";
  const title = input.project.outline?.title || input.project.selectedTopic || "Untitled Playbook";
  const topicText = [
    title,
    input.project.outline?.subtitle,
    input.project.nicheQuery,
    input.project.selectedTopic,
  ]
    .filter(Boolean)
    .join(" ");
  const archetype: EditorialArchetypeId = isEditorialArchetypeId(input.archetype)
    ? input.archetype
    : input.project.designArchetype ??
      input.project.designSpec?.archetype ??
      selectArchetypeForTopic(topicText);
  // The locked spec wins so cover art inherits the book-wide visual style bible.
  const art =
    (input.project.designSpec
      ? designSpecToArtDirection(input.project.designSpec, topicText)
      : null) ??
    input.project.artDirection ??
    autoArtDirection(input.project.nicheQuery || input.project.selectedTopic || title, 0);

  const prompt = cleanImagePrompt(
    `${buildCoverArtPrompt(
      title,
      theme,
      input.project.nicheQuery || input.project.selectedTopic || undefined,
      layout,
      input.project.targetBuyer || undefined,
      archetype,
    )}, ${artStylePromptSuffix(art)}`,
    2_000,
  );
  const coverSubject = [
    title,
    input.project.selectedTopic,
    input.project.nicheQuery,
    input.project.outline?.subtitle,
  ]
    .filter(Boolean)
    .join(" ");
  const coverContext = buildImageContext({
    subject: coverSubject,
    niche: input.project.nicheQuery,
    audience: input.project.targetBuyer,
    chapterTitle: title,
    purpose: "cover",
  });
  const rawStockQuery = buildCleanStockPhotoQuery(
    input.project.nicheQuery || input.project.selectedTopic || title,
    0,
    0,
    coverSubject,
  );
  // A cover photo must also belong to the subject: an unverifiable query is
  // dropped so the cover falls back to typography instead of generic stock.
  const stockQuery = rawStockQuery && evaluateStockQuery(rawStockQuery, coverContext).accepted
    ? rawStockQuery
    : "";
  const errors: string[] = [];

  // 1. Cloudflare Workers AI FLUX primary
  const cf = input.credentials.cloudflare;
  let cfAuthFailed = false;
  if (cf?.accountId?.trim() && cf?.apiToken?.trim()) {
    const flux = await requestCloudflareFluxImage({
      prompt,
      cloudflare: cf,
      fetchImpl: input.fetchImpl,
      timeoutMs: 14_000,
    });
    if (flux.imageUrl) {
      const compressed = await compressImageDataUri(flux.imageUrl, "cover");
      const safe = sanitizeImageSrc(compressed);
      if (safe) {
        input.excludeHashes?.add(imageContentHash(safe));
        return {
          coverImageUrl: safe,
          coverImageSource: "flux",
          coverImagePrompt: prompt,
          diagnostic: { code: "ok", message: `Cover illustrated via ${CLOUDFLARE_FLUX_MODEL}.` },
        };
      }
    }
    if (flux.error) {
      errors.push(flux.error);
      if (/\b401\b|\b403\b/i.test(flux.error)) cfAuthFailed = true;
    }
  } else {
    errors.push("Cloudflare Workers AI key is not connected.");
  }

  // 2. Pixabay (STRICTLY real photography image_type=photo — vectors & illustrations permanently banned)
  if (!cfAuthFailed && stockQuery && input.credentials.pixabay?.trim()) {
    const pixabay = await requestPixabayImage({
      apiKey: input.credentials.pixabay,
      query: stockQuery,
      imageType: "photo",
      orientation: "vertical",
      editorsChoiceFirst: true,
      excludeAssetKeys: input.excludeAssetKeys,
      fetchImpl: input.fetchImpl,
    });
    if (pixabay.imageUrl) {
      const compressed = await compressImageDataUri(pixabay.imageUrl, "cover");
      const safe = sanitizeImageSrc(compressed);
      const hash = safe ? imageContentHash(safe) : "";
      if (safe && !input.excludeHashes?.has(hash)) {
        input.excludeHashes?.add(hash);
        if (pixabay.assetKey) input.excludeAssetKeys?.add(pixabay.assetKey);
        return {
          coverImageUrl: safe,
          coverImageSource: "pixabay",
          coverImagePrompt: prompt,
          diagnostic: classifyProviderFailure(errors),
        };
      }
    }
    if (pixabay.error) errors.push(pixabay.error);
  }

  // 3. Unsplash portrait fallback
  if (!cfAuthFailed && stockQuery && input.credentials.unsplash?.trim()) {
    const unsplash = await requestUnsplashImage({
      apiKey: input.credentials.unsplash,
      query: stockQuery,
      orientation: "portrait",
      excludeAssetKeys: input.excludeAssetKeys,
      fetchImpl: input.fetchImpl,
    });
    if (unsplash.imageUrl) {
      const compressed = await compressImageDataUri(unsplash.imageUrl, "cover");
      const safe = sanitizeImageSrc(compressed);
      const hash = safe ? imageContentHash(safe) : "";
      if (safe && !input.excludeHashes?.has(hash)) {
        input.excludeHashes?.add(hash);
        if (unsplash.assetKey) input.excludeAssetKeys?.add(unsplash.assetKey);
        return {
          coverImageUrl: safe,
          coverImageSource: "unsplash",
          coverImagePrompt: prompt,
          diagnostic: classifyProviderFailure(errors),
        };
      }
    }
    if (unsplash.error) errors.push(unsplash.error);
  }

  // 4. Pollinations fallback (if enabled)
  if (input.includePollinations !== false || input.credentials.pollinations?.trim()) {
    const pol = await requestPollinationsImage({
      prompt,
      apiKey: input.credentials.pollinations,
      width: 1200,
      height: 1600,
      fetchImpl: input.fetchImpl,
    });
    if (pol.imageUrl) {
      const compressed = await compressImageDataUri(pol.imageUrl, "cover");
      const safe = sanitizeImageSrc(compressed);
      const hash = safe ? imageContentHash(safe) : "";
      if (safe && !input.excludeHashes?.has(hash)) {
        input.excludeHashes?.add(hash);
        return {
          coverImageUrl: safe,
          coverImageSource: "pollinations",
          coverImagePrompt: prompt,
          diagnostic: classifyProviderFailure(errors),
        };
      }
    }
    if (pol.error) errors.push(pol.error);
  }

  const fallbackDiag = !cf?.accountId?.trim() && !cf?.apiToken?.trim()
    ? {
        code: "no_key" as const,
        message: "No image provider succeeded; using clean typographic hardcover.",
      }
    : classifyProviderFailure(errors);

  const typographicResult: CoverResult = {
    imageUrl: "",
    source: "typographic",
    model: "typographic-cover",
    note: fallbackDiag.message,
  };

  return {
    coverImageUrl: typographicResult.imageUrl,
    coverImageSource: "typographic",
    coverImagePrompt: prompt,
    diagnostic: fallbackDiag,
  };
}

/**
 * Autonomously illustrates a single chapter (2-3 inline images compressed via sharp +
 * 1-2 print-ready HTML/CSS visual blocks), prioritizing Cloudflare FLUX (~70-80%) and
 * mixing selective real photography (~20-30%) with strict zero-duplicate image guarantees.
 */
/**
 * Autonomously illustrates a single chapter (2-3 inline images compressed via sharp +
 * 1-2 print-ready HTML/CSS visual blocks), prioritizing Cloudflare FLUX (~70-80%) and
 * mixing selective real photography (~20-30%) with strict zero-duplicate image guarantees.
 *
 * Every image decision is gated by the publication/section relevance context: a query
 * that only describes generic objects is rejected, provider metadata is checked, and a
 * section with no concrete subject gets a typographic layout rather than stock filler.
 */
export async function illustrateChapter(input: {
  project: EbookProject;
  chapter: EbookChapter;
  credentials: ImagePoolCredentials;
  density?: VisualDensity;
  gateway?: LLMGateway | null;
  excludeHashes?: Set<string>;
  excludeAssetKeys?: Set<string>;
  includePollinations?: boolean;
  fetchImpl?: typeof fetch;
  /** Optional vision-capable check; when absent relevance is metadata-level only. */
  verifyImage?: ImageVerifier | null;
}): Promise<IllustrateChapterOutput> {
  const density = input.density ?? "balanced";
  const plan = await planChapterVisuals({
    project: input.project,
    chapter: input.chapter,
    density,
    gateway: input.gateway,
  });

  const errors: string[] = [];
  const hasCfCreds = Boolean(
    input.credentials.cloudflare?.accountId?.trim() && input.credentials.cloudflare?.apiToken?.trim(),
  );
  let fluxBlocked = !hasCfCreds;
  let fluxAuthFailed = false;
  const usedHashes = new Set<string>(input.excludeHashes ?? []);
  const usedAssetKeys = new Set<string>(input.excludeAssetKeys ?? []);
  const visuals: ChapterVisualItem[] = [];

  const nicheDomain =
    input.project.nicheQuery || input.project.selectedTopic || input.project.outline?.title || input.chapter.title;
  const sections = extractChapterHeadings(
    extractVisualBlocks(input.chapter.contentMarkdown).markdown,
  );
  const sectionAt = (index: number) =>
    sections[Math.min(Math.max(0, index), Math.max(0, sections.length - 1))] ?? {
      heading: input.chapter.title,
      excerpt: input.chapter.summary,
    };

  for (let i = 0; i < plan.slots.length; i += 1) {
    const slot = plan.slots[i];
    const preset = i % 2 === 0 ? "chapter_wide" : "chapter_split";
    const pollDims = preset === "chapter_wide" ? { w: 1600, h: 900 } : { w: 1200, h: 900 };
    const section = sectionAt(slot.afterHeadingIndex);
    const purpose: ImagePurpose = preset === "chapter_wide" ? "chapter_wide" : "chapter_split";
    const context = slotRelevanceContext({
      project: input.project,
      chapter: input.chapter,
      slot,
      heading: section.heading,
      excerpt: section.excerpt,
      purpose,
    });
    const plannedQuery =
      (slot.stockQuery ?? "").trim() ||
      buildCleanStockPhotoQuery(
        nicheDomain,
        input.chapter.chapterIndex,
        i,
        `${section.heading} ${section.excerpt}`,
      );

    let dataUrl: string | null = null;
    let source: VisualAssetSource = "flux";
    let kind: "ai_illustration" | "real_photo" = slot.sourceIntent;
    let attribution: string | null = null;
    let pendingAssetKey: string | undefined;

    const tryStockPhoto = async (): Promise<boolean> => {
      const stock = await attemptStockPhoto({
        credentials: input.credentials,
        rawQuery: plannedQuery,
        context,
        orientation: "horizontal",
        excludeAssetKeys: usedAssetKeys,
        verifier: input.verifyImage,
        fetchImpl: input.fetchImpl,
      });
      if (!stock.dataUrl || !stock.source) {
        errors.push(stock.reason);
        return false;
      }
      dataUrl = stock.dataUrl;
      source = stock.source;
      kind = "real_photo";
      pendingAssetKey = stock.assetKey;
      attribution = stock.attribution;
      return true;
    };

    const tryFlux = async (): Promise<boolean> => {
      if (fluxBlocked || !input.credentials.cloudflare) return false;
      const cf = await requestCloudflareFluxImage({
        prompt: slot.prompt,
        cloudflare: input.credentials.cloudflare,
        fetchImpl: input.fetchImpl,
        timeoutMs: 14_000,
      });
      if (cf.imageUrl) {
        // Generated art is prompted from the section subject, but a vision
        // verifier (when configured) still gets the final say.
        if (input.verifyImage) {
          const acceptance = await acceptImage({
            dataUrl: cf.imageUrl,
            query: slot.prompt,
            context,
            verifier: input.verifyImage,
          });
          if (!acceptance.accepted) {
            errors.push(`Illustration rejected: ${acceptance.reason}`);
            return false;
          }
        }
        dataUrl = cf.imageUrl;
        source = "flux";
        kind = "ai_illustration";
        return true;
      }
      if (cf.error) {
        errors.push(cf.error);
        if (/\b401\b|\b403\b/i.test(cf.error)) {
          fluxBlocked = true;
          fluxAuthFailed = true;
        } else if (/\b429\b/i.test(cf.error)) {
          fluxBlocked = true;
        }
      }
      return false;
    };

    if (slot.sourceIntent === "real_photo") {
      // Selective real-photo route: relevance-gated Pixabay/Unsplash, then FLUX.
      const gotPhoto = await tryStockPhoto();
      if (!gotPhoto && !fluxAuthFailed) await tryFlux();
    } else {
      // Primary (~70-80%): Cloudflare Workers AI FLUX bespoke art.
      const gotFlux = await tryFlux();
      // Auth failures must surface rather than flooding the book with stock art.
      if (!gotFlux && !dataUrl && !fluxAuthFailed) await tryStockPhoto();
    }

    if (!dataUrl && !fluxAuthFailed && (input.includePollinations !== false || input.credentials.pollinations?.trim())) {
      const pol = await requestPollinationsImage({
        prompt: slot.prompt,
        apiKey: input.credentials.pollinations,
        width: pollDims.w,
        height: pollDims.h,
        fetchImpl: input.fetchImpl,
      });
      if (pol.imageUrl) {
        dataUrl = pol.imageUrl;
        source = "pollinations";
        kind = "ai_illustration";
      } else if (pol.error) {
        errors.push(pol.error);
      }
    }

    if (dataUrl) {
      const compressed = await compressImageToPreset(dataUrl, preset);
      const safe = compressed.ok ? sanitizeImageSrc(compressed.dataUrl) : "";
      const hash = safe ? imageContentHash(safe) : "";
      const isStockSource = (["pixabay", "unsplash"] as string[]).includes(source);
      if (!compressed.ok) {
        // Invalid or too-small output is dropped, never printed as-is.
        errors.push(`Image skipped (${preset}): ${compressed.reason ?? "quality check failed"}.`);
      } else if (safe && (!isStockSource || !usedHashes.has(hash))) {
        usedHashes.add(hash);
        if (pendingAssetKey) usedAssetKeys.add(pendingAssetKey);
        visuals.push({
          id: crypto.randomUUID(),
          afterHeadingIndex: slot.afterHeadingIndex,
          source,
          kind,
          dataUrl: safe,
          caption: slot.caption,
          attribution,
        });
      }
    }
  }

  // Merge new HTML/CSS visual blocks into chapter markdown up to targetBlockCount(density)
  let nextMarkdown = input.chapter.contentMarkdown ?? "";
  const existing = extractVisualBlocks(nextMarkdown).blocks;
  const maxBlocks = targetBlockCount(density);
  const toAppend = plan.blocks.slice(0, Math.max(0, maxBlocks - existing.length));
  if (toAppend.length > 0) {
    const serialized = toAppend
      .map((block) => `\n\n\`\`\`visual\n${JSON.stringify(block)}\n\`\`\``)
      .join("");
    nextMarkdown = `${nextMarkdown.trimEnd()}${serialized}\n`;
  }

  const finalBlocksCount = extractVisualBlocks(nextMarkdown).blocks.length;
  const fluxCount = visuals.filter((v) => v.source === "flux").length;
  const realPhotoCount = visuals.filter((v) => v.kind === "real_photo").length;

  return {
    chapterVisuals: visuals,
    heroImageUrl: visuals[0]?.dataUrl ?? null,
    heroImageSource: visuals[0]?.source ?? null,
    contentMarkdown: nextMarkdown,
    counts: {
      totalVisuals: visuals.length + finalBlocksCount,
      images: visuals.length,
      fluxIllustrations: fluxCount,
      realPhotos: realPhotoCount,
      visualBlocks: finalBlocksCount,
    },
    diagnostic: errors.length > 0 ? classifyProviderFailure(errors) : {
      code: "ok",
      message: `Illustrated Chapter ${input.chapter.chapterIndex + 1} (${visuals.length} images, ${finalBlocksCount} visual blocks).`,
    },
  };
}
