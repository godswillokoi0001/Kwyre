import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { countWords } from "@/lib/text";
import type { Citation } from "@/lib/types";
import type { ChapterPatch } from "@/lib/store/types";
import { extractCitations, stripUnknownLinks } from "@/lib/citations";
import { sanitizeChapterProse } from "@/lib/ebooks/sanitizeChapter";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ChapterBody {
  title?: unknown;
  summary?: unknown;
  contentMarkdown?: unknown;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; chapterIndex: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id, chapterIndex } = await context.params;
  const index = Number(chapterIndex);
  if (!Number.isInteger(index) || index < 1) return errorResponse("Invalid chapter index.", 400);

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);

  const body = await readJsonBody<ChapterBody>(request);
  if (!body || (typeof body.contentMarkdown !== "string" && typeof body.title !== "string")) {
    return errorResponse("Provide a chapter title or contentMarkdown.", 400);
  }

  const idea =
    project.research?.ideas.find((item) => item.topic === project.selectedTopic) ??
    project.research?.ideas[0];
  const patch: ChapterPatch = {};

  if (typeof body.title === "string" && body.title.trim()) {
    patch.title = body.title.trim().slice(0, 140);
  }
  if (typeof body.summary === "string") {
    patch.summary = body.summary.trim().slice(0, 320);
  }
  if (typeof body.contentMarkdown === "string") {
    const extracted = extractVisualBlocks(sanitizeChapterProse(body.contentMarkdown));
    const markdown = stripUnknownLinks(extracted.markdown, idea?.verified_sources ?? []);
    const citations: Citation[] = extractCitations(
      markdown,
      idea?.verified_sources ?? [],
    );
    patch.contentMarkdown = markdown;
    patch.citations = citations;
    // Visual blocks live inline in the markdown; raw SVG is never stored again.
    patch.visualSvg = null;
  }

  const chapter = await store.updateChapter(auth.viewer.userId, id, index, patch);

  const chapters = await store.listChapters(auth.viewer.userId, id);
  const wordCount = chapters.reduce(
    (sum, item) => sum + countWords(item.contentMarkdown),
    0,
  );
  await store.updateProject(auth.viewer.userId, id, { wordCount });

  return okResponse({ chapter, wordCount });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; chapterIndex: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id, chapterIndex } = await context.params;
  const index = Number(chapterIndex);
  if (!Number.isInteger(index) || index < 1) return errorResponse("Invalid chapter index.", 400);
  try {
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const deleted = await storeLookup1.store.deleteChapter(auth.viewer.userId, id, index);
    if (!deleted) return errorResponse("Chapter not found.", 404);
    return okResponse({ deleted: true });
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Delete failed.", 400);
  }
}
