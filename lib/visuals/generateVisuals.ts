import type { ArtDirection, ArtTopic, ThemeId, VisualAssetSource } from "@/lib/types";
import { truncate } from "@/lib/text";
import {
  buildCoverArtPrompt,
  type CoverResult,
} from "@/lib/cover/cover";
import type { CoverLayoutId } from "@/lib/cover/layouts";
import {
  cleanStockQuery,
  generateImageFromPool,
  type ImagePoolCredentials,
} from "@/lib/media/imagePool";
import { buildCleanStockPhotoQuery } from "@/lib/media/creativeDirector";

export interface VisualChapterInput {
  chapterIndex: number;
  title: string;
  summary: string;
}

export interface ChapterVisual {
  chapterIndex: number;
  imageUrl: string;
  caption: string;
  source: VisualAssetSource;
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
  if (artDirection) {
    const p = artDirection.palette;
    return `${TOPIC_PROMPT[artDirection.topic] ?? PALETTE_PROMPT[theme]} (paper ${p.paper}, ink ${p.ink}, accent ${p.accent})`;
  }
  return PALETTE_PROMPT[theme];
}

export function buildFeatureArtPrompt(
  chapter: VisualChapterInput,
  theme: ThemeId,
  niche: string,
  artDirection?: ArtDirection | null,
): string {
  return `Natural editorial feature artwork for a chapter titled "${chapter.title}" in a practical guide about ${niche}. The scene should evoke this chapter's real work: ${truncate(
    chapter.summary,
    180,
  )}. ${paletteDirection(theme, artDirection)}. Candid documentary framing, human hands at work, everyday tools and imperfect real spaces, natural window light, shallow depth of field, sophisticated magazine art direction. Wide 16:9 composition with calm breathing room. No staged corporate stock photo, no glowing technology, no floating interface graphics, no literal visual metaphor. Absolutely no text, no letters, no numbers, no words, no typography, no logos, no watermarks. Photographic or refined editorial illustration only: no cartoon, no 3D render, no flat clip art.`;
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
  artDirection?: ArtDirection | null;
  credentials: ImagePoolCredentials;
  includePollinations?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ChapterVisual> {
  const caption = truncate(input.chapter.summary || input.chapter.title, 150);

  const result = await generateImageFromPool({
    prompt: buildFeatureArtPrompt(input.chapter, input.theme, input.niche, input.artDirection),
    stockQuery: cleanStockQuery(buildCleanStockPhotoQuery(input.niche, input.chapter.chapterIndex, 0)),
    imageType: "photo",
    orientation: "horizontal",
    width: 1280,
    height: 720,
    credentials: input.credentials,
    includePollinations: input.includePollinations,
    fetchImpl: input.fetchImpl,
  });

  if (result.imageUrl && result.source) {
    return {
      chapterIndex: input.chapter.chapterIndex,
      imageUrl: result.imageUrl,
      caption,
      source: result.source,
      model: result.model ?? "image-pool",
      note: result.note ?? (result.errors.length > 0 ? result.errors.join(" ") : undefined),
    };
  }

  return {
    chapterIndex: input.chapter.chapterIndex,
    imageUrl: "",
    caption,
    source: "typographic",
    model: "typographic-divider",
    note:
      result.errors.length > 0
        ? result.errors.join(" ")
        : "Clean typographic chapter opener: no image provider responded.",
  };
}

/**
 * Full visual pass: one full-bleed cover plus 3-4 in-chapter editorial
 * banners via Cloudflare FLUX -> Pixabay -> Unsplash -> Pollinations -> typographic fallback.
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
  pixabay?: string | null;
  unsplash?: string | null;
  pollinations?: string | null;
  includePollinations?: boolean;
  coverLayout?: CoverLayoutId;
  fetchImpl?: typeof fetch;
}): Promise<VisualPipelineResult> {
  const selected = selectFeatureChapters(
    [...input.chapters].sort((a, b) => a.chapterIndex - b.chapterIndex),
  );
  const credentials: ImagePoolCredentials = {
    cloudflare: input.cloudflare,
    pixabay: input.pixabay,
    unsplash: input.unsplash,
    pollinations: input.pollinations,
  };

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
    const result = await generateImageFromPool({
      prompt: buildCoverArtPrompt(
        input.title,
        input.theme,
        input.niche,
        input.coverLayout,
        input.targetBuyer,
      ),
      stockQuery: cleanStockQuery(`${input.niche || input.title} editorial`),
      imageType: "photo",
      orientation: "vertical",
      width: 1024,
      height: 1280,
      credentials,
      includePollinations: input.includePollinations,
      fetchImpl: input.fetchImpl,
    });
    if (result.imageUrl && result.source) {
      return {
        imageUrl: result.imageUrl,
        source: result.source,
        model: result.model ?? "image-pool",
        note: result.note,
      };
    }
    return fallbackCover(result.errors.join(" "));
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
          credentials,
          includePollinations: input.includePollinations,
          fetchImpl: input.fetchImpl,
        }),
      ),
    ),
  ]);

  return { cover, features };
}
