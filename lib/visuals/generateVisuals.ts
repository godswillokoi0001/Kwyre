import type { ArtDirection, ArtTopic, ThemeId } from "@/lib/types";
import { truncate } from "@/lib/text";
import {
  FLUX_MODEL,
  buildCoverArtPrompt,
  requestFluxImage,
  type CoverResult,
  type FluxImageResult,
} from "@/lib/cover/cover";
import type { CoverLayoutId } from "@/lib/cover/layouts";
import { searchPexelsPhoto } from "./pexels";

export interface VisualChapterInput {
  chapterIndex: number;
  title: string;
  summary: string;
}

export interface ChapterVisual {
  chapterIndex: number;
  imageUrl: string;
  caption: string;
  source: "flux" | "pexels" | "typographic";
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

const TOPIC_PROMPT: Record<ArtTopic, string> = {
  food: "terracotta, cream, linen and natural food materials in soft daylight",
  finance: "slate, brass, quiet desk surfaces and considered daylight",
  fitness: "obsidian, vermilion and matte training gear in directional daylight",
  wellness: "clay, sage, linen and soft diffused natural light",
  creator: "indigo, coral and a working creative studio in natural light",
  general: "oatmeal, olive, tactile paper and calm natural light",
};

function paletteDirection(theme: ThemeId, artDirection?: ArtDirection | null): string {
  if (artDirection) return TOPIC_PROMPT[artDirection.topic] ?? PALETTE_PROMPT[theme];
  return PALETTE_PROMPT[theme];
}

export function buildFeatureArtPrompt(
  chapter: VisualChapterInput,
  theme: ThemeId,
  niche: string,
  artDirection?: ArtDirection | null,
): string {
  return `Natural editorial feature photograph for a chapter titled "${chapter.title}" in a practical guide about ${niche}. The scene should evoke this chapter's real work: ${truncate(
    chapter.summary,
    180,
  )}. ${paletteDirection(theme, artDirection)}. Candid documentary framing, human hands at work, everyday tools and imperfect real spaces, natural window light, shallow depth of field, sophisticated magazine art direction. Wide composition with the focal subject on the right two-thirds and quiet space on the left for a caption overlay. No staged corporate stock photo, no glowing technology, no floating interface graphics, no literal visual metaphor. Absolutely no text, no letters, no numbers, no words, no typography, no logos, no watermarks. Photographic only: no cartoon, no illustration, no 3D render, no flat vector graphic.`;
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

function pexelsQuery(input: { title: string; summary: string }, niche: string, mood: string): string {
  const words = `${niche || input.title} ${input.title} ${mood}`
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return words.slice(0, 110) || "editorial still life natural light";
}

/**
 * Chain for every chapter banner: Cloudflare FLUX → Pexels editorial photo →
 * a clean typographic magazine divider. Never a clip-art SVG.
 */
async function generateFeature(input: {
  chapter: VisualChapterInput;
  theme: ThemeId;
  niche: string;
  artDirection?: ArtDirection | null;
  cloudflare: { accountId: string; apiToken: string } | null;
  pexels: string | null;
  fetchImpl?: typeof fetch;
}): Promise<ChapterVisual> {
  const caption = truncate(input.chapter.summary || input.chapter.title, 150);
  const errors: string[] = [];

  const fallback = (note?: string): ChapterVisual => ({
    chapterIndex: input.chapter.chapterIndex,
    imageUrl: "",
    caption,
    source: "typographic",
    model: "typographic-divider",
    note:
      note && note.trim()
        ? note
        : "Clean typographic chapter divider: no photo was available, and no clip art was drawn.",
  });

  if (input.cloudflare) {
    let result: FluxImageResult;
    try {
      result = await requestFluxImage({
        prompt: buildFeatureArtPrompt(input.chapter, input.theme, input.niche, input.artDirection),
        cloudflare: input.cloudflare,
        fetchImpl: input.fetchImpl,
      });
    } catch (error) {
      result = {
        imageUrl: null,
        error: `FLUX unavailable: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    if (result.imageUrl) {
      return {
        chapterIndex: input.chapter.chapterIndex,
        imageUrl: result.imageUrl,
        caption,
        source: "flux",
        model: FLUX_MODEL,
      };
    }
    if (result.error) errors.push(result.error);
  }

  if (input.pexels?.trim()) {
    const photo = await searchPexelsPhoto({
      apiKey: input.pexels,
      query: pexelsQuery(input.chapter, input.niche, "natural light editorial photography"),
      orientation: "landscape",
      fetchImpl: input.fetchImpl,
    });
    if (photo.imageUrl) {
      return {
        chapterIndex: input.chapter.chapterIndex,
        imageUrl: photo.imageUrl,
        caption,
        source: "pexels",
        model: "pexels-editorial-photo",
        note: photo.photographer ? `Pexels editorial photo by ${photo.photographer}.` : undefined,
      };
    }
    if (photo.error) errors.push(photo.error);
  }

  return fallback(errors.join(" "));
}

/**
 * Full visual pass: one full-bleed cover plus 3–4 in-chapter editorial
 * banners. Every image independently falls back to Pexels and then to a
 * typographic divider, so the pass never fails on a missing key.
 */
export async function generateMagazineVisuals(input: {
  title: string;
  subtitle: string;
  niche: string;
  theme: ThemeId;
  artDirection?: ArtDirection | null;
  targetBuyer?: string;
  chapters: VisualChapterInput[];
  cloudflare: { accountId: string; apiToken: string } | null;
  pexels?: string | null;
  coverLayout?: CoverLayoutId;
  fetchImpl?: typeof fetch;
}): Promise<VisualPipelineResult> {
  const selected = selectFeatureChapters(
    [...input.chapters].sort((a, b) => a.chapterIndex - b.chapterIndex),
  );

  const fallbackCover = (note?: string): CoverResult => ({
    imageUrl: "",
    source: "typographic",
    model: "typographic-cover",
    note:
      note && note.trim()
        ? note
        : "Clean typographic cover on the matched palette. No clip art was drawn.",
  });

  const renderCover = async (): Promise<CoverResult> => {
    const errors: string[] = [];

    if (input.cloudflare) {
      const result = await requestFluxImage({
        prompt: buildCoverArtPrompt(
          input.title,
          input.theme,
          input.niche,
          input.coverLayout,
          input.targetBuyer,
        ),
        cloudflare: input.cloudflare,
        fetchImpl: input.fetchImpl,
      });
      if (result.imageUrl) {
        return { imageUrl: result.imageUrl, source: "flux", model: FLUX_MODEL };
      }
      if (result.error) errors.push(result.error);
    }

    if (input.pexels?.trim()) {
      const photo = await searchPexelsPhoto({
        apiKey: input.pexels,
        query: pexelsQuery(
          { title: input.title, summary: input.subtitle },
          input.niche,
          "portrait editorial still life",
        ),
        orientation: "portrait",
        fetchImpl: input.fetchImpl,
      });
      if (photo.imageUrl) {
        return {
          imageUrl: photo.imageUrl,
          source: "pexels",
          model: "pexels-editorial-photo",
          note: photo.photographer
            ? `Pexels editorial photo by ${photo.photographer}.`
            : "Pexels editorial photo.",
        };
      }
      if (photo.error) errors.push(photo.error);
    }

    return fallbackCover(errors.join(" "));
  };

  const [cover, features] = await Promise.all([
    renderCover().catch((error: unknown) =>
      fallbackCover(`Cover image failed: ${error instanceof Error ? error.message : String(error)}`),
    ),
    Promise.all(
      selected.map((chapter) =>
        generateFeature({
          chapter,
          theme: input.theme,
          niche: input.niche,
          artDirection: input.artDirection,
          cloudflare: input.cloudflare,
          pexels: input.pexels?.trim() ? input.pexels : null,
          fetchImpl: input.fetchImpl,
        }),
      ),
    ),
  ]);

  return { cover, features };
}
