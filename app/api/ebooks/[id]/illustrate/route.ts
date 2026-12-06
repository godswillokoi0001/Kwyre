import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { isCoverLayoutId } from "@/lib/cover/layouts";
import { LLMGateway } from "@/lib/llm/gateway";
import {
  collectUsedBookImageHashes,
  illustrateChapter,
  illustrateCover,
  type VisualDensity,
} from "@/lib/media/creativeDirector";
import { isEditorialArchetypeId } from "@/lib/types";
import { getGatewayKeys, getImagePoolCredentials } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  let body: {
    scope?: unknown;
    chapterIndex?: unknown;
    density?: unknown;
    coverLayout?: unknown;
    archetype?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return errorResponse("Invalid JSON request body.", 400);
  }

  const scope = body.scope === "cover" || body.scope === "chapter" ? body.scope : null;
  if (!scope) {
    return errorResponse("scope must be 'cover' or 'chapter'.", 400);
  }

  const density: VisualDensity = body.density === "rich" ? "rich" : "balanced";

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);

  try {
    const credentials = await getImagePoolCredentials(auth.viewer.userId);

    if (scope === "cover") {
      if (!project.outline) {
        return errorResponse("Generate the outline before illustrating the cover.", 400);
      }

      const existingChapters = await store.listChapters(auth.viewer.userId, id);
      const excludeHashes = collectUsedBookImageHashes({ ...project, coverImageUrl: null }, existingChapters);

      const coverResult = await illustrateCover({
        project,
        credentials,
        layout: isCoverLayoutId(body.coverLayout) ? body.coverLayout : undefined,
        archetype: isEditorialArchetypeId(body.archetype) ? body.archetype : undefined,
        excludeHashes,
      });

      const status = project.status === "ready" ? "ready" : "designed";
      const updatedProject = await store.updateProject(auth.viewer.userId, id, {
        coverImageUrl: coverResult.coverImageUrl || null,
        coverImageSource: coverResult.coverImageUrl ? coverResult.coverImageSource : null,
        coverImagePrompt: coverResult.coverImagePrompt,
        ...(isEditorialArchetypeId(body.archetype)
          ? { designArchetype: body.archetype }
          : {}),
        status,
      });

      return okResponse({
        scope: "cover",
        coverImageUrl: coverResult.coverImageUrl,
        coverImageSource: coverResult.coverImageSource,
        diagnostic: coverResult.diagnostic,
        project: updatedProject,
      });
    }

    const chapterIndex = Number(body.chapterIndex);
    if (!Number.isInteger(chapterIndex) || chapterIndex < 1) {
      return errorResponse("chapterIndex must be a positive integer.", 400);
    }

    const chapters = await store.listChapters(auth.viewer.userId, id);
    const chapter = chapters.find((item) => item.chapterIndex === chapterIndex);
    if (!chapter) return errorResponse("Chapter not found.", 404);

    const gatewayKeys = await getGatewayKeys(auth.viewer.userId);
    const gateway =
      gatewayKeys.length > 0
        ? new LLMGateway({
            keys: gatewayKeys,
            log: (entry) => store.logExecution(auth.viewer.userId, entry),
            maxAttempts: 2,
          })
        : null;

    const excludeHashes = collectUsedBookImageHashes(project, chapters, chapterIndex);
    const result = await illustrateChapter({
      project,
      chapter,
      credentials,
      density,
      gateway,
      excludeHashes,
    });

    const firstVisual = result.chapterVisuals[0] ?? null;
    const updatedChapter = await store.updateChapter(auth.viewer.userId, id, chapterIndex, {
      chapterVisuals: result.chapterVisuals,
      heroImageUrl: result.heroImageUrl,
      heroImageSource: result.heroImageSource,
      featureImageUrl: firstVisual?.dataUrl ?? null,
      featureImageSource: firstVisual?.source ?? null,
      featureCaption: firstVisual?.caption ?? null,
      contentMarkdown: result.contentMarkdown,
      visualSvg: null,
    });

    return okResponse({
      scope: "chapter",
      chapterIndex,
      chapter: updatedChapter,
      counts: result.counts,
      diagnostic: result.diagnostic,
    });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
