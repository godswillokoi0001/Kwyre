import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf, okResponse } from "@/lib/api";
import { isValidPdfBuffer } from "@/lib/pdf/browserRender";
import { exportProjectPdf } from "@/lib/pdf/export";
import { getStore } from "@/lib/store";
import { slugify } from "@/lib/text";
import { isCoverLayoutId } from "@/lib/cover/layouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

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
    if (!project.outline) return errorResponse("Generate the outline before exporting.", 400);

    const chapters = await store.listChapters(auth.viewer.userId, id);
    const written = chapters.filter((chapter) => chapter.status === "done");
    if (written.length === 0) {
      return errorResponse("Write at least one chapter before exporting a PDF.", 400);
    }

    let requestedLayout: unknown;
    try {
      requestedLayout = (await request.json() as { coverLayout?: unknown }).coverLayout;
    } catch {
      requestedLayout = undefined;
    }

    const coverLayout = isCoverLayoutId(requestedLayout) ? requestedLayout : undefined;
    const result = await exportProjectPdf({
      userId: auth.viewer.userId,
      project,
      chapters: written,
      coverLayout,
    });

    const previewUrl = `/api/ebooks/${project.id}/preview-html?print=1${coverLayout ? `&layout=${coverLayout}` : ""}`;

    if (result.mode === "error" || (result.pdf && !isValidPdfBuffer(result.pdf, 2048))) {
      return errorResponse(
        result.error ||
          "PDF rendering failed integrity validation (%PDF- / %%EOF check). Open the Print Preview to Save as PDF cleanly.",
        502,
        { previewUrl, badge: result.badge },
      );
    }

    if (result.pdf && isValidPdfBuffer(result.pdf, 2048)) {
      const filename = `${slugify(project.outline.title) || "ebook"}.pdf`;
      return new NextResponse(new Uint8Array(result.pdf) as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": String(result.pdf.byteLength),
          "Cache-Control": "no-store",
          "X-PDF-Source": result.badge,
          ...(result.publicUrl ? { "X-PDF-URL": result.publicUrl } : {}),
        },
      });
    }

    return okResponse({
      mode: result.mode,
      badge: result.badge,
      note: result.note ?? null,
      previewUrl,
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "PDF export failed. Open the print view and use Save as PDF.",
      500,
    );
  }
}
