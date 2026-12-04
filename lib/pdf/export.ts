import type { EbookChapter, EbookProject, EditorialArchetypeId } from "@/lib/types";
import { getCloudflareCredential } from "@/lib/settings";
import { slugify } from "@/lib/text";
import { getStore } from "@/lib/store";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidPdfBuffer, renderPdfWithCloudflare } from "./browserRender";
import { renderEbookHtml, type RenderChapter } from "./ebookTemplate";
import { autoArtDirection } from "./artDirection";
import { buildDesignSpec, designSpecToArtDirection } from "./archetypes";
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
    archetype?: EditorialArchetypeId | null;
  } = {},
): string {
  const outline = project.outline;
  const title = outline?.title || project.selectedTopic || "Untitled Edition";
  const subtitle =
    outline?.subtitle ||
    project.corePromise ||
    "Structured for rapid comprehension and immediate real-world execution.";
  const niche = project.selectedTopic || project.nicheQuery || title;
  const topicText = [title, subtitle, project.selectedTopic, project.nicheQuery]
    .filter(Boolean)
    .join(" ");

  const effectiveArchetype =
    options.archetype ??
    project.designSpec?.archetype ??
    project.designArchetype ??
    null;

  const designSpec =
    project.designSpec && (!options.archetype || project.designSpec.archetype === options.archetype)
      ? project.designSpec
      : buildDesignSpec({
          topicText,
          title,
          subtitle,
          niche,
          seed: project.artDirection?.seed ?? 0,
          archetype: effectiveArchetype,
        });

  // The locked design spec owns palette, fonts and the visual style bible, so the
  // rendered book and every generated image stay on one direction.
  const artDirection = project.designSpec
    ? designSpecToArtDirection(designSpec, topicText)
    : project.artDirection ?? autoArtDirection(topicText);

  return renderEbookHtml({
    title,
    subtitle,
    authorName: project.authorName ?? undefined,
    targetBuyer: project.targetBuyer ?? outline?.target_buyer ?? undefined,
    corePromise: project.corePromise ?? outline?.core_promise ?? undefined,
    niche,
    theme: project.designTheme,
    archetype: designSpec.archetype,
    designSpec,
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
  mode: "cloudflare" | "print" | "error";
  badge: string;
  note?: string;
  error?: string;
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
    if (!isValidPdfBuffer(pdf, 2048)) {
      throw new Error("Cloudflare returned a truncated or invalid PDF file (< 2 KB or missing %%EOF).");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cloudflare PDF rendering failed.";
    return {
      mode: "error",
      badge: "Cloudflare Browser Run Failed",
      error: `${message} Use Print Preview → Save as PDF instead.`,
      note: `${message} Use Print Preview → Save as PDF instead.`,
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
