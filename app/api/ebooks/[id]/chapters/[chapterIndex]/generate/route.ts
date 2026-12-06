import { apiViewer, errorResponse, messageOf, okResponse } from "@/lib/api";
import { extractCitations, stripUnknownLinks } from "@/lib/citations";
import {
  buildBookConsistencySheet,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { enforceEditorialContent } from "@/lib/ebooks/contentPolicy";
import { briefForProject, briefToPrompt } from "@/lib/ebooks/publicationBrief";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";
import {
  GatewayRefusalError,
  GatewayUnavailableError,
  LLMGateway,
} from "@/lib/llm/gateway";
import { WRITE_SYSTEM, buildChapterPrompt } from "@/lib/prompts";
import { getGatewayKeys } from "@/lib/settings";
import { getStore } from "@/lib/store";
import { countWords } from "@/lib/text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; chapterIndex: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id, chapterIndex } = await context.params;
  const index = Number(chapterIndex);
  if (!Number.isInteger(index) || index < 1) return errorResponse("Invalid chapter index.", 400);

  const store = getStore();
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  if (!project.outline) return errorResponse("Generate the outline before writing chapters.", 400);

  const chapters = await store.listChapters(auth.viewer.userId, id);
  const chapter = chapters.find((item) => item.chapterIndex === index);
  if (!chapter) return errorResponse("Chapter not found.", 404);

  const idea =
    project.research?.ideas.find((item) => item.topic === project.selectedTopic) ??
    project.research?.ideas[0];
  const sources = idea?.verified_sources ?? [];

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 4,
  });
  if (!gateway.configured) {
    return errorResponse(
      "Writing needs at least one free AI key. Add Google AI Studio, Cerebras, or Groq in Settings.",
      400,
    );
  }

  await store.updateChapter(auth.viewer.userId, id, index, { status: "writing" });

  try {
    const doneEarlier = chapters.filter((item) => item.chapterIndex < index && item.status === "done");
    const consistencySheet = buildBookConsistencySheet(doneEarlier);
    // The brief is established once per book and fitted to every chapter, so no
    // stage can reinterpret the subject on its own.
    const brief = briefForProject(project);
    const result = await gateway.complete({
      taskName: "write",
      system: WRITE_SYSTEM,
      prompt: buildChapterPrompt({
        outline: project.outline,
        chapterIndex: index,
        targetBuyer: project.targetBuyer ?? project.outline.target_buyer,
        corePromise: project.corePromise ?? project.outline.core_promise,
        theme: project.designTheme,
        previousChapters: doneEarlier.map((item) => item.title),
        consistencySheet,
        sources,
        researchNotes: idea?.core_pain,
        brief: briefToPrompt(brief),
        allowsCode: brief.allowsCode,
      }),
      maxTokens: 3_800,
      projectId: project.id,
    });

    const rawMarkdown = result.text
      .trim()
      .replace(/^```(?:markdown|md)?\s*/i, "")
      .replace(/\s*```$/i, "");
    const sanitized = sanitizeChapterProse(rawMarkdown);
    // Reader-facing publications never keep leaked source code: commentary is
    // kept as prose and the snippet is repaired before it is stored or printed.
    const editorial = enforceEditorialContent(sanitized, {
      title: project.outline.title,
      subtitle: project.outline.subtitle,
      niche: project.selectedTopic ?? project.nicheQuery,
      targetBuyer: project.targetBuyer ?? project.outline.target_buyer,
      corePromise: project.corePromise ?? project.outline.core_promise,
    });
    // Validates any structured visual block and strips every raw SVG before
    // the chapter is stored. Legacy SVG output is never printed again.
    const extracted = extractVisualBlocks(editorial.markdown);
    const markdown = stripUnknownLinks(extracted.markdown, sources);
    if (!markdown) throw new Error("The writer returned an empty chapter.");

    const citations = extractCitations(markdown, sources);
    const updated = await store.updateChapter(auth.viewer.userId, id, index, {
      contentMarkdown: markdown,
      citations,
      visualSvg: null,
      status: "done",
    });

    const fresh = await store.listChapters(auth.viewer.userId, id);
    const wordCount = fresh.reduce((sum, item) => sum + countWords(item.contentMarkdown), 0);
    const status =
      project.status === "designed" || project.status === "ready" ? project.status : "writing";
    await store.updateProject(auth.viewer.userId, id, { wordCount, status });

    return okResponse({
      chapter: updated,
      wordCount,
      provider: result.provider,
      model: result.model,
      latencyMs: result.latencyMs,
      fallbackHops: result.fallbackHops,
      contentPolicy: {
        codeAllowed: brief.allowsCode,
        removedCodeBlocks: editorial.removedBlocks,
      },
    });
  } catch (error) {
    await store.updateChapter(auth.viewer.userId, id, index, { status: "pending" });
    if (error instanceof GatewayRefusalError) {
      return errorResponse(error.message, 422, { refused: true, attempts: error.attempts });
    }
    const status = error instanceof GatewayUnavailableError ? 503 : 502;
    return errorResponse(messageOf(error), status, {
      attempts: error instanceof GatewayUnavailableError ? error.attempts : undefined,
    });
  }
}
