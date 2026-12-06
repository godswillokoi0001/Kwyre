import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { getImagePoolCredentials } from "@/lib/settings";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { generateMagazineVisuals } from "@/lib/visuals/generateVisuals";
import { isCoverLayoutId } from "@/lib/cover/layouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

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
    if (!project.outline) return errorResponse("Generate the outline before visuals.", 400);

    const chapters = await store.listChapters(auth.viewer.userId, id);
    if (chapters.length === 0) {
      return errorResponse("Generate the chapter plan before visuals.", 400);
    }

    let requestedLayout: unknown;
    try {
      requestedLayout = (await request.json() as { coverLayout?: unknown }).coverLayout;
    } catch {
      requestedLayout = undefined;
    }

    const topicText = [
      project.outline.title,
      project.outline.subtitle,
      project.selectedTopic,
      project.nicheQuery,
    ]
      .filter(Boolean)
      .join(" ");
    const artDirection = project.artDirection ?? autoArtDirection(topicText);

    const input = {
      title: project.outline.title,
      subtitle: project.outline.subtitle,
      niche: project.selectedTopic || project.nicheQuery || project.outline.title,
      theme: project.designTheme,
      artDirection,
      targetBuyer: project.targetBuyer ?? project.outline.target_buyer,
      coverLayout: isCoverLayoutId(requestedLayout) ? requestedLayout : undefined,
      chapters: chapters.map((chapter) => ({
        chapterIndex: chapter.chapterIndex,
        title: chapter.title,
        summary: chapter.summary,
      })),
    };

    let fallbackNote: string | null = null;
    let pool = {
      cloudflare: null as { accountId: string; apiToken: string } | null,
      pixabay: null as string | null,
      unsplash: null as string | null,
      pollinations: null as string | null,
    };
    try {
      pool = await getImagePoolCredentials(auth.viewer.userId);
    } catch (error) {
      fallbackNote = `Credentials unavailable, using keyless Pollinations: ${messageOf(error)}`;
    }

    let visuals;
    try {
      visuals = await generateMagazineVisuals({
        ...input,
        cloudflare: pool.cloudflare,
        pixabay: pool.pixabay,
        unsplash: pool.unsplash,
        pollinations: pool.pollinations,
      });
    } catch (error) {
      fallbackNote = `Visual generator fell back to typographic artwork: ${messageOf(error)}`;
      visuals = await generateMagazineVisuals({
        ...input,
        cloudflare: null,
        includePollinations: false,
      });
    }

    const status = project.status === "ready" ? "ready" : "designed";
    const updatedProject = await store.updateProject(auth.viewer.userId, id, {
      coverImageUrl: visuals.cover.imageUrl || null,
      coverImageSource: visuals.cover.imageUrl ? visuals.cover.source : null,
      status,
    });

    const updatedChapters = [];
    for (const feature of visuals.features) {
      const chapter = await store.updateChapter(auth.viewer.userId, id, feature.chapterIndex, {
        featureImageUrl: feature.imageUrl,
        featureCaption: feature.caption,
        featureImageSource: feature.imageUrl ? feature.source : null,
      });
      updatedChapters.push({
        ...chapter,
        featureImageUrl: feature.imageUrl,
        featureCaption: feature.caption,
      });
    }

    const allSources = [visuals.cover.source, ...visuals.features.map((f) => f.source)];
    const counts = {
      flux: allSources.filter((s) => s === "flux").length,
      pixabay: allSources.filter((s) => s === "pixabay").length,
      unsplash: allSources.filter((s) => s === "unsplash").length,
      pollinations: allSources.filter((s) => s === "pollinations").length,
      typographic: visuals.features.filter((f) => f.source === "typographic").length,
    };

    const engine =
      counts.flux > 0
        ? "cloudflare-flux"
        : counts.pixabay > 0
          ? "pixabay"
          : counts.unsplash > 0
            ? "unsplash"
            : counts.pollinations > 0
              ? "pollinations"
              : "typographic";

    return okResponse({
      cover: visuals.cover,
      features: visuals.features,
      project: updatedProject,
      chapters: updatedChapters,
      engine,
      counts,
      note: fallbackNote,
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "Visual generation failed. You can still export with generated fallback artwork.",
      500,
    );
  }
}
