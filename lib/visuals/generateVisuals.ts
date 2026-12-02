import type { ThemeId } from "@/lib/types";
import { truncate } from "@/lib/text";
import {
  FLUX_MODEL,
  buildCoverArtPrompt,
  requestFluxImage,
  type CoverResult,
  type FluxImageResult,
} from "@/lib/cover/cover";
import { editorialArtworkDataUrl } from "@/lib/cover/editorialArtwork";
import type { CoverLayoutId } from "@/lib/cover/layouts";

export interface VisualChapterInput {
  chapterIndex: number;
  title: string;
  summary: string;
}

export interface ChapterVisual {
  chapterIndex: number;
  imageUrl: string;
  caption: string;
  source: "flux" | "svg";
  model: string;
  note?: string;
}

export interface VisualPipelineResult {
  cover: CoverResult;
  features: ChapterVisual[];
}

const PALETTE_PROMPT: Record<ThemeId, string> = {
  editorial_serif:
    "warm cream, oatmeal and burnt sienna palette, soft window light, tactile paper and natural materials, 35mm film grain",
  modern_minimal:
    "off-white and deep forest green palette, clean daylight, precise quiet composition, real surfaces rather than rendered objects, subtle film grain",
  bold_playbook:
    "deep green and mint palette, high-contrast directional daylight, candid documentary framing, tactile materials, subtle film grain",
};

export function buildFeatureArtPrompt(
  chapter: VisualChapterInput,
  theme: ThemeId,
  niche: string,
): string {
  return `Natural editorial feature photograph for a chapter titled "${chapter.title}" in a practical guide about ${niche}. The scene should evoke this chapter's real work: ${truncate(
    chapter.summary,
    180,
  )}. ${PALETTE_PROMPT[theme]}. Candid documentary framing, human hands at work, everyday tools and imperfect real spaces, natural window light, shallow depth of field, sophisticated magazine art direction. Wide composition with the focal subject on the right two-thirds and quiet space on the left for a caption overlay. No staged corporate stock photo, no glowing technology, no floating interface graphics, no literal visual metaphor. Absolutely no text, no letters, no numbers, no words, no typography, no logos, no watermarks.`;
}

/**
 * Chooses up to four major chapters, spread evenly so visual breaks do not
 * cluster at the front of the book.
 */
export function selectFeatureChapters<T extends { chapterIndex: number }>(
  chapters: T[],
): T[] {
  const total = chapters.length;
  if (total === 0) return [];
  const count = total <= 4 ? total : 4;
  if (count === total) return chapters;
  return Array.from({ length: count }, (_, position) =>
    chapters[Math.round((position * (total - 1)) / (count - 1))],
  );
}

async function generateFeature(input: {
  chapter: VisualChapterInput;
  theme: ThemeId;
  niche: string;
  cloudflare: { accountId: string; apiToken: string } | null;
  fetchImpl?: typeof fetch;
}): Promise<ChapterVisual> {
  const caption = truncate(input.chapter.summary || input.chapter.title, 150);
  const fallback = (note?: string): ChapterVisual => ({
    chapterIndex: input.chapter.chapterIndex,
    imageUrl: editorialArtworkDataUrl({
      seed: `${input.chapter.title}:${input.chapter.chapterIndex}:${input.theme}:banner`,
      theme: input.theme,
      aspect: "banner",
    }),
    caption,
    source: "svg",
    model: "geometric-editorial-svg",
    note: note ?? "Bespoke geometric chapter artwork generated at $0.",
  });

  if (!input.cloudflare) return fallback();

  let result: FluxImageResult;
  try {
    result = await requestFluxImage({
      prompt: buildFeatureArtPrompt(input.chapter, input.theme, input.niche),
      cloudflare: input.cloudflare,
      fetchImpl: input.fetchImpl,
    });
  } catch (error) {
    return fallback(
      `FLUX unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!result.imageUrl) return fallback(result.error);

  return {
    chapterIndex: input.chapter.chapterIndex,
    imageUrl: result.imageUrl,
    caption,
    source: "flux",
    model: FLUX_MODEL,
  };
}

/**
 * Full visual pass: one full-bleed cover plus 3–4 in-chapter banners. Every
 * image independently falls back to theme-matched SVG artwork, so the pass
 * never fails because of a missing key or an exhausted neuron budget.
 */
export async function generateMagazineVisuals(input: {
  title: string;
  subtitle: string;
  niche: string;
  theme: ThemeId;
  targetBuyer?: string;
  chapters: VisualChapterInput[];
  cloudflare: { accountId: string; apiToken: string } | null;
  coverLayout?: CoverLayoutId;
  fetchImpl?: typeof fetch;
}): Promise<VisualPipelineResult> {
  const selected = selectFeatureChapters(
    [...input.chapters].sort((a, b) => a.chapterIndex - b.chapterIndex),
  );

  const fallbackCover = (note?: string): CoverResult => ({
    imageUrl: editorialArtworkDataUrl({
      seed: `${input.title}:${input.theme}:cover`,
      theme: input.theme,
      aspect: "cover",
    }),
    source: "svg",
    model: "geometric-editorial-svg",
    note,
  });

  const coverPromise: Promise<CoverResult> = input.cloudflare
    ? requestFluxImage({
        prompt: buildCoverArtPrompt(
          input.title,
          input.theme,
          input.niche,
          input.coverLayout,
          input.targetBuyer,
        ),
        cloudflare: input.cloudflare,
        fetchImpl: input.fetchImpl,
      })
        .then((result) =>
          result.imageUrl
            ? { imageUrl: result.imageUrl, source: "flux" as const, model: FLUX_MODEL }
            : fallbackCover(result.error),
        )
        .catch((error) =>
          fallbackCover(
            `FLUX unavailable: ${error instanceof Error ? error.message : String(error)}`,
          ),
        )
    : Promise.resolve({
        imageUrl: editorialArtworkDataUrl({
          seed: `${input.title}:${input.theme}:cover`,
          theme: input.theme,
          aspect: "cover",
        }),
        source: "svg" as const,
        model: "geometric-editorial-svg",
        note: "Bespoke geometric cover artwork generated at $0.",
      });

  const [cover, features] = await Promise.all([
    coverPromise,
    Promise.all(
      selected.map((chapter) =>
        generateFeature({
          chapter,
          theme: input.theme,
          niche: input.niche,
          cloudflare: input.cloudflare,
          fetchImpl: input.fetchImpl,
        }),
      ),
    ),
  ]);

  return { cover, features };
}
