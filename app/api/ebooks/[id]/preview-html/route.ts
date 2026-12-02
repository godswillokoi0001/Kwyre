import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf } from "@/lib/api";
import { buildProjectHtml } from "@/lib/pdf/export";
import { getCloudflareCredential } from "@/lib/settings";
import { getStore } from "@/lib/store";
import { isCoverLayoutId } from "@/lib/cover/layouts";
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

    const store = getStore();
    const project = await store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);

    const chapters = await store.listChapters(auth.viewer.userId, id);
    const cloudflare = await getCloudflareCredential(auth.viewer.userId);
    const url = new URL(request.url);
    const autoPrint = url.searchParams.get("print") === "1";
    const requestedLayout = url.searchParams.get("layout");
    const requestedArchetype = url.searchParams.get("archetype");

    const html = buildProjectHtml(project, chapters, {
      preview: {
        badge: cloudflare ? "Cloudflare Browser Run ready" : "Instant Browser Print",
        note: cloudflare
          ? "Server PDF export is configured. This view also prints perfectly."
          : "No PDF key needed: use the button, then choose Save as PDF.",
      },
      autoPrint,
      coverLayout: isCoverLayoutId(requestedLayout) ? requestedLayout : undefined,
      archetype: isEditorialArchetypeId(requestedArchetype) ? requestedArchetype : undefined,
    });

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "The print preview could not be prepared.",
      500,
    );
  }
}
