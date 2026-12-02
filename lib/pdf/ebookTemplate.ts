import type { Citation, ThemeId } from "@/lib/types";
import { countWords, truncate } from "@/lib/text";
import { editorialArtworkDataUrl } from "@/lib/cover/editorialArtwork";
import { sanitizeSvg } from "@/lib/svg/sanitizeSvg";
import {
  escapeAttribute,
  escapeHtml,
  markdownToHtml,
  sanitizeHref,
  sanitizeImageSrc,
} from "./markdown";
import { magazineCss } from "./magazineCss";

export { escapeHtml, markdownToHtml, sanitizeHref, sanitizeImageSrc } from "./markdown";

export interface RenderChapter {
  chapterIndex: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  actionChecklist: string[];
  citations: Citation[];
  visualSvg?: string | null;
  featureImageUrl?: string | null;
  featureCaption?: string | null;
}

export interface RenderEbookInput {
  title: string;
  subtitle: string;
  targetBuyer?: string;
  corePromise?: string;
  theme: ThemeId;
  badge?: string;
  coverImageUrl?: string | null;
  chapters: RenderChapter[];
  sources?: { label: string; url: string }[];
  generatedAt?: string;
  preview?: { badge: string; note?: string } | null;
  autoPrint?: boolean;
}

const WORDS_PER_MINUTE = 220;

function readingTime(markdown: string): number {
  return Math.max(1, Math.round(countWords(markdown ?? "") / WORDS_PER_MINUTE));
}

function collectSources(
  chapters: RenderChapter[],
  extra: { label: string; url: string }[],
): { label: string; url: string }[] {
  const seen = new Set<string>();
  const out: { label: string; url: string }[] = [];
  for (const source of [...chapters.flatMap((chapter) => chapter.citations ?? []), ...extra]) {
    const href = sanitizeHref(source?.url ?? "");
    if (!href || seen.has(href)) continue;
    seen.add(href);
    out.push({ label: truncate(source.label || href, 140), url: href });
  }
  return out;
}

function renderCover(
  input: RenderEbookInput,
  chapterCount: number,
  totalWords: number,
): string {
  const image =
    sanitizeImageSrc(input.coverImageUrl ?? "") ||
    editorialArtworkDataUrl({
      seed: `${input.title}:${input.theme}:cover`,
      theme: input.theme,
      aspect: "cover",
    });
  const badge = input.badge?.trim() || `Field Guide · ${new Date().getFullYear()}`;

  return `<section class="cover theme-${input.theme}">
    <img class="cover-art" src="${escapeAttribute(image)}" alt="Cover artwork for ${escapeAttribute(
      input.title,
    )}" />
    <div class="cover-veil"></div>
    <div class="cover-masthead">
      <span>Digital Product Suite</span>
      <span>Volume 01 · ${new Date().getFullYear()}</span>
    </div>
    <div class="cover-copy">
      <p class="cover-badge">${escapeHtml(badge)}</p>
      <h1 class="book-title">${escapeHtml(input.title)}</h1>
      <p class="cover-deck">${escapeHtml(input.subtitle)}</p>
      <div class="cover-rule"></div>
      ${
        input.corePromise
          ? `<p class="cover-promise">${escapeHtml(input.corePromise)}</p>`
          : ""
      }
      <p class="cover-foot">${escapeHtml(
        input.targetBuyer ? `For ${input.targetBuyer}` : "A practical field guide",
      )} · ${chapterCount} chapters · ${totalWords.toLocaleString("en-US")} words</p>
    </div>
  </section>`;
}

function renderFrontmatter(
  input: RenderEbookInput,
  chapterCount: number,
  totalWords: number,
  sourceCount: number,
): string {
  return `<section class="frontmatter">
    <p class="kicker">Start here</p>
    <h2>${escapeHtml(input.title)}</h2>
    <p class="frontmatter-deck">${escapeHtml(
      input.corePromise ||
        input.subtitle ||
        "A practical, step-by-step guide built from live buyer research.",
    )}</p>
    <div class="howto-grid">
      <div class="howto-step">
        <b>1. Read a chapter, then do the checklist.</b>
        <p>The checklist is the chapter. Finish it before you turn the page.</p>
      </div>
      <div class="howto-step">
        <b>2. Keep the 14-day tracker close.</b>
        <p>One action a day. Write it down, then tick it off.</p>
      </div>
      <div class="howto-step">
        <b>3. Open the sources before you quote them.</b>
        <p>Every link came from the live research. Check it yourself before you use it in public.</p>
      </div>
    </div>
    <div class="frontmatter-meta">
      <span>${chapterCount} chapters</span>
      <span>${totalWords.toLocaleString("en-US")} words</span>
      <span>${sourceCount} verified sources</span>
      <span>${escapeHtml((input.generatedAt ?? new Date().toISOString()).slice(0, 10))}</span>
    </div>
  </section>`;
}

function renderToc(chapters: RenderChapter[]): string {
  return `<nav class="toc" id="contents">
    <header class="toc-header">
      <p class="kicker">Contents</p>
      <h2>What this book covers</h2>
    </header>
    <ol class="toc-list">
      ${chapters
        .map(
          (chapter) => `<li><a href="#chapter-${chapter.chapterIndex}">
            <span class="toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
            <span class="toc-text">
              <strong>${escapeHtml(chapter.title)}</strong>
              ${chapter.summary ? `<span class="toc-summary">${escapeHtml(chapter.summary)}</span>` : ""}
            </span>
            <span class="toc-meta">${readingTime(chapter.contentMarkdown)} min</span>
          </a></li>`,
        )
        .join("")}
      <li><a href="#tracker">
        <span class="toc-num">14</span>
        <span class="toc-text"><strong>14-Day Action Tracker</strong><span class="toc-summary">Printable daily execution grid.</span></span>
        <span class="toc-meta">Print</span>
      </a></li>
      <li><a href="#sources">
        <span class="toc-num">§</span>
        <span class="toc-text"><strong>Sources &amp; References</strong><span class="toc-summary">The verified research directory.</span></span>
        <span class="toc-meta">Back</span>
      </a></li>
    </ol>
  </nav>`;
}

function renderFeatureBanner(chapter: RenderChapter, theme: ThemeId): string {
  const image =
    sanitizeImageSrc(chapter.featureImageUrl ?? "") ||
    editorialArtworkDataUrl({
      seed: `${chapter.title}:${chapter.chapterIndex}:banner`,
      theme,
      aspect: "banner",
    });
  const caption = truncate(chapter.featureCaption || chapter.summary || chapter.title, 160);
  return `<figure class="feature-banner">
    <img class="feature-image" src="${escapeAttribute(image)}" alt="Editorial artwork for ${escapeAttribute(
      chapter.title,
    )}" />
    <div class="feature-veil"></div>
    <figcaption>
      <span class="caption-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
      <span>${escapeHtml(caption)}</span>
    </figcaption>
  </figure>`;
}

function renderChapter(chapter: RenderChapter, theme: ThemeId): string {
  const takeaways = (chapter.keyTakeaways ?? []).filter(Boolean);
  const checklist = (chapter.actionChecklist ?? []).filter(Boolean);
  const citations = (chapter.citations ?? []).filter((citation) => sanitizeHref(citation.url));
  const visualSvg = sanitizeSvg(chapter.visualSvg ?? "");
  const hasCallouts = takeaways.length > 0 || checklist.length > 0;
  const chapterBody = chapter.contentMarkdown
    ? markdownToHtml(chapter.contentMarkdown).replace("<p>", '<p class="chapter-lede">')
    : '<p class="chapter-lede">This chapter has not been written yet.</p>';

  return `<section class="chapter" id="chapter-${chapter.chapterIndex}">
    <header class="chapter-opener">
      <div class="opener-meta">
        <span>Chapter ${String(chapter.chapterIndex).padStart(2, "0")}</span>
        <span>${readingTime(chapter.contentMarkdown)} min read</span>
      </div>
      <p class="chapter-numeral" aria-hidden="true">${String(chapter.chapterIndex).padStart(2, "0")}</p>
      <h2 class="chapter-title">${escapeHtml(chapter.title)}</h2>
      ${chapter.summary ? `<p class="chapter-deck">${escapeHtml(chapter.summary)}</p>` : ""}
    </header>
    ${renderFeatureBanner(chapter, theme)}
    <div class="chapter-body">
      ${chapterBody}
    </div>
    ${
      hasCallouts
        ? `<div class="callout-grid">
            ${
              takeaways.length > 0
                ? `<aside class="callout-card takeaways">
                    <p class="card-kicker">Key takeaways</p>
                    <ul>${takeaways.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
                  </aside>`
                : ""
            }
            ${
              checklist.length > 0
                ? `<aside class="callout-card checklist-card">
                    <p class="card-kicker">Action checklist</p>
                    <ul class="checklist">${checklist
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join("")}</ul>
                  </aside>`
                : ""
            }
          </div>`
        : ""
    }
    ${
      visualSvg
        ? `<figure class="framework">
            <div class="framework-head">
              <span class="card-kicker">Framework</span>
              <span class="framework-note">Visual model</span>
            </div>
            <div class="framework-svg">${visualSvg}</div>
            <figcaption>The working model for this chapter. Redraw it, annotate it, or use it as the checklist for your first pass.</figcaption>
          </figure>`
        : ""
    }
    ${
      citations.length > 0
        ? `<div class="citations"><h4>Sources used in this chapter</h4><ul>${citations
            .map((citation) => {
              const href = sanitizeHref(citation.url);
              return `<li><a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                citation.label || href,
              )}</a></li>`;
            })
            .join("")}</ul></div>`
        : ""
    }
    <div class="chapter-end" aria-hidden="true"><span></span><span></span><span></span></div>
  </section>`;
}

function renderTracker(): string {
  const days = Array.from({ length: 14 }, (_, index) => index + 1)
    .map(
      (day) => `<div class="tracker-day">
        <span class="day-num">${String(day).padStart(2, "0")}</span>
        <span class="day-line"></span>
        <span class="day-box" aria-hidden="true">☐</span>
      </div>`,
    )
    .join("");

  return `<section class="tracker-page" id="tracker">
    <p class="kicker">Printable</p>
    <h2>14-Day Action Tracker</h2>
    <p class="frontmatter-deck">Print this page. Each day, write the one action you will finish, then tick the box. Day 1 through Day 14 is enough to see whether the method fits your work.</p>
    <div class="tracker-grid">${days}</div>
  </section>`;
}

function renderSources(sources: { label: string; url: string }[]): string {
  return `<section class="sources-page" id="sources">
    <p class="kicker">References</p>
    <h2>Sources &amp; References</h2>
    <p class="frontmatter-deck">Every link below came from the live research behind this project. No URL, quote, or listing was invented by a model. Check anything you plan to quote in public.</p>
    ${
      sources.length > 0
        ? `<ol class="source-list sources">${sources
            .map(
              (source, index) => `<li>
                <span class="source-num">${String(index + 1).padStart(2, "0")}</span>
                <div>
                  <a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                    source.label,
                  )}</a>
                  <span class="source-url">${escapeHtml(source.url)}</span>
                </div>
              </li>`,
            )
            .join("")}</ol>`
        : `<p class="frontmatter-deck">No external sources were cited in this edition.</p>`
    }
    <p class="print-colophon">Digital Product Suite · Verified research edition · ${escapeHtml(
      new Date().toISOString().slice(0, 10),
    )}</p>
  </section>`;
}

export function renderEbookHtml(input: RenderEbookInput): string {
  const chapters = [...(input.chapters ?? [])].sort((a, b) => a.chapterIndex - b.chapterIndex);
  const sources = collectSources(chapters, input.sources ?? []);
  const totalWords = chapters.reduce(
    (sum, chapter) => sum + countWords(chapter.contentMarkdown ?? ""),
    0,
  );
  const toolbar = input.preview
    ? `<div class="dps-toolbar no-print">
        <span class="dps-badge">${escapeHtml(input.preview.badge)}</span>
        ${input.preview.note ? `<span class="dps-note">${escapeHtml(input.preview.note)}</span>` : ""}
        <button type="button" onclick="window.print()">Print / Save as PDF</button>
      </div>`
    : "";
  const autoPrint = input.autoPrint
    ? `<script>window.addEventListener("load",function(){setTimeout(function(){window.print();},400);});</script>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
<style>${magazineCss(input.theme)}</style>
</head>
<body class="theme-${input.theme}${input.preview ? " has-toolbar" : ""}">
${toolbar}
<main class="book">
  ${renderCover(input, chapters.length, totalWords)}
  ${renderFrontmatter(input, chapters.length, totalWords, sources.length)}
  ${renderToc(chapters)}
  ${chapters.map((chapter) => renderChapter(chapter, input.theme)).join("\n")}
  ${renderTracker()}
  ${renderSources(sources)}
</main>
${autoPrint}
</body>
</html>`;
}
