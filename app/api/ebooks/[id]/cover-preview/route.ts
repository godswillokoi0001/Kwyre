import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf, apiStore } from "@/lib/api";
import { isCoverLayoutId, renderCoverPreviewDocument } from "@/lib/cover/layouts";
import { magazineCss } from "@/lib/pdf/magazineCss";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { buildDesignSpec, designSpecToArtDirection } from "@/lib/pdf/archetypes";
import {
  blueprintById,
  buildBookModel,
  renderBlueprintCoverDocument,
} from "@/lib/pdf/blueprints";
import { countWords } from "@/lib/text";
import { isEditorialArchetypeId, isPublicationBlueprintId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await apiViewer();
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const project = await storeLookup1.store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);

    const searchParams = new URL(request.url).searchParams;
    const layoutValue = searchParams.get("layout");
    const archetypeParam = searchParams.get("archetype");
    const blueprintParam = searchParams.get("blueprint");
    const layout = isCoverLayoutId(layoutValue) ? layoutValue : undefined;

    const title = project.outline?.title || project.selectedTopic || "Untitled Edition";
    const subtitle =
      project.outline?.subtitle ||
      project.corePromise ||
      "Structured for rapid comprehension and immediate real-world execution.";
    const niche = project.selectedTopic || project.nicheQuery || title;
    const topicText = [title, subtitle, project.selectedTopic, project.nicheQuery]
      .filter(Boolean)
      .join(" ");

    const requestedArchetype = isEditorialArchetypeId(archetypeParam)
      ? archetypeParam
      : project.designSpec?.archetype ?? project.designArchetype ?? null;

    const designSpec =
      project.designSpec &&
      (!requestedArchetype || project.designSpec.archetype === requestedArchetype) &&
      (!isPublicationBlueprintId(blueprintParam) ||
        project.designSpec.blueprint === blueprintParam)
        ? project.designSpec
        : buildDesignSpec({
            topicText,
            title,
            subtitle,
            niche,
            seed: project.artDirection?.seed ?? 0,
            archetype: requestedArchetype,
            excludeBlueprint: isPublicationBlueprintId(blueprintParam)
              ? project.designSpec?.blueprint ?? null
              : null,
          });

    const artDirection = project.designSpec
      ? designSpecToArtDirection(designSpec, topicText)
      : project.artDirection ?? autoArtDirection(topicText);

    // Explicit layout requests still get the legacy 3D layout mockup.
    if (layout) {
      return new NextResponse(
        renderCoverPreviewDocument(
          {
            title,
            subtitle,
            authorName: project.authorName ?? undefined,
            theme: project.designTheme,
            archetype: undefined,
            eyebrow: designSpec.eyebrow,
            niche,
            imageUrl: project.coverImageUrl ?? "",
            targetBuyer: project.targetBuyer || undefined,
            corePromise: project.corePromise || project.outline?.core_promise,
            layout,
          },
          magazineCss(
            project.designTheme,
            artDirection,
            designSpec.archetype,
            designSpec,
            blueprintById(designSpec.blueprint),
          ),
        ),
        {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    // Default: the same blueprint cover that prints in the exported PDF.
    const blueprint = blueprintById(designSpec.blueprint);
    const outlineChapters = project.outline?.chapters ?? [];
    const book = buildBookModel({
      title,
      subtitle,
      authorName: project.authorName,
      eyebrow: designSpec.eyebrow,
      niche,
      targetBuyer: project.targetBuyer ?? "",
      corePromise: project.corePromise ?? project.outline?.core_promise ?? "",
      year: new Date().getFullYear(),
      totalWords: project.wordCount,
      coverImageUrl: project.coverImageUrl ?? "",
      palette: designSpec.palette,
      fonts: blueprint.fonts,
      chapters: outlineChapters.map((chapter) => ({
        chapterIndex: chapter.index,
        title: chapter.title,
        summary: chapter.summary,
        readMinutes: Math.max(1, Math.round(countWords(chapter.summary ?? "") / 220)),
      })),
    });

    const css = magazineCss(
      project.designTheme,
      artDirection,
      designSpec.archetype,
      designSpec,
      blueprint,
    );

    return new NextResponse(renderBlueprintCoverDocument({ blueprint, book, css }), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(messageOf(error) || "The cover preview could not be prepared.", 500);
  }
}
