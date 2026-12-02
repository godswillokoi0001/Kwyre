import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf } from "@/lib/api";
import { isCoverLayoutId, renderCoverPreviewDocument } from "@/lib/cover/layouts";
import { magazineCss } from "@/lib/pdf/magazineCss";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { buildDesignSpec, designSpecToArtDirection } from "@/lib/pdf/archetypes";
import { getStore } from "@/lib/store";
import { isEditorialArchetypeId } from "@/lib/types";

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
    const project = await getStore().getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);

    const searchParams = new URL(request.url).searchParams;
    const layoutValue = searchParams.get("layout");
    const archetypeParam = searchParams.get("archetype");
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
      (!requestedArchetype || project.designSpec.archetype === requestedArchetype)
        ? project.designSpec
        : buildDesignSpec({
            topicText,
            title,
            subtitle,
            niche,
            seed: project.artDirection?.seed ?? 0,
            archetype: requestedArchetype,
          });

    const artDirection =
      project.artDirection ??
      designSpecToArtDirection(designSpec, topicText) ??
      autoArtDirection(topicText);

    const html = renderCoverPreviewDocument(
      {
        title,
        subtitle,
        authorName: project.authorName ?? undefined,
        theme: project.designTheme,
        archetype: layout ? undefined : designSpec.archetype,
        eyebrow: designSpec.eyebrow,
        niche,
        imageUrl: project.coverImageUrl ?? "",
        targetBuyer: project.targetBuyer || undefined,
        corePromise: project.corePromise || project.outline?.core_promise,
        layout,
      },
      magazineCss(project.designTheme, artDirection, designSpec.archetype, designSpec),
    );

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(messageOf(error) || "The cover preview could not be prepared.", 500);
  }
}
