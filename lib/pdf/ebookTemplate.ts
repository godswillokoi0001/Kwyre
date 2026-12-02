import type { ArtDirection, Citation, ThemeId } from "@/lib/types";
import { countWords, truncate } from "@/lib/text";
import { renderCoverMarkup, type CoverLayoutId } from "@/lib/cover/layouts";
import {
  buildTrackerMilestones,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { isRealSourceUrl } from "@/lib/search/webSearch";
import { extractVisualBlocks, renderVisualBlocks } from "./visualBlocks";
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
  authorName?: string | null;
  targetBuyer?: string;
  corePromise?: string;
  theme: ThemeId;
  artDirection?: ArtDirection | null;
  badge?: string;
  coverImageUrl?: string | null;
  coverLayout?: CoverLayoutId;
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

function resolvePublicationYear(generatedAt?: string): number {
  if (generatedAt) {
    const parsed = Number(generatedAt.slice(0, 4));
    if (Number.isInteger(parsed) && parsed >= 2020 && parsed <= 2100) return parsed;
  }
  return new Date().getFullYear();
}

function collectSources(
  chapters: RenderChapter[],
  extra: { label: string; url: string }[],
): { label: string; url: string }[] {
  const seen = new Set<string>();
  const out: { label: string; url: string }[] = [];
  for (const source of [...chapters.flatMap((chapter) => chapter.citations ?? []), ...extra]) {
    const href = sanitizeHref(source?.url ?? "");
    if (!href || !isRealSourceUrl(href) || seen.has(href)) continue;
    seen.add(href);
    out.push({ label: truncate(source.label || href, 140), url: href });
  }
  return out;
}

function renderCover(
  input: RenderEbookInput,
  chapterCount: number,
  totalWords: number,
  year: number,
): string {
  const image = sanitizeImageSrc(input.coverImageUrl ?? "");
  return renderCoverMarkup({
    title: input.title,
    subtitle: input.subtitle,
    authorName: input.authorName,
    theme: input.theme,
    imageUrl: image,
    targetBuyer: input.targetBuyer,
    corePromise: input.corePromise,
    chapterCount,
    totalWords,
    badge: input.badge,
    layout: input.coverLayout,
    year,
  });
}

function renderFrontmatter(
  input: RenderEbookInput,
  chapterCount: number,
  totalWords: number,
  sourceCount: number,
  year: number,
): string {
  const footerLabel = input.authorName?.trim() || input.title;
  return `<section class="frontmatter">
    <span class="book-footer" aria-hidden="true">${escapeHtml(footerLabel)}</span>
    <p class="kicker">How to Use This Guide</p>
    <h2>${escapeHtml(input.title)}</h2>
    <p class="frontmatter-deck">${escapeHtml(
      input.corePromise ||
        input.subtitle ||
        "A practical, step-by-step field manual built for immediate execution.",
    )}</p>
    <div class="howto-grid">
      <div class="howto-step">
        <b>1. Read with a working notebook open.</b>
        <p>Each chapter focuses on one concrete shift. Complete the action checklist before moving to the next section.</p>
      </div>
      <div class="howto-step">
        <b>2. Use the 14-day execution tracker.</b>
        <p>Commit to one focused milestone per day at the back of the book to turn ideas into measurable output.</p>
      </div>
      <div class="howto-step">
        <b>3. Adapt the scripts to your own voice.</b>
        <p>Tailor the message templates, benchmarks, and cited references to match your offer and market.</p>
      </div>
    </div>
    <div class="frontmatter-meta">
      <span>${chapterCount} chapters</span>
      <span>${totalWords.toLocaleString("en-US")} words</span>
      ${sourceCount > 0 ? `<span>${sourceCount} references</span>` : ""}
      <span>${year} Edition</span>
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
              ${chapter.summary ? `<span class="toc-summary">${escapeHtml(truncate(chapter.summary, 110))}</span>` : ""}
            </span>
            <span class="toc-meta">${readingTime(chapter.contentMarkdown)} min</span>
          </a></li>`,
        )
        .join("")}
      <li><a href="#tracker">
        <span class="toc-num">14</span>
        <span class="toc-text"><strong>14-Day Action Tracker</strong><span class="toc-summary">Printable daily execution table with milestones and check-offs.</span></span>
        <span class="toc-meta">Print</span>
      </a></li>
      <li><a href="#sources">
        <span class="toc-num">§</span>
        <span class="toc-text"><strong>References &amp; Further Reading</strong><span class="toc-summary">Primary references and reading directory.</span></span>
        <span class="toc-meta">Back</span>
      </a></li>
    </ol>
  </nav>`;
}

function renderFeatureBanner(chapter: RenderChapter): string {
  const image = sanitizeImageSrc(chapter.featureImageUrl ?? "");
  // No image = no giant empty cream rectangle or duplicate chapter header.
  if (!image) return "";

  const caption = truncate(chapter.featureCaption || chapter.summary || chapter.title, 140);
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

function renderChapter(
  chapter: RenderChapter,
  citationIndexMap: Map<string, number>,
): string {
  const takeaways = (chapter.keyTakeaways ?? []).filter(Boolean);
  const checklist = (chapter.actionChecklist ?? []).filter(Boolean);
  const citations = (chapter.citations ?? []).filter((citation) => {
    const href = sanitizeHref(citation.url);
    return Boolean(href && isRealSourceUrl(href));
  });

  // Clean prose deterministically at render time as well as save time.
  const sanitizedMarkdown = sanitizeChapterProse(chapter.contentMarkdown ?? "");
  const { markdown, blocks } = extractVisualBlocks(sanitizedMarkdown);
  const hasCallouts = takeaways.length > 0 || checklist.length > 0;
  const chapterBody = markdown
    ? markdownToHtml(markdown, { citationIndexMap }).replace("<p>", '<p class="chapter-lede">')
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
    ${renderFeatureBanner(chapter)}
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
                    <ul>${takeaways.map((item) => `<li>${escapeHtml(sanitizeChapterProse(item))}</li>`).join("")}</ul>
                  </aside>`
                : ""
            }
            ${
              checklist.length > 0
                ? `<aside class="callout-card checklist-card">
                    <p class="card-kicker">Action checklist</p>
                    <ul class="checklist">${checklist
                      .map((item) => `<li><span>${escapeHtml(sanitizeChapterProse(item))}</span></li>`)
                      .join("")}</ul>
                  </aside>`
                : ""
            }
          </div>`
        : ""
    }
    ${renderVisualBlocks(blocks)}
    ${
      citations.length > 0
        ? `<div class="citations"><h4>Chapter references</h4><ul>${citations
            .map((citation) => {
              const href = sanitizeHref(citation.url);
              const num = citationIndexMap.get(href);
              return `<li>${num ? `<span class="cite-idx">[${num}]</span> ` : ""}<a href="${escapeAttribute(
                href,
              )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                citation.label || href,
              )}</a></li>`;
            })
            .join("")}</ul></div>`
        : ""
    }
    <div class="chapter-end" aria-hidden="true"><span></span><span></span><span></span></div>
  </section>`;
}

function renderTracker(chapters: RenderChapter[]): string {
  const milestones = buildTrackerMilestones(chapters);
  const rows = milestones
    .map(
      (item) => `<tr>
        <td class="tracker-day-cell">Day ${String(item.day).padStart(2, "0")}</td>
        <td class="tracker-milestone-cell">${escapeHtml(item.milestone)}</td>
        <td class="tracker-target-cell">${escapeHtml(item.target)}</td>
        <td class="tracker-done-cell" aria-label="Done checkbox"><span class="day-box">☐</span></td>
      </tr>`,
    )
    .join("");

  return `<section class="tracker-page" id="tracker">
    <p class="kicker">Execution Plan</p>
    <h2>14-Day Action Tracker</h2>
    <p class="frontmatter-deck">Print this page and work down the table one day at a time. Each milestone maps directly to the systems in this guide.</p>
    <div class="tracker-grid">
      <table class="tracker-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Focus Milestone</th>
            <th>Target Metric / Notes</th>
            <th>Done ☐</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>`;
}

function renderSources(
  input: RenderEbookInput,
  sources: { label: string; url: string }[],
  year: number,
): string {
  const colophonBrand = input.authorName?.trim() || input.title;
  return `<section class="sources-page" id="sources">
    <p class="kicker">References</p>
    <h2>References &amp; Further Reading</h2>
    <p class="frontmatter-deck">Primary articles, community discussions, and market references cited across the chapters of this book.</p>
    ${
      sources.length > 0
        ? `<ol class="source-list sources">${sources
            .map(
              (source, index) => `<li>
                <span class="source-num">[${index + 1}]</span>
                <div>
                  <a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                    source.label,
                  )}</a>
                  <span class="source-url">${escapeHtml(source.url)}</span>
                </div>
              </li>`,
            )
            .join("")}</ol>`
        : `<p class="frontmatter-deck">No external references were cited in this edition.</p>`
    }
    <p class="print-colophon">${escapeHtml(colophonBrand)} · ${year} Edition</p>
  </section>`;
}

export function renderEbookHtml(input: RenderEbookInput): string {
  const chapters = [...(input.chapters ?? [])].sort((a, b) => a.chapterIndex - b.chapterIndex);
  const sources = collectSources(chapters, input.sources ?? []);
  const citationIndexMap = new Map<string, number>();
  sources.forEach((source, index) => {
    citationIndexMap.set(source.url, index + 1);
  });

  const year = resolvePublicationYear(input.generatedAt);
  const totalWords = chapters.reduce(
    (sum, chapter) => sum + countWords(chapter.contentMarkdown ?? ""),
    0,
  );
  const toolbar = input.preview
    ? `<div class="dps-toolbar no-print">
        <span class="dps-badge">${escapeHtml(input.preview.badge)}</span>
        <span class="dps-note">${escapeHtml(
          input.preview.note
            ? `${input.preview.note} Tip: Uncheck 'Headers and footers' in Print settings if using Browser Print.`
            : "Tip: Uncheck 'Headers and footers' in Print settings if using Browser Print.",
        )}</span>
        <button type="button" onclick="dpsPrint()">Print / Save as PDF</button>
      </div>`
    : "";

  const printScript = `<script>
function dpsPrint(){var run=function(){window.print()};
if(document.fonts&&document.fonts.ready){document.fonts.ready.then(run).catch(run)}else{run()}}
${input.autoPrint ? 'window.addEventListener("load",function(){setTimeout(dpsPrint,300)});' : ""}
</script>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.title)}</title>
<style>${magazineCss(input.theme, input.artDirection ?? null)}</style>
</head>
<body class="theme-${input.theme}${input.preview ? " has-toolbar" : ""}">
${toolbar}
<main class="book">
  ${renderCover(input, chapters.length, totalWords, year)}
  ${renderFrontmatter(input, chapters.length, totalWords, sources.length, year)}
  ${renderToc(chapters)}
  ${chapters.map((chapter) => renderChapter(chapter, citationIndexMap)).join("\n")}
  ${renderTracker(chapters)}
  ${renderSources(input, sources, year)}
</main>
${printScript}
</body>
</html>`;
}
