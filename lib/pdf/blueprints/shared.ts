import type { PublicationBlueprintId } from "@/lib/types";
import { escapeAttribute, escapeHtml } from "@/lib/pdf/markdown";
import type {
  BlueprintBook,
  BlueprintOpener,
  BlueprintReferences,
  BlueprintTracker,
} from "./types";

export { escapeAttribute, escapeHtml };

/** Collapses whitespace without ever touching newlines. */
export function clean(value?: string | null): string {
  return (value ?? "").replace(/[^\S\r\n]+/g, " ").trim();
}

/**
 * Truncates on a word boundary only. A cut is made at the last space inside the
 * budget, so a printed step, milestone or TOC line never ends mid-word.
 */
export function cut(value: string | null | undefined, max: number): string {
  const text = clean(value);
  if (text.length <= max) return text;
  const budget = Math.max(8, max - 1);
  const slice = text.slice(0, budget);
  // If the budget lands inside a word, finish that word rather than cutting it.
  const nextSpace = text.indexOf(" ", budget);
  if (nextSpace > 0 && nextSpace - budget <= 24) {
    return `${text
      .slice(0, nextSpace)
      .replace(/[,;:.\-–—/]$/, "")}…`;
  }
  const lastSpace = slice.lastIndexOf(" ");
  const safe = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  return `${safe.replace(/[,;:.\-–—/]$/, "")}…`;
}

/** Removes markers that would read like internal or model-facing labels. */
export function publicCopy(value?: string | null): string {
  return cut(value, 1800)
    .replace(/\b(?:DIGITAL PRODUCT SUITE|BOLD BESTSELLER|GLOSSY MAGAZINE|VERIFIED RESEARCH EDITION)\b/gi, "")
    .replace(/No URL was invented by a model\.?/gi, "")
    .replace(/Pixabay\s+(?:vector|illustration|svg)[^.]*\.?/gi, "")
    .replace(/[^\S\r\n]{2,}/g, " ")
    .trim();
}

export function deckFor(book: BlueprintBook, max = 150): string {
  return cut(publicCopy(book.subtitle || book.corePromise || book.thesis), max);
}

export function byline(book: BlueprintBook): string {
  return clean(book.authorName) ? cut(book.authorName, 52) : "";
}

export function imprintLine(book: BlueprintBook): string {
  return [byline(book), book.chapterCount > 0 ? `${book.chapterCount} Chapters` : ""]
    .filter(Boolean)
    .join(" · ");
}

export function issueNumber(book: BlueprintBook): string {
  return String(((book.chapterCount * 7 + Math.max(1, book.chapters.length)) % 89) + 11).padStart(
    2,
    "0",
  );
}

export function docCode(book: BlueprintBook, prefix: string): string {
  const month = new Date(Date.UTC(book.year, 0, 1));
  const issued = new Date(month.getTime() + (book.chapterCount % 12) * 30 * 24 * 60 * 60 * 1000);
  const mm = String(issued.getUTCMonth() + 1).padStart(2, "0");
  return `${prefix} ${mm}/${book.year}`;
}

export function wordsLabel(book: BlueprintBook): string {
  return `${book.totalWords.toLocaleString("en-US")} words`;
}

export function minutesLabel(minutes: number): string {
  return `${Math.max(1, Math.round(minutes))} min read`;
}

export function artImage(book: BlueprintBook, className: string): string {
  if (!book.coverImageUrl) return "";
  return `<img class="${escapeAttribute(className)}" src="${escapeAttribute(
    book.coverImageUrl,
  )}" alt="" />`;
}

export function openerImage(input: BlueprintOpener, className: string): string {
  if (!input.imageUrl) return "";
  return `<img class="${escapeAttribute(className)}" src="${escapeAttribute(
    input.imageUrl,
  )}" alt="${escapeAttribute(cut(input.imageCaption || input.title, 90))}" />`;
}

export function initials(value: string): string {
  const words = clean(value)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (words.length === 0) return "KW";
  return words.map((word) => word[0]?.toUpperCase() ?? "").join("");
}

export function folioLine(input: BlueprintOpener): string {
  const prev = input.previousTitle ? `← ${cut(input.previousTitle, 34)}` : "";
  const next = input.nextTitle ? `${cut(input.nextTitle, 34)} →` : "";
  return [prev, next].filter(Boolean).join("\u2003");
}

export function chromaStyle(palette: { paper: string; ink: string; accent: string }): string {
  return `background:${palette.paper};color:${palette.ink};`;
}

/** Legal-size-safe tracker table shared by all six blueprints. */
export function trackerTable(input: BlueprintTracker, extraClass: string): string {
  const rows = input.days
    .map((day) => {
      const dayLabel = String(day.day).padStart(2, "0");
      return `<tr>
        <td class="trk-day">Day ${dayLabel}</td>
        <td class="trk-focus">${escapeHtml(cut(day.milestone, 108))}</td>
        <td class="trk-target">${escapeHtml(cut(day.target, 46))}</td>
        <td class="trk-check"><span class="trk-box" aria-hidden="true"></span><span class="trk-check-label">Done</span></td>
      </tr>`;
    })
    .join("");

  return `<table class="tracker-table trk-table ${extraClass}">
    <thead>
      <tr>
        <th class="trk-th-day">Day</th>
        <th class="trk-th-focus">Focus Milestone</th>
        <th class="trk-th-target">Target / Source</th>
        <th class="trk-th-check">Done</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

/** Source directory shared by all six blueprints; credits stay in the colophon. */
export function sourceDirectory(input: BlueprintReferences, extraClass: string): string {
  const list =
    input.sources.length > 0
      ? `<ol class="source-list src-list ${extraClass}">${input.sources
          .map(
            (source) => `<li>
              <span class="src-num">[${source.index}]</span>
              <span class="src-body">
                <a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                  cut(source.label, 130),
                )}</a>
                <span class="src-url">${escapeHtml(cut(source.url, 96))}</span>
              </span>
            </li>`,
          )
          .join("")}</ol>`
      : `<p class="src-empty">No external references were cited in this edition.</p>`;

  return `${list}
    ${
      input.photoCredits.length > 0
        ? `<p class="src-credits">Photography credits: ${escapeHtml(
            input.photoCredits.slice(0, 10).join(" · "),
          )}</p>`
        : ""
    }
    <p class="src-colophon">${escapeHtml(cut(input.colophon, 90))} · ${input.year} Edition</p>`;
}

/** Hidden text that feeds the print running footer via CSS string-set. */
export function footerTag(label: string): string {
  return `<span class="book-footer" aria-hidden="true">${escapeHtml(cut(label, 90))}</span>`;
}

/** Shared, printable page chrome that reads like a folio, never a debug label. */
export function folioChrome(book: BlueprintBook, chapterWord: string): string {
  return `<div class="page-chrome">
    <span class="chrome-left">${escapeHtml(cut(book.title, 54))}</span>
    <span class="chrome-right">${escapeHtml(chapterWord)}</span>
  </div>`;
}

export function blueprintClass(id: PublicationBlueprintId, extra = ""): string {
  return `blueprint-${id}${extra ? ` ${extra}` : ""}`;
}
