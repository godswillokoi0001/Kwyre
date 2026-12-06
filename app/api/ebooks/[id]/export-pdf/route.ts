import { NextResponse } from "next/server";
import { apiViewer, errorResponse, messageOf, okResponse, apiStore } from "@/lib/api";
import { describePdf, validatePdfDocument } from "@/lib/pdf/validate";
import { exportProjectPdf, selectPublicationChapters } from "@/lib/pdf/export";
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

    const storeLookup = apiStore();

    if ("response" in storeLookup) return storeLookup.response;

    const store = storeLookup.store;
    const project = await store.getProject(auth.viewer.userId, id);
    if (!project) return errorResponse("Project not found.", 404);
    if (!project.outline) return errorResponse("Generate the outline before exporting.", 400);

    const chapters = await store.listChapters(auth.viewer.userId, id);
    // Same selection the preview uses — no more "preview one book, download another".
    const written = selectPublicationChapters(chapters);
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

    if (result.pdf) {
      const validation = await validatePdfDocument(result.pdf, {
        requireA4: true,
        requireText: true,
      });
      if (!validation.ok) {
        return errorResponse(
          `PDF rendering failed integrity validation: ${validation.problems.join(" ")}`,
          502,
          { previewUrl, badge: result.badge, issues: result.issues ?? [] },
        );
      }

      const filename = `${slugify(project.outline.title) || "ebook"}.pdf`;
      return new NextResponse(new Uint8Array(result.pdf) as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": String(result.pdf.byteLength),
          "Cache-Control": "no-store",
          "X-PDF-Source": result.badge,
          "X-PDF-Pages": String(validation.inspection.pageCount),
          "X-PDF-Page-Size": validation.inspection.sizes[0]
            ? `${validation.inspection.sizes[0].widthPt}x${validation.inspection.sizes[0].heightPt}pt`
            : "unknown",
          "X-PDF-Text-Layer": validation.inspection.hasTextOperators ? "yes" : "no",
          "X-PDF-Summary": describePdf(validation.inspection),
          ...(result.publicUrl ? { "X-PDF-URL": result.publicUrl } : {}),
        },
      });
    }

    if (result.mode === "error") {
      return errorResponse(
        result.error || "PDF rendering failed. Open the Print Preview to Save as PDF cleanly.",
        502,
        { previewUrl, badge: result.badge, issues: result.issues ?? [] },
      );
    }

    return okResponse({
      mode: result.mode,
      badge: result.badge,
      note: result.note ?? null,
      previewUrl,
      issues: result.issues ?? [],
    });
  } catch (error) {
    return errorResponse(
      messageOf(error) || "PDF export failed. Open the print view and use Save as PDF.",
      500,
    );
  }
}
