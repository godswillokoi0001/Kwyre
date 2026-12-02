import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { getCloudflareCredential, resolveCredential } from "@/lib/settings";
import { getStore } from "@/lib/store";
import type { EbookChapter, EbookProject } from "@/lib/types";
import { truncate } from "@/lib/text";
import {
  buildVisualPrompt,
  downloadPexelsImage,
  generateSlotArtwork,
  normalizeUploadedImage,
  parseSlotTarget,
  persistSlotArtwork,
  searchPexelsChoices,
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
  "search_pexels",
  "select_pexels",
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
  pexelsQuery?: unknown;
  imageDataUrl?: unknown;
  pexelsPhotoUrl?: unknown;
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
  return (text || fallback).slice(0, 110);
}

function defaultPexelsQuery(
  target: SlotTarget,
  chapter: EbookChapter | null,
  niche: string,
): string {
  if (target.target === "cover") {
    return cleanQuery("", `${niche} editorial still life natural light`);
  }
  return cleanQuery(
    "",
    `${chapter?.title ?? niche} ${niche} editorial photography natural light`,
  );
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

/**
 * One visual slot at a time. Every action touches only the cover or the single
 * chapter named in the body, so the other chapters keep their artwork and their
 * chart blocks exactly as they were.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;

    const store = getStore();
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

    if (action === "search_pexels") {
      const pexels = await resolveCredential(auth.viewer.userId, "pexels");
      const query = cleanQuery(
        body.pexelsQuery,
        defaultPexelsQuery(target, chapter, niche),
      );
      const result = await searchPexelsChoices({
        apiKey: pexels?.apiKey ?? null,
        query,
        orientation: target.target === "cover" ? "portrait" : "landscape",
      });
      if (!result.configured) {
        return errorResponse(
          result.error ?? "Add a Pexels API key in Settings to browse photos.",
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
    } else if (action === "select_pexels") {
      const chosen = body.pexelsPhotoUrl ?? body.imageUrl;
      const imageUrl = await downloadPexelsImage(chosen);
      artwork = {
        imageUrl,
        source: "pexels",
        model: "pexels-editorial-photo",
        caption,
        note: "Pexels editorial photo, converted for crisp print.",
        errors: [],
      };
    } else if (action === "remove") {
      artwork = {
        imageUrl: "",
        source: "typographic",
        model: "typographic-divider",
        caption: "",
        note: "Switched this slot to a minimal typographic divider.",
        errors: [],
      };
    } else {
      const [cloudflare, pexels] = await Promise.all([
        getCloudflareCredential(auth.viewer.userId),
        resolveCredential(auth.viewer.userId, "pexels"),
      ]);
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
        caption,
        style,
        cloudflare,
        pexels: pexels?.apiKey ?? null,
        pexelsQuery: cleanQuery(body.pexelsQuery, defaultPexelsQuery(target, chapter, niche)),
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
