import sharp from "sharp";
import type {
  ArtDirection,
  EbookChapter,
  EbookProject,
  ThemeId,
  VisualAssetSource,
  VisualStyleId,
} from "@/lib/types";
import { decodeDataUrl } from "@/lib/sideHustles/media";
import { truncate } from "@/lib/text";
import { FLUX_MODEL, requestFluxImage } from "@/lib/cover/cover";
import { searchPexelsPhoto } from "./pexels";
import type { WorkspaceStore } from "@/lib/store/types";
import { isVisualStyleId, visualStyleMeta } from "./styles";

export type SlotSource = VisualAssetSource;

export type SlotTarget =
  | { target: "cover" }
  | { target: "chapter"; chapterIndex: number };

export interface SlotArtwork {
  imageUrl: string;
  source: SlotSource;
  model: string;
  caption: string;
  note?: string;
  errors: string[];
}

/**
 * Cloudflare's FLUX prompt window is small; anything past it is truncated by
 * the API and the last instruction (the no-text guard) is the first to go.
 */
export const MAX_FLUX_PROMPT_CHARS = 2_000;

const NO_TEXT_GUARD =
  "Absolutely no text, no typography, no symbols of any kind: no words, no letters, no glyphs, no numbers, no labels, no signage, no logos, no watermarks, no interface elements. No book imagery and no book edges: do not depict a book, cover, spine, page, paper stack, or printed sheet.";

const PALETTE_PROMPT: Record<ThemeId, string> = {
  editorial_serif:
    "warm cream, oatmeal and burnt sienna palette, soft window light, tactile paper and natural materials, 35mm film grain",
  modern_minimal:
    "off-white and deep forest green palette, clean daylight, precise quiet composition, real surfaces rather than rendered objects, subtle film grain",
  bold_playbook:
    "deep green and mint palette, high-contrast directional daylight, candid documentary framing, tactile materials, subtle film grain",
};

function paletteHint(theme: ThemeId, artDirection?: ArtDirection | null): string {
  if (artDirection) {
    const palette = artDirection.palette;
    return `${PALETTE_PROMPT[theme]} matched to the book palette (paper ${palette.paper}, ink ${palette.ink}, accent ${palette.accent})`;
  }
  return PALETTE_PROMPT[theme];
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return truncate(value.replace(/\s+/g, " ").trim(), max);
}

export interface SlotPromptInput {
  target: "cover" | "chapter";
  bookTitle: string;
  bookSubtitle?: string;
  niche: string;
  theme: ThemeId;
  artDirection?: ArtDirection | null;
  chapter?: { chapterIndex: number; title: string; summary: string } | null;
  style: VisualStyleId;
  customPrompt?: string | null;
}

/**
 * Builds the one prompt used for a single slot. A custom prompt replaces the
 * scene description only: the palette, output-shape, and no-text guards always
 * stay attached so a typed prompt cannot bake lettering into the PDF.
 */
export function buildVisualPrompt(input: SlotPromptInput): string {
  const meta = visualStyleMeta(input.style);
  const subject = cleanText(input.niche || input.bookTitle, 120) || "a practical field guide";
  const custom = cleanText(input.customPrompt, 600);

  let scene: string;
  if (input.target === "cover") {
    const deck = cleanText(input.bookSubtitle, 160);
    scene =
      custom ||
      `Cover artwork for a practical guide titled "${cleanText(input.bookTitle, 120)}"${
        deck ? `, subtitled "${deck}"` : ""
      }, about ${subject}. One evocative scene that promises the transformation inside, composed for a square crop with breathing room for live HTML title typography.`;
  } else {
    const chapter = input.chapter;
    scene =
      custom ||
      `Feature artwork for chapter ${chapter?.chapterIndex ?? 1}, "${cleanText(
        chapter?.title ?? input.bookTitle,
        120,
      )}", in a practical guide about ${subject}. The scene should show this chapter's real work: ${cleanText(
        chapter?.summary || input.bookTitle,
        220,
      )}.`;
  }

  // A typed prompt still needs the book's subject attached, or the model has
  // no idea what the scene belongs to.
  const context = custom ? ` Part of a practical guide about ${subject}.` : "";

  return `${meta.direction} ${scene}${context} ${paletteHint(
    input.theme,
    input.artDirection,
  )}. Publication-ready color and tonal range, square 1:1 composition. ${meta.negative} ${NO_TEXT_GUARD}`.slice(
    0,
    MAX_FLUX_PROMPT_CHARS,
  );
}

export function slotSourceBadge(source: SlotSource, style: VisualStyleId): string {
  if (source === "flux") return visualStyleMeta(style).badge;
  if (source === "pexels") return "Pexels";
  if (source === "upload") return "Uploaded";
  return "Typographic Only";
}

export function parseSlotTarget(body: {
  target?: unknown;
  chapterIndex?: unknown;
}): SlotTarget | null {
  if (body?.target === "cover") return { target: "cover" };
  if (body?.target !== "chapter") return null;
  const index = typeof body.chapterIndex === "number" ? body.chapterIndex : Number(body.chapterIndex);
  if (!Number.isInteger(index) || index < 1) return null;
  return { target: "chapter", chapterIndex: index };
}

export function slotKey(target: SlotTarget): string {
  return target.target === "cover" ? "cover" : `chapter-${target.chapterIndex}`;
}

/** Raw markup never reaches an <img src>; only data URLs and http(s) survive. */
export function sanitizeSlotImageValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  if (!clean) return null;
  if (/<[a-z!/]/i.test(clean)) return null;
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,[a-z0-9+/=\s]+$/i.test(clean)) return clean;
  if (/^https?:\/\/[^\s]+$/i.test(clean)) return clean;
  return null;
}

function isPexelsHost(host: string): boolean {
  return host === "images.pexels.com" || host.endsWith(".pexels.com");
}

export function isPexelsImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && isPexelsHost(url.hostname);
  } catch {
    return false;
  }
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_UPLOAD_CHARS = 12_000_000;

/** Re-encodes any accepted image as a print-friendly JPEG data URL. */
export async function convertImageBuffer(buffer: Buffer, maxEdge = 1_800): Promise<string> {
  const output = await sharp(buffer, { failOn: "none" })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${output.toString("base64")}`;
}

/** User upload: JPG/PNG/WebP only, resized and compressed so PDFs stay light. */
export async function normalizeUploadedImage(dataUrl: unknown): Promise<string> {
  if (typeof dataUrl !== "string" || !dataUrl.trim()) {
    throw new Error("Choose a JPG, PNG, or WebP image to upload.");
  }
  if (dataUrl.length > MAX_UPLOAD_CHARS) {
    throw new Error("That image is larger than 9 MB. Resize it and try again.");
  }
  const decoded = decodeDataUrl(dataUrl);
  if (!decoded) throw new Error("That upload was not a readable image file.");
  if (!/^image\/(?:jpeg|jpg|png|webp)$/i.test(decoded.mime)) {
    throw new Error("Only JPG, PNG, or WebP images can be uploaded.");
  }
  if (decoded.buffer.byteLength === 0 || decoded.buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("That image is empty or too large to print cleanly.");
  }
  const meta = await sharp(decoded.buffer, { failOn: "none" })
    .metadata()
    .catch(() => null);
  if (!meta?.width || !meta?.height) {
    throw new Error("That file is not a readable image.");
  }
  return convertImageBuffer(decoded.buffer);
}

export interface PexelsChoice {
  id: string;
  thumbUrl: string;
  imageUrl: string;
  photographer: string | null;
  alt: string;
}

interface PexelsApiPhoto {
  id?: number | string;
  photographer?: string;
  alt?: string;
  src?: {
    medium?: string;
    large?: string;
    large2x?: string;
    original?: string;
    landscape?: string;
    portrait?: string;
  };
}

/** Six clickable thumbnails so the user picks the exact real photo. */
export async function searchPexelsChoices(input: {
  apiKey: string | null;
  query: string;
  orientation?: "landscape" | "portrait";
  limit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ configured: boolean; photos: PexelsChoice[]; error?: string }> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) {
    return {
      configured: false,
      photos: [],
      error: "Add a Pexels API key in Settings to browse real stock photos.",
    };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 10_000);
  try {
    const params = new URLSearchParams({
      query: cleanText(input.query, 120) || "editorial still life natural light",
      per_page: String(Math.min(6, Math.max(1, input.limit ?? 6))),
      orientation: input.orientation ?? "landscape",
      size: "large",
    });
    const res = await fetchImpl(`https://api.pexels.com/v1/search?${params.toString()}`, {
      method: "GET",
      headers: { Authorization: apiKey, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        configured: true,
        photos: [],
        error: `Pexels search failed (HTTP ${res.status}). Check the saved Pexels key.`,
      };
    }
    const data = (await res.json()) as { photos?: PexelsApiPhoto[] };
    const photos: PexelsChoice[] = [];
    for (const photo of data.photos ?? []) {
      const full = photo.src?.large2x ?? photo.src?.large ?? photo.src?.original ?? "";
      const thumb = photo.src?.medium ?? photo.src?.large ?? full;
      if (!isPexelsImageUrl(full) || !isPexelsImageUrl(thumb)) continue;
      photos.push({
        id: String(photo.id ?? photos.length),
        thumbUrl: thumb,
        imageUrl: full,
        photographer: cleanText(photo.photographer, 80) || null,
        alt: cleanText(photo.alt, 140) || "Pexels editorial photo",
      });
      if (photos.length >= 6) break;
    }
    if (photos.length === 0) {
      return {
        configured: true,
        photos,
        error: "Pexels returned no usable photos for that search. Try a broader query.",
      };
    }
    return { configured: true, photos };
  } catch (error) {
    return {
      configured: true,
      photos: [],
      error: `Pexels search failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads the picked Pexels photo and converts it for PDF print. */
export async function downloadPexelsImage(
  imageUrl: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!isPexelsImageUrl(imageUrl)) {
    throw new Error("Choose a photo from the Pexels results.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetchImpl(imageUrl, {
      method: "GET",
      headers: { Accept: "image/jpeg,image/png,image/webp,image/*" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`That Pexels photo could not be downloaded (HTTP ${res.status}).`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (type && !/^image\/(?:jpeg|jpg|png|webp)$/i.test(type)) {
      throw new Error("That Pexels file is not a print-ready image.");
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error("That Pexels photo is empty or too large to print cleanly.");
    }
    return convertImageBuffer(bytes);
  } finally {
    clearTimeout(timer);
  }
}

export interface SlotArtworkInput {
  prompt: string;
  caption: string;
  style: VisualStyleId;
  cloudflare: { accountId: string; apiToken: string } | null;
  pexels: string | null;
  pexelsQuery?: string;
  orientation?: "landscape" | "portrait";
  fetchImpl?: typeof fetch;
}

/**
 * One slot's art chain: Cloudflare FLUX → Pexels photo → a clean typographic
 * divider. Exactly like the book pass, so a missing key never hard-fails.
 */
export async function generateSlotArtwork(input: SlotArtworkInput): Promise<SlotArtwork> {
  const caption = truncate(input.caption || "", 150);
  const errors: string[] = [];

  if (input.cloudflare) {
    const result = await requestFluxImage({
      prompt: input.prompt,
      cloudflare: input.cloudflare,
      fetchImpl: input.fetchImpl,
    });
    if (result.imageUrl) {
      return {
        imageUrl: result.imageUrl,
        source: "flux",
        model: FLUX_MODEL,
        caption,
        errors,
      };
    }
    if (result.error) errors.push(result.error);
  }

  if (input.pexels?.trim()) {
    const photo = await searchPexelsPhoto({
      apiKey: input.pexels,
      query:
        cleanText(input.pexelsQuery, 110) ||
        (input.orientation === "portrait"
          ? "editorial still life natural light"
          : "editorial photography natural light"),
      orientation: input.orientation ?? "landscape",
      fetchImpl: input.fetchImpl,
    });
    if (photo.imageUrl) {
      let imageUrl = photo.imageUrl;
      try {
        imageUrl = await normalizeUploadedImage(photo.imageUrl);
      } catch {
        // A photo that sharp cannot read still prints as the original data URL.
      }
      return {
        imageUrl,
        source: "pexels",
        model: "pexels-editorial-photo",
        caption,
        note: photo.photographer
          ? `Pexels editorial photo by ${photo.photographer}.`
          : "Pexels editorial photo.",
        errors,
      };
    }
    if (photo.error) errors.push(photo.error);
  }

  return {
    imageUrl: "",
    source: "typographic",
    model: "typographic-divider",
    caption,
    note:
      errors.length > 0
        ? errors.join(" ")
        : "Clean typographic divider: no photo provider is available for this slot.",
    errors,
  };
}

export interface PersistSlotInput {
  store: WorkspaceStore;
  userId: string;
  projectId: string;
  target: SlotTarget;
  artwork: SlotArtwork;
  style: VisualStyleId;
  prompt?: string | null;
}

/**
 * Writes one slot and nothing else. The cover touches only the project row;
 * a chapter touches only that chapter, so neighbouring chapters keep their
 * artwork, captions, and chart blocks byte for byte.
 */
export async function persistSlotArtwork(input: PersistSlotInput): Promise<{
  project: EbookProject;
  chapters: EbookChapter[];
  chapter: EbookChapter | null;
}> {
  const imageUrl = sanitizeSlotImageValue(input.artwork.imageUrl);

  if (input.target.target === "cover") {
    const project = await input.store.updateProject(input.userId, input.projectId, {
      coverImageUrl: imageUrl,
      coverImageSource: imageUrl ? input.artwork.source : null,
    });
    const chapters = await input.store.listChapters(input.userId, input.projectId);
    return { project, chapters, chapter: null };
  }

  const style = isVisualStyleId(input.style) ? input.style : "editorial_photo";
  const prompt = cleanText(input.prompt ?? "", MAX_FLUX_PROMPT_CHARS) || null;
  const chapter = await input.store.updateChapter(
    input.userId,
    input.projectId,
    input.target.chapterIndex,
    {
      featureImageUrl: imageUrl,
      featureCaption: imageUrl ? truncate(input.artwork.caption || "", 160) : null,
      featureImageStyle: style,
      featureImagePrompt: prompt,
      featureImageSource: imageUrl ? input.artwork.source : null,
    },
  );
  const project = await input.store.getProject(input.userId, input.projectId);
  const chapters = await input.store.listChapters(input.userId, input.projectId);
  if (!project) throw new Error("Project not found.");
  return {
    project,
    chapters,
    chapter: chapters.find((item) => item.chapterIndex === chapter.chapterIndex) ?? chapter,
  };
}
