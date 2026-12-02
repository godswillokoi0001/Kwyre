import type { ThemeId } from "@/lib/types";
import { escapeAttribute, escapeHtml, sanitizeImageSrc } from "@/lib/pdf/markdown";

export const COVER_LAYOUTS = [
  { id: "stripe_press", label: "Stripe Press", description: "Quiet, image-led editorial cover." },
  { id: "magazine_hero", label: "Magazine Hero", description: "Full-bleed art with cinematic type." },
  { id: "bestseller_split", label: "Bestseller Split", description: "Confident type-and-image split." },
  { id: "dark_obsidian_playbook", label: "Dark Obsidian", description: "A dark, framed premium playbook." },
] as const;

export type CoverLayoutId = (typeof COVER_LAYOUTS)[number]["id"];

export function coverLayoutStorageKey(projectId: string): string {
  return `kwyre:cover-layout:${projectId}`;
}

export function isCoverLayoutId(value: unknown): value is CoverLayoutId {
  return COVER_LAYOUTS.some((layout) => layout.id === value);
}

export interface CoverLayoutInput {
  title: string;
  subtitle: string;
  theme: ThemeId;
  imageUrl: string;
  targetBuyer?: string;
  corePromise?: string;
  chapterCount?: number;
  totalWords?: number;
  badge?: string;
  layout?: CoverLayoutId;
}

export function renderCoverMarkup(input: CoverLayoutInput): string {
  const layout = input.layout ?? "stripe_press";
  const image = sanitizeImageSrc(input.imageUrl);
  const badge =
    input.badge?.trim() ||
    (layout === "magazine_hero"
      ? `${new Date().getFullYear()} Edition · Includes 14-Day Tracker`
      : `Field Guide · ${new Date().getFullYear()}`);
  const footer = [
    input.targetBuyer ? `For ${input.targetBuyer}` : "A practical field guide",
    input.chapterCount === undefined ? "" : `${input.chapterCount} chapters`,
    input.totalWords === undefined ? "" : `${input.totalWords.toLocaleString("en-US")} words`,
  ].filter(Boolean).join(" · ");

  return `<section class="cover theme-${input.theme} cover-layout-${layout}">
    ${image ? `<img class="cover-art" src="${escapeAttribute(image)}" alt="" />` : ""}
    <div class="cover-veil"></div>
    ${layout === "magazine_hero" ? `<span class="cover-edition-badge">${new Date().getFullYear()} Edition · Includes 14-Day Tracker</span>` : ""}
    <div class="cover-masthead">
      <span>Independent Field Notes</span>
      <span>Practical Edition · ${new Date().getFullYear()}</span>
    </div>
    <div class="cover-copy">
      <p class="cover-badge">${escapeHtml(badge)}</p>
      <h1 class="book-title">${escapeHtml(input.title)}</h1>
      <p class="cover-deck">${escapeHtml(input.subtitle)}</p>
      <div class="cover-rule"></div>
      ${input.corePromise ? `<p class="cover-promise">${escapeHtml(input.corePromise)}</p>` : ""}
      <p class="cover-foot">${escapeHtml(footer)}</p>
    </div>
    <span class="cover-layout-mark" aria-hidden="true"></span>
  </section>`;
}

export function renderCoverPreviewDocument(input: CoverLayoutInput, css: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
<style>
${css}
html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #e8e5df; }
body.cover-preview-document { display: grid; place-items: center; }
body.cover-preview-document .cover {
  width: 100%; height: 100%; min-height: 0; margin: 0; padding: 7%;
  box-shadow: 0 16px 48px rgba(0,0,0,.18);
}
@media print {
  @page { size: 210mm 297mm; margin: 0; }
  body.cover-preview-document .cover { width: 210mm; height: 297mm; padding: 22mm 20mm 20mm; box-shadow: none; }
}
</style>
</head>
<body class="cover-preview-document">${renderCoverMarkup(input)}</body>
</html>`;
}
