import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import {
  isImageProviderId,
  isPixabayImageType,
  type ImageProviderId,
  type PixabayImageType,
} from "@/lib/media/imagePool";
import { getImagePoolCredentials } from "@/lib/settings";
import type { EbookChapter, EbookProject, VisualStyleId } from "@/lib/types";
import { truncate } from "@/lib/text";
import {
  buildVisualPrompt,
  downloadPixabayImage,
  downloadUnsplashImage,
  generateSlotArtwork,
  normalizeUploadedImage,
  parseSlotTarget,
  persistSlotArtwork,
  searchPixabayChoices,
  searchUnsplashChoices,
  slotSourceBadge,
  type SlotArtwork,
  type SlotTarget,
} from "@/lib/visuals/slots";
import { DEFAULT_VISUAL_STYLE, isVisualStyleId } from "@/lib/visuals/styles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ACTIONS = [
  "regenerate",
  "search_pixabay",
  "select_pixabay",
  "pick_pixabay",
  "search_unsplash",
  "select_unsplash",
  "pick_unsplash",
  "upload",
  "remove",
] as const;

type SlotAction = (typeof ACTIONS)[number];

interface SlotBody {
  target?: unknown;
  chapterIndex?: unknown;
  action?: unknown;
  style?: unknown;
  customPrompt?: unknown;
  providerOverride?: unknown;
  pixabayQuery?: unknown;
  pixabayImageType?: unknown;
  pixabayPhotoUrl?: unknown;
  unsplashQuery?: unknown;
  unsplashPhotoUrl?: unknown;
  imageDataUrl?: unknown;
  imageUrl?: unknown;
  caption?: unknown;
}

function isSlotAction(value: unknown): value is SlotAction {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

function cleanQuery(value: unknown, fallback: string): string {
  const text =
    typeof value === "string"
      ? value
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  return (text || fallback).slice(0, 100);
}

function defaultStockQuery(
  target: SlotTarget,
  chapter: EbookChapter | null,
  niche: string,
): string {
  if (target.target === "cover") {
    return cleanQuery("", `${niche} editorial still life`);
  }
  return cleanQuery("", `${chapter?.title ?? niche} ${niche}`);
}

function defaultPixabayType(style: VisualStyleId, requested: unknown): PixabayImageType {
  if (isPixabayImageType(requested)) return requested;
  if (style === "editorial_illustration") return "illustration";
  return "all";
}

function defaultCaption(
  target: SlotTarget,
  chapter: EbookChapter | null,
  project: EbookProject,
  requested: unknown,
): string {
  const typed = typeof requested === "string" ? requested.replace(/\s+/g, " ").trim() : "";
  if (typed) return truncate(typed, 150);
  if (target.target === "cover") {
    return truncate(project.outline?.subtitle || project.outline?.core_promise || "", 150);
  }
  return truncate(chapter?.summary || chapter?.title || "", 150);
}

function parseProviderOverride(value: unknown): ImageProviderId | "auto" {
  if (value === "auto" || value == null || value === "") return "auto";
  if (isImageProviderId(value)) return value;
  return "auto";
}

/** Reports live configured status for Cloudflare FLUX, Pixabay, Unsplash & Pollinations. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;
    await context.params;
    const pool = await getImagePoolCredentials(auth.viewer.userId);
    return okResponse({
      providers: [
        { id: "cloudflare", label: "Cloudflare FLUX", configured: Boolean(pool.cloudflare), keyless: false },
        { id: "pixabay", label: "Pixabay", configured: Boolean(pool.pixabay), keyless: false },
        { id: "unsplash", label: "Unsplash", configured: Boolean(pool.unsplash), keyless: false },
        { id: "pollinations", label: "Pollinations", configured: true, keyless: !pool.pollinations },
      ],
    });
  } catch (error) {
    return errorResponse(messageOf(error) || "Could not load visual providers.", 400);
  }
}

/**
 * One visual slot at a time. Every action touches only the cover or the single
 * chapter named in the body, so neighbouring chapters keep their artwork and
 * chart blocks untouched.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;

    const storeLookup = apiStore();

    if ("response" in storeLookup) return storeLookup.response;

    const store = storeLookup.store;
    const project = await store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);
    if (!project.outline) {
      return errorResponse("Generate the outline before designing visuals.", 400);
    }

    const body = (await readJsonBody<SlotBody>(request)) ?? {};
    const target = parseSlotTarget(body);
    if (!target) return errorResponse("Choose the cover or a valid chapter slot.", 400);
    if (!isSlotAction(body.action)) return errorResponse("Unknown visual action.", 400);
    const action = body.action;

    const chapters = await store.listChapters(auth.viewer.userId, id);
    let chapter: EbookChapter | null = null;
    if (target.target === "chapter") {
      chapter = chapters.find((item) => item.chapterIndex === target.chapterIndex) ?? null;
      if (!chapter) {
        return errorResponse(`Chapter ${target.chapterIndex} was not found.`, 404);
      }
    }

    const niche =
      project.selectedTopic || project.nicheQuery || project.outline.title || "field guide";
    const topicText = [
      project.outline.title,
      project.outline.subtitle,
      project.selectedTopic,
      project.nicheQuery,
    ]
      .filter(Boolean)
      .join(" ");
    const artDirection = project.artDirection ?? autoArtDirection(topicText);
    const style = isVisualStyleId(body.style)
      ? body.style
      : chapter?.featureImageStyle ?? project.visualStyle ?? DEFAULT_VISUAL_STYLE;
    const caption = defaultCaption(target, chapter, project, body.caption);
    const pool = await getImagePoolCredentials(auth.viewer.userId);
    const stockQuery = defaultStockQuery(target, chapter, niche);

    if (
      action === "search_pixabay" ||
      (action === "pick_pixabay" && !body.pixabayPhotoUrl && !body.imageUrl)
    ) {
      const query = cleanQuery(body.pixabayQuery, stockQuery);
      const imageType = defaultPixabayType(style, body.pixabayImageType);
      const result = await searchPixabayChoices({
        apiKey: pool.pixabay,
        query,
        imageType,
        orientation: target.target === "cover" ? "vertical" : "horizontal",
      });
      if (!result.configured) {
        return errorResponse(
          result.error ?? "Add a Pixabay API key in Settings → Media & PDF to browse photos & illustrations.",
          400,
          { configured: false, query, imageType, photos: [] },
        );
      }
      return okResponse({
        target,
        query,
        imageType,
        configured: true,
        photos: result.photos,
        note: result.error ?? null,
      });
    }

    if (
      action === "search_unsplash" ||
      (action === "pick_unsplash" && !body.unsplashPhotoUrl && !body.imageUrl)
    ) {
      const query = cleanQuery(body.unsplashQuery, stockQuery);
      const result = await searchUnsplashChoices({
        apiKey: pool.unsplash,
        query,
        orientation: target.target === "cover" ? "portrait" : "landscape",
      });
      if (!result.configured) {
        return errorResponse(
          result.error ?? "Add an Unsplash Access Key in Settings → Media & PDF to browse photos.",
          400,
          { configured: false, query, photos: [] },
        );
      }
      return okResponse({
        target,
        query,
        configured: true,
        photos: result.photos,
        note: result.error ?? null,
      });
    }

    let artwork: SlotArtwork;
    let savedPrompt: string | null = chapter?.featureImagePrompt ?? null;
    if (action === "upload") {
      const imageUrl = await normalizeUploadedImage(body.imageDataUrl);
      artwork = {
        imageUrl,
        source: "upload",
        model: "sharp-upload",
        caption,
        errors: [],
      };
    } else if (action === "select_pixabay" || action === "pick_pixabay") {
      const chosen = body.pixabayPhotoUrl ?? body.imageUrl;
      const imageUrl = await downloadPixabayImage(chosen);
      artwork = {
        imageUrl,
        source: "pixabay",
        model: "pixabay-embedded",
        caption,
        note: "Pixabay commercial-free image, downloaded and embedded as base64 for print.",
        errors: [],
      };
    } else if (action === "select_unsplash" || action === "pick_unsplash") {
      const chosen = body.unsplashPhotoUrl ?? body.imageUrl;
      const imageUrl = await downloadUnsplashImage(chosen);
      artwork = {
        imageUrl,
        source: "unsplash",
        model: "unsplash-editorial-photo",
        caption,
        note: "Unsplash editorial photo, downloaded and embedded as base64 for print.",
        errors: [],
      };
    } else if (action === "remove") {
      artwork = {
        imageUrl: "",
        source: "typographic",
        model: "typographic-divider",
        caption: "",
        note: "Switched this slot to a clean typographic opener.",
        errors: [],
      };
    } else {
      const prompt = buildVisualPrompt({
        target: target.target,
        bookTitle: project.outline.title,
        bookSubtitle: project.outline.subtitle,
        niche,
        theme: project.designTheme,
        artDirection,
        chapter: chapter
          ? {
              chapterIndex: chapter.chapterIndex,
              title: chapter.title,
              summary: chapter.summary,
            }
          : null,
        style,
        customPrompt: typeof body.customPrompt === "string" ? body.customPrompt : null,
      });
      savedPrompt = prompt;
      artwork = await generateSlotArtwork({
        prompt,
        stockQuery: cleanQuery(body.pixabayQuery ?? body.unsplashQuery, stockQuery),
        caption,
        style,
        credentials: {
          cloudflare: pool.cloudflare,
          pixabay: pool.pixabay,
          unsplash: pool.unsplash,
          pollinations: pool.pollinations,
        },
        providerOverride: parseProviderOverride(body.providerOverride),
        orientation: target.target === "cover" ? "portrait" : "landscape",
      });
    }

    const saved = await persistSlotArtwork({
      store,
      userId: auth.viewer.userId,
      projectId: id,
      target,
      artwork,
      style,
      prompt: savedPrompt,
    });

    return okResponse({
      target,
      slot: {
        target: target.target,
        chapterIndex: target.target === "chapter" ? target.chapterIndex : null,
        imageUrl: artwork.imageUrl,
        caption: artwork.caption,
        source: artwork.source,
        model: artwork.model,
        badge: slotSourceBadge(artwork.source, style),
        style,
        note: artwork.note ?? null,
      },
      project: saved.project,
      chapters: saved.chapters,
      chapter: saved.chapter,
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "The visual slot could not be updated.",
      400,
    );
  }
}
