import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf } from "@/lib/api";
import { isCoverLayoutId, renderCoverPreviewDocument } from "@/lib/cover/layouts";
import { editorialArtworkDataUrl } from "@/lib/cover/editorialArtwork";
import { magazineCss } from "@/lib/pdf/magazineCss";
import { getStore } from "@/lib/store";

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

    const layoutValue = new URL(request.url).searchParams.get("layout");
    const layout = isCoverLayoutId(layoutValue) ? layoutValue : "stripe_press";
    const imageUrl = project.coverImageUrl || editorialArtworkDataUrl({
      seed: `${project.outline?.title || project.selectedTopic || "cover"}:${project.designTheme}:cover`,
      theme: project.designTheme,
      aspect: "cover",
    });
    const html = renderCoverPreviewDocument({
      title: project.outline?.title || project.selectedTopic || "Untitled Field Guide",
      subtitle: project.outline?.subtitle || project.corePromise || "A practical field guide.",
      theme: project.designTheme,
      imageUrl,
      targetBuyer: project.targetBuyer || undefined,
      corePromise: project.corePromise || project.outline?.core_promise,
      layout,
    }, magazineCss(project.designTheme));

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
