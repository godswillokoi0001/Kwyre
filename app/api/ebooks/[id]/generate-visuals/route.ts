import { apiViewer, errorResponse, messageOf, okResponse } from "@/lib/api";
import { getCloudflareCredential, resolveCredential } from "@/lib/settings";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { getStore } from "@/lib/store";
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

    const store = getStore();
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
    let cloudflare: { accountId: string; apiToken: string } | null = null;
    let pexels: string | null = null;
    try {
      const [cloudflareCredential, pexelsCredential] = await Promise.all([
        getCloudflareCredential(auth.viewer.userId),
        resolveCredential(auth.viewer.userId, "pexels"),
      ]);
      cloudflare = cloudflareCredential;
      pexels = pexelsCredential?.apiKey ?? null;
    } catch (error) {
      fallbackNote = `Cloudflare credentials unavailable: ${messageOf(error)}`;
    }

    let visuals;
    try {
      visuals = await generateMagazineVisuals({ ...input, cloudflare, pexels });
    } catch (error) {
      fallbackNote = `Visual generator fell back to zero-cost artwork: ${messageOf(error)}`;
      visuals = await generateMagazineVisuals({ ...input, cloudflare: null, pexels: null });
    }

    const status = project.status === "ready" ? "ready" : "designed";
    const updatedProject = await store.updateProject(auth.viewer.userId, id, {
      // An empty image means the typographic cover; store null, not "".
      coverImageUrl: visuals.cover.imageUrl || null,
      coverImageSource: visuals.cover.imageUrl ? visuals.cover.source : null,
      status,
    });

    // Local JSON persistence is read-modify-write, so save chapter art one at a
    // time rather than racing several updates against the same file.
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

    const fluxCount =
      visuals.features.filter((feature) => feature.source === "flux").length +
      (visuals.cover.source === "flux" ? 1 : 0);
    const pexelsCount =
      visuals.features.filter((feature) => feature.source === "pexels").length +
      (visuals.cover.source === "pexels" ? 1 : 0);
    const typographicCount = visuals.features.filter(
      (feature) => feature.source === "typographic",
    ).length;

    return okResponse({
      cover: visuals.cover,
      features: visuals.features,
      project: updatedProject,
      chapters: updatedChapters,
      engine:
        fluxCount > 0 ? "cloudflare-flux" : pexelsCount > 0 ? "pexels-photo" : "typographic",
      counts: { flux: fluxCount, pexels: pexelsCount, typographic: typographicCount },
      note: fallbackNote,
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "Visual generation failed. You can still export with generated fallback artwork.",
      500,
    );
  }
}
