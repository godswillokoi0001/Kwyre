import type { EditorialArchetypeId, ThemeId } from "@/lib/types";
import { isEditorialArchetypeId } from "@/lib/types";
import { generateTopicEyebrow } from "@/lib/pdf/archetypes";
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
  niche?: string;
  chapterCount?: number;
  totalWords?: number;
  badge?: string;
  eyebrow?: string;
  archetype?: EditorialArchetypeId | null;
  layout?: CoverLayoutId;
  year?: number;
}

function resolveCoverEyebrow(input: CoverLayoutInput): string {
  const explicit = (input.eyebrow || input.badge || "").trim();
  if (
    explicit &&
    !/^(independent edition|practical field guide)$/i.test(explicit)
  ) {
    return explicit;
  }
  return generateTopicEyebrow({
    title: input.title,
    subtitle: input.subtitle,
    niche: input.niche,
    archetype: input.archetype,
  });
}

function titleDensityClass(cleanTitle: string): string {
  if (cleanTitle.length > 72) return "cover-title-dense";
  if (cleanTitle.length > 42) return "cover-title-compact";
  return "";
}

function renderArchetypeCover(
  archetype: EditorialArchetypeId,
  input: CoverLayoutInput,
): string {
  const image = sanitizeImageSrc(input.imageUrl);
  const year = input.year ?? new Date().getFullYear();
  const eyebrow = resolveCoverEyebrow(input);
  const author = input.authorName?.trim() || "";
  const mastheadLeft = author ? truncate(author, 36) : "";
  const cleanTitle = (input.title || "Untitled Edition").replace(/\s+/g, " ").trim();
  const sizeClass = titleDensityClass(cleanTitle);
  const deck = truncate((input.subtitle || input.corePromise || "").replace(/\s+/g, " ").trim(), 150);
  const footerParts = [
    author || null,
    input.chapterCount ? `${input.chapterCount} Chapters` : null,
  ].filter(Boolean);
  const footer = footerParts.join(" · ");
  const artClass = image ? "cover-has-art" : "cover-typographic-hardcover";

  if (archetype === "glossy_magazine") {
    return `<section class="cover theme-${input.theme} archetype-glossy_magazine ${artClass}">
      ${image ? `<img class="cover-art" src="${escapeAttribute(image)}" alt="" />` : ""}
      <div class="cover-veil cover-scrim-luxe"></div>
      <div class="cover-masthead cover-masthead-luxe">
        <span class="cover-brand">${escapeHtml(mastheadLeft)}</span>
        <span class="cover-year">${year}</span>
      </div>
      <div class="cover-copy cover-copy-luxe">
        <p class="cover-eyebrow">${escapeHtml(eyebrow)}</p>
        <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
        ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
        <div class="cover-rule"></div>
        ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
      </div>
    </section>`;
  }

  if (archetype === "modern_playbook") {
    return `<section class="cover theme-${input.theme} archetype-modern_playbook ${artClass}">
      <div class="cover-masthead cover-masthead-playbook">
        <span class="cover-brand">${escapeHtml(mastheadLeft)}</span>
        <span class="cover-year">${year}</span>
      </div>
      <div class="cover-playbook-header">
        <p class="cover-eyebrow">${escapeHtml(eyebrow)}</p>
        <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
        ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
      </div>
      <div class="cover-playbook-frame">
        ${image ? `<img class="cover-art-framed" src="${escapeAttribute(image)}" alt="" />` : `<div class="cover-playbook-placeholder"></div>`}
      </div>
      <div class="cover-playbook-footer">
        <div class="cover-rule"></div>
        ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
      </div>
    </section>`;
  }

  if (archetype === "editorial_monograph") {
    return `<section class="cover theme-${input.theme} archetype-editorial_monograph ${artClass}">
      <div class="cover-monograph-frame">
        <div class="cover-masthead cover-masthead-monograph">
          <span class="cover-brand">${escapeHtml(mastheadLeft)}</span>
          <span class="cover-year">${year}</span>
        </div>
        <div class="cover-monograph-titleblock">
          <p class="cover-eyebrow">${escapeHtml(eyebrow)}</p>
          <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
          ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
        </div>
        <figure class="cover-monograph-plate">
          ${image ? `<img class="cover-art-plate" src="${escapeAttribute(image)}" alt="" />` : `<div class="cover-monograph-blank"></div>`}
        </figure>
        <div class="cover-monograph-colophon">
          <div class="cover-rule"></div>
          ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
        </div>
      </div>
    </section>`;
  }

  if (archetype === "bold_bestseller") {
    return `<section class="cover theme-${input.theme} archetype-bold_bestseller ${artClass}">
      ${image ? `<img class="cover-art" src="${escapeAttribute(image)}" alt="" />` : ""}
      <div class="cover-veil cover-scrim-poster"></div>
      <div class="cover-masthead cover-masthead-poster">
        <span class="cover-brand">${escapeHtml(mastheadLeft)}</span>
        <span class="cover-year">${year}</span>
      </div>
      <div class="cover-copy cover-copy-poster">
        <div class="cover-poster-ribbon"><span>${escapeHtml(eyebrow)}</span></div>
        <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
        ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
        <div class="cover-poster-bar">
          <div class="cover-rule"></div>
          ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
        </div>
      </div>
    </section>`;
  }

  // visual_zine (60% full-bleed custom art / 40% high-contrast ink typography block)
  return `<section class="cover theme-${input.theme} archetype-visual_zine ${artClass}">
    <div class="cover-zine-grid">
      <div class="cover-zine-media">
        ${image ? `<img class="cover-art-zine" src="${escapeAttribute(image)}" alt="" />` : `<div class="cover-zine-fallback"></div>`}
        <div class="cover-zine-scrim"></div>
      </div>
      <div class="cover-zine-panel">
        <div class="cover-masthead cover-masthead-zine">
          <span class="cover-brand">${escapeHtml(eyebrow)}</span>
          <span class="cover-year">${year}</span>
        </div>
        <div class="cover-copy cover-copy-zine">
          <div class="cover-rule cover-rule-zine"></div>
          <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
          ${deck ? `<p class="cover-deck">${escapeHtml(deck)}</p>` : ""}
        </div>
        <div class="cover-zine-bottom">
          ${footer ? `<p class="cover-foot">${escapeHtml(footer)}</p>` : ""}
        </div>
      </div>
    </div>
  </section>`;
}

export function renderCoverMarkup(input: CoverLayoutInput): string {
  if (isEditorialArchetypeId(input.archetype)) {
    return stripDisallowedSvgMarkup(renderArchetypeCover(input.archetype, input));
  }

  const layout = input.layout ?? "stripe_press";
  const image = sanitizeImageSrc(input.imageUrl);
  const year = input.year ?? new Date().getFullYear();
  const eyebrow = resolveCoverEyebrow(input);
  const brand = input.authorName?.trim() ? truncate(input.authorName.trim(), 34) : "";
  const cleanTitle = (input.title || "Untitled Edition").replace(/\s+/g, " ").trim();
  const sizeClass = titleDensityClass(cleanTitle);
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
      <span class="cover-year">${year}</span>
    </div>
    <div class="cover-copy">
      ${layout === "magazine_hero" ? `<span class="cover-edition-badge">Includes 14-Day Tracker</span>` : ""}
      <p class="cover-eyebrow">${escapeHtml(eyebrow)}</p>
      <h1 class="book-title ${sizeClass}">${escapeHtml(cleanTitle)}</h1>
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
html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #141518; box-sizing: border-box; }
body.cover-preview-document { display: grid; place-items: center; }
body.cover-preview-document .cover {
  width: 100%; height: 100%; min-height: 0; margin: 0;
  box-sizing: border-box; overflow: hidden;
  box-shadow: 0 16px 48px rgba(0,0,0,.22);
}
@media print {
  @page { size: 210mm 297mm; margin: 0; }
  body.cover-preview-document .cover { width: 210mm; height: 297mm; box-shadow: none; }
}
</style>
</head>
<body class="cover-preview-document">${renderCoverMarkup(input)}</body>
</html>`;

  return stripDisallowedSvgMarkup(html);
}
