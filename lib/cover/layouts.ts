import type { ThemeId } from "@/lib/types";
import {
  escapeAttribute,
  escapeHtml,
  sanitizeImageSrc,
  stripDisallowedSvgMarkup,
} from "@/lib/pdf/markdown";
import { truncate } from "@/lib/text";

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
  authorName?: string | null;
  targetBuyer?: string;
  corePromise?: string;
  chapterCount?: number;
  totalWords?: number;
  badge?: string;
  layout?: CoverLayoutId;
  year?: number;
}

export function renderCoverMarkup(input: CoverLayoutInput): string {
  const layout = input.layout ?? "stripe_press";
  const image = sanitizeImageSrc(input.imageUrl);
  const year = input.year ?? new Date().getFullYear();
  const brand = truncate(input.authorName?.trim() || "Independent Edition", 34);
  const badge = input.badge?.trim() || "Practical Field Guide";
  const cleanTitle = (input.title || "Untitled Edition").replace(/\s+/g, " ").trim();
  const titleSizeClass =
    cleanTitle.length > 72
      ? "cover-title-dense"
      : cleanTitle.length > 42
        ? "cover-title-compact"
        : "";
  const deck = truncate((input.subtitle || input.corePromise || "").replace(/\s+/g, " ").trim(), 150);
  const footerParts = [
    input.authorName?.trim() || null,
    input.chapterCount ? `${input.chapterCount} Chapters` : null,
  ].filter(Boolean);
  const footer = footerParts.join(" · ");
  const hardcoverClass = image ? "cover-has-art" : "cover-typographic-hardcover";

  const html = `<section class="cover theme-${input.theme} cover-layout-${layout} ${hardcoverClass}">
    ${image ? `<img class="cover-art" src="${escapeAttribute(image)}" alt="" />` : ""}
    <div class="cover-veil"></div>
    <div class="cover-masthead">
      <span class="cover-brand">${escapeHtml(brand)}</span>
      <span class="cover-year">${year} Edition</span>
    </div>
    <div class="cover-copy">
      ${layout === "magazine_hero" ? `<span class="cover-edition-badge">Includes 14-Day Tracker</span>` : ""}
      <p class="cover-badge">${escapeHtml(badge)}</p>
      <h1 class="book-title ${titleSizeClass}">${escapeHtml(cleanTitle)}</h1>
      ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
      <div class="cover-rule"></div>
      ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
    </div>
  </section>`;

  return stripDisallowedSvgMarkup(html);
}

export function renderCoverPreviewDocument(input: CoverLayoutInput, css: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
<style>
${css}
html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #e8e5df; box-sizing: border-box; }
body.cover-preview-document { display: grid; place-items: center; }
body.cover-preview-document .cover {
  width: 100%; height: 100%; min-height: 0; margin: 0; padding: 10%;
  box-sizing: border-box; overflow: hidden;
  box-shadow: 0 16px 48px rgba(0,0,0,.18);
}
@media print {
  @page { size: 210mm 297mm; margin: 0; }
  body.cover-preview-document .cover { width: 210mm; height: 297mm; padding: 10%; box-shadow: none; }
}
</style>
</head>
<body class="cover-preview-document">${renderCoverMarkup(input)}</body>
</html>`;

  return stripDisallowedSvgMarkup(html);
}
