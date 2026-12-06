import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { generateCover } from "@/lib/cover/cover";
import { getImagePoolCredentials } from "@/lib/settings";
import { isCoverLayoutId } from "@/lib/cover/layouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  if (!project.outline) return errorResponse("Generate the outline before designing a cover.", 400);

  try {
    let requestedLayout: unknown;
    try {
      requestedLayout = (await request.json() as { coverLayout?: unknown }).coverLayout;
    } catch {
      requestedLayout = undefined;
    }
    const pool = await getImagePoolCredentials(auth.viewer.userId);
    const cover = await generateCover({
      title: project.outline.title,
      subtitle: project.outline.subtitle,
      theme: project.designTheme,
      targetBuyer: project.targetBuyer ?? undefined,
      niche: project.selectedTopic || project.nicheQuery || project.outline.title,
      layout: isCoverLayoutId(requestedLayout) ? requestedLayout : undefined,
      cloudflare: pool.cloudflare,
      pixabay: pool.pixabay,
      unsplash: pool.unsplash,
      pollinations: pool.pollinations,
    });

    const status = project.status === "ready" ? "ready" : "designed";
    const updated = await store.updateProject(auth.viewer.userId, id, {
      coverImageUrl: cover.imageUrl || null,
      coverImageSource: cover.imageUrl ? cover.source : null,
      status,
    });

    return okResponse({
      imageUrl: cover.imageUrl,
      source: cover.source,
      model: cover.model,
      note: cover.note ?? null,
      project: updated,
    });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
