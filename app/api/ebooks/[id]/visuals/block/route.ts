import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import {
  extractVisualBlocks,
  removeVisualBlocks,
  upsertVisualBlock,
  validateVisualBlock,
} from "@/lib/pdf/visualBlocks";
import {
  buildChapterVisualBlock,
  isVisualBlockType,
} from "@/lib/visuals/chartBuilder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const ACTIONS = ["regenerate", "update", "remove"] as const;

type BlockAction = (typeof ACTIONS)[number];

interface BlockBody {
  chapterIndex?: unknown;
  action?: unknown;
  blockType?: unknown;
  visualBlock?: unknown;
}

function isBlockAction(value: unknown): value is BlockAction {
  return typeof value === "string" && (ACTIONS as readonly string[]).includes(value);
}

/**
 * Regenerates, edits, or removes only one chapter's structured HTML/CSS chart.
 * Nothing is written as raw SVG: the fenced JSON block is the single source of
 * truth and the print template renders it.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;

    const body = (await readJsonBody<BlockBody>(request)) ?? {};
    const index =
      typeof body.chapterIndex === "number"
        ? body.chapterIndex
        : Number(body.chapterIndex);
    if (!Number.isInteger(index) || index < 1) {
      return errorResponse("Choose a valid chapter for the chart.", 400);
    }
    if (!isBlockAction(body.action)) {
      return errorResponse("Unknown chart action.", 400);
    }

    const storeLookup = apiStore();

    if ("response" in storeLookup) return storeLookup.response;

    const store = storeLookup.store;
    const project = await store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);

    const chapters = await store.listChapters(auth.viewer.userId, id);
    const chapter = chapters.find((item) => item.chapterIndex === index);
    if (!chapter) return errorResponse(`Chapter ${index} was not found.`, 404);

    const existing = extractVisualBlocks(chapter.contentMarkdown).blocks;
    let markdown = chapter.contentMarkdown;
    let note: string | null = null;

    if (body.action === "remove") {
      markdown = removeVisualBlocks(markdown);
      note = "Chart removed. The chapter prose and every other chapter are untouched.";
    } else if (body.action === "update") {
      const block = validateVisualBlock(body.visualBlock);
      if (!block) {
        return errorResponse(
          "That chart needs a title and 2–6 real data points. Nothing was saved.",
          400,
        );
      }
      markdown = upsertVisualBlock(markdown, block);
      note = "Chart updated inline.";
    } else {
      const requested = isVisualBlockType(body.blockType)
        ? body.blockType
        : existing[0]?.kind ?? "bar_chart";
      const built = buildChapterVisualBlock(chapter, requested);
      if (!built) {
        return errorResponse(
          "This chapter does not have enough material for a clean chart yet. Write or regenerate the chapter first.",
          400,
        );
      }
      markdown = upsertVisualBlock(markdown, built.block);
      note = built.note ?? `Chart regenerated as a ${built.block.kind.replace(/_/g, " ")}.`;
    }

    const updated = await store.updateChapter(auth.viewer.userId, id, index, {
      contentMarkdown: markdown,
      visualSvg: null,
    });

    return okResponse({
      chapter: updated,
      blocks: extractVisualBlocks(updated.contentMarkdown).blocks,
      note,
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "The chapter chart could not be updated.",
      400,
    );
  }
}
