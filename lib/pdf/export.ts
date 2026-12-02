import type { EbookChapter, EbookProject } from "@/lib/types";
import { getCloudflareCredential } from "@/lib/settings";
import { slugify } from "@/lib/text";
import { getStore } from "@/lib/store";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { renderPdfWithCloudflare } from "./browserRender";
import { renderEbookHtml, type RenderChapter } from "./ebookTemplate";
import { autoArtDirection } from "./artDirection";
import type { CoverLayoutId } from "@/lib/cover/layouts";

export function toRenderChapters(chapters: EbookChapter[]): RenderChapter[] {
  return chapters
    .map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: chapter.title,
      summary: chapter.summary,
      contentMarkdown: chapter.contentMarkdown,
      keyTakeaways: chapter.keyTakeaways,
      actionChecklist: chapter.actionChecklist,
      citations: chapter.citations,
      visualSvg: null,
      featureImageUrl: chapter.featureImageUrl,
      featureCaption: chapter.featureCaption,
      heroImageUrl: chapter.heroImageUrl,
      chapterVisuals: chapter.chapterVisuals,
    }))
    .sort((a, b) => a.chapterIndex - b.chapterIndex);
}

export function buildProjectHtml(
  project: EbookProject,
  chapters: EbookChapter[],
  options: {
    preview?: { badge: string; note?: string } | null;
    autoPrint?: boolean;
    coverLayout?: CoverLayoutId;
  } = {},
): string {
  const outline = project.outline;
  // Default is Auto-Matched to Topic: a stored palette wins, otherwise the
  // topic matcher picks a WCAG-checked palette and Google font pair.
  const artDirection =
    project.artDirection ??
    autoArtDirection(
      [outline?.title, outline?.subtitle, project.selectedTopic, project.nicheQuery]
        .filter(Boolean)
        .join(" "),
    );
  return renderEbookHtml({
    title: outline?.title || project.selectedTopic || "Untitled Field Guide",
    subtitle:
      outline?.subtitle ||
      project.corePromise ||
      "A practical, step-by-step guide built for immediate execution.",
    authorName: project.authorName ?? undefined,
    targetBuyer: project.targetBuyer ?? outline?.target_buyer ?? undefined,
    corePromise: project.corePromise ?? outline?.core_promise ?? undefined,
    theme: project.designTheme,
    artDirection,
    coverImageUrl: project.coverImageUrl,
    coverLayout: options.coverLayout,
    chapters: toRenderChapters(chapters),
    sources: [],
    preview: options.preview ?? null,
    autoPrint: options.autoPrint,
  });
}

export interface PdfExportResult {
  mode: "cloudflare" | "print";
  badge: string;
  note?: string;
  pdf?: Buffer;
  storagePath?: string;
  publicUrl?: string;
}

export async function exportProjectPdf(input: {
  userId: string;
  project: EbookProject;
  chapters: EbookChapter[];
  coverLayout?: CoverLayoutId;
}): Promise<PdfExportResult> {
  const html = buildProjectHtml(input.project, input.chapters, {
    coverLayout: input.coverLayout,
  });
  const cloudflare = await getCloudflareCredential(input.userId);

  if (!cloudflare) {
    return {
      mode: "print",
      badge: "Instant Browser Print",
      note: "Cloudflare Browser Run is not configured, so the print view is ready to save as PDF.",
    };
  }

  let pdf: Buffer;
  try {
    pdf = await renderPdfWithCloudflare({
      html,
      accountId: cloudflare.accountId,
      apiToken: cloudflare.apiToken,
    });
  } catch (error) {
    return {
      mode: "print",
      badge: "Instant Browser Print",
      note: `${error instanceof Error ? error.message : "Cloudflare PDF failed."} Open the print view and choose Save as PDF.`,
    };
  }

  let storagePath: string | undefined;
  let publicUrl: string | undefined;
  const admin = createSupabaseAdmin();
  if (admin) {
    try {
      const path = `pdfs/${input.userId}/${slugify(input.project.id)}-${Date.now()}.pdf`;
      const upload = await admin.storage.from("ebooks").upload(path, pdf, {
        contentType: "application/pdf",
        upsert: true,
      });
      if (!upload.error) {
        storagePath = path;
        const { data } = admin.storage.from("ebooks").getPublicUrl(path);
        publicUrl = data.publicUrl;
        const store = getStore();
        await store.updateProject(input.userId, input.project.id, {
          pdfStoragePath: path,
          pdfPublicUrl: publicUrl,
          status: "ready",
        });
      }
    } catch {
      // Storage is optional; the binary still downloads from this response.
    }
  }

  return {
    mode: "cloudflare",
    badge: "Cloudflare Browser Run",
    pdf,
    storagePath,
    publicUrl,
  };
}
