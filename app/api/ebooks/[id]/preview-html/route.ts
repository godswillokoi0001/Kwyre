import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf, apiStore } from "@/lib/api";
import {
  buildProjectHtml,
  preparePublicationChapters,
  selectPublicationChapters,
} from "@/lib/pdf/export";
import { getCloudflareCredential } from "@/lib/settings";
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

    const storeLookup = apiStore();

    if ("response" in storeLookup) return storeLookup.response;

    const store = storeLookup.store;
    const project = await store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);

    const allChapters = await store.listChapters(auth.viewer.userId, id);
    // Preview and export share one selection rule: only finished chapters make
    // up the publication. Before anything is written, show the outline
    // scaffolding with an explicit label instead of pretending it is the book.
    const written = selectPublicationChapters(allChapters);
    const hasWritten = written.length > 0;
    const publication = preparePublicationChapters(
      project,
      hasWritten ? written : allChapters,
    );

    const cloudflare = await getCloudflareCredential(auth.viewer.userId);
    const url = new URL(request.url);
    const autoPrint = url.searchParams.get("print") === "1";
    const requestedLayout = url.searchParams.get("layout");
    const requestedArchetype = url.searchParams.get("archetype");

    const html = buildProjectHtml(project, publication, {
      preview: {
        badge: cloudflare ? "Cloudflare Browser Run ready" : "Instant Browser Print",
        note: hasWritten
          ? `This preview contains the same ${written.length} finished chapter(s) as the PDF export.`
          : "No chapters are finished yet, so this shows the outline scaffolding only. Export stays disabled until a chapter is written.",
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
        "X-Publication-Chapters": String(hasWritten ? written.length : 0),
      },
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "The print preview could not be prepared.",
      500,
    );
  }
}
