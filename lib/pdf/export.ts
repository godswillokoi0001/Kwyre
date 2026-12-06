import type { EbookChapter, EbookProject, EditorialArchetypeId } from "@/lib/types";
import { getCloudflareCredential } from "@/lib/settings";
import { slugify } from "@/lib/text";
import { getStore } from "@/lib/store";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  auditManuscript,
  criticalIssues,
  enforceEditorialContent,
  type ManuscriptIssue,
} from "@/lib/ebooks/contentPolicy";
import { briefForProject } from "@/lib/ebooks/publicationBrief";
import { assessPublicationDrift } from "@/lib/ebooks/topicDrift";
import { renderPdfWithCloudflare } from "./browserRender";
import { renderEbookHtml, type RenderChapter } from "./ebookTemplate";
import { autoArtDirection } from "./artDirection";
import { buildDesignSpec, designSpecToArtDirection } from "./archetypes";
import { describePdf, validatePdfDocument } from "./validate";
import type { CoverLayoutId } from "@/lib/cover/layouts";

/**
 * Single source of truth for which chapters make up a publication. Preview and
 * PDF export both call this, so the user can never preview one book and
 * download another.
 */
export function selectPublicationChapters(chapters: EbookChapter[]): EbookChapter[] {
  return [...(chapters ?? [])]
    .filter(
      (chapter) =>
        chapter.status === "done" && (chapter.contentMarkdown ?? "").trim().length > 0,
    )
    .sort((a, b) => a.chapterIndex - b.chapterIndex);
}

/** Applies the editorial code policy to every chapter before rendering. */
export function preparePublicationChapters(
  project: EbookProject,
  chapters: EbookChapter[],
): EbookChapter[] {
  const brief = briefForProject(project);
  const intent = {
    title: project.outline?.title,
    subtitle: project.outline?.subtitle,
    niche: project.selectedTopic ?? project.nicheQuery,
    targetBuyer: project.targetBuyer ?? project.outline?.target_buyer,
    corePromise: project.corePromise ?? project.outline?.core_promise,
    // The brief decides the format once; no stage re-guesses it from the title.
    allowsCode: brief.allowsCode,
  };
  if (brief.allowsCode) return chapters;
  return chapters.map((chapter) => {
    const repaired = enforceEditorialContent(chapter.contentMarkdown ?? "", intent);
    if (repaired.removedBlocks === 0 && repaired.removedInlineSpans === 0) return chapter;
    return { ...chapter, contentMarkdown: repaired.markdown };
  });
}

/** Runs the final manuscript integrity gate over the assembled publication. */
export function auditPublication(project: EbookProject, chapters: EbookChapter[]): ManuscriptIssue[] {
  const brief = briefForProject(project);
  const intent = {
    title: project.outline?.title,
    subtitle: project.outline?.subtitle,
    niche: project.selectedTopic ?? project.nicheQuery,
    targetBuyer: project.targetBuyer ?? project.outline?.target_buyer,
    corePromise: project.corePromise ?? project.outline?.core_promise,
    allowsCode: brief.allowsCode,
  };
  const issues = auditManuscript(
    chapters.map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: chapter.title,
      contentMarkdown: chapter.contentMarkdown ?? "",
    })),
    intent,
  );

  // Topic drift is reported at export as a warning with the measured evidence,
  // not an invented score. Blocking is left to the chapter-writing retry.
  const drift = assessPublicationDrift(
    chapters.map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: chapter.title,
      summary: chapter.summary,
      contentMarkdown: chapter.contentMarkdown ?? "",
    })),
    brief,
  );
  for (const entry of [...drift.drifted, ...drift.thin]) {
    issues.push({
      level: "warning",
      code: "topic_drift",
      chapterIndex: entry.chapterIndex,
      chapterTitle: entry.title,
      message: `Chapter ${entry.chapterIndex} ("${entry.title}") may drift from the brief (${entry.verdict}, score ${entry.score}). ${entry.reasons.join(" ")}`,
    });
  }
  return issues;
}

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
  issues?: ManuscriptIssue[];
}

export async function exportProjectPdf(input: {
  userId: string;
  project: EbookProject;
  chapters: EbookChapter[];
  coverLayout?: CoverLayoutId;
}): Promise<PdfExportResult> {
  const publication = preparePublicationChapters(
    input.project,
    selectPublicationChapters(input.chapters),
  );

  if (publication.length === 0) {
    return {
      mode: "error",
      badge: "Nothing to Export",
      error: "No finished chapters yet. Write at least one chapter before exporting.",
    };
  }

  // The manuscript must pass the integrity gate before a renderer sees it.
  const issues = auditPublication(input.project, publication);
  const blocking = criticalIssues(issues);
  if (blocking.length > 0) {
    return {
      mode: "error",
      badge: "Content Integrity Gate",
      error: `The publication is not exportable yet: ${blocking
        .map((issue) => issue.message)
        .join(" ")}`,
      issues,
    };
  }

  const html = buildProjectHtml(input.project, publication, {
    coverLayout: input.coverLayout,
  });
  const cloudflare = await getCloudflareCredential(input.userId);

  if (!cloudflare) {
    return {
      mode: "print",
      badge: "Instant Browser Print",
      note: "Cloudflare Browser Run is not configured, so the print view is ready to save as PDF.",
      issues,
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
    const message = error instanceof Error ? error.message : "Cloudflare PDF rendering failed.";
    return {
      mode: "error",
      badge: "Cloudflare Browser Run Failed",
      error: `${message} Use Print Preview → Save as PDF instead.`,
      note: `${message} Use Print Preview → Save as PDF instead.`,
      issues,
    };
  }

  // A 200 response is not proof the settings were applied: parse the file.
  const validation = await validatePdfDocument(pdf, { requireA4: true, requireText: true });
  if (!validation.ok) {
    return {
      mode: "error",
      badge: "PDF Validation Failed",
      error: `The rendered PDF failed validation: ${validation.problems.join(" ")}`,
      note: `Rendered ${describePdf(validation.inspection)}.`,
      issues,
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
    issues,
    note: `Verified ${describePdf(validation.inspection)}.`,
  };
}
