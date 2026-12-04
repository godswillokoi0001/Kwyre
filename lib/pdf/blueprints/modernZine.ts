import { accessiblePalette, fontStack, googleFontsUrl } from "../artDirection";
import {
  artImage,
  byline,
  cut,
  deckFor,
  escapeHtml,
  folioChrome,
  footerTag,
  imprintLine,
  minutesLabel,
  openerImage,
  publicCopy,
  sourceDirectory,
  trackerTable,
  wordsLabel,
} from "./shared";
import type { PublicationBlueprint } from "./types";

const OPENER_CLASS: Record<string, string> = {
  ink: "chapter-opener-typographic",
  panoramic: "chapter-opener-banner",
  split: "chapter-opener-split",
  gallery: "chapter-opener-gallery",
};

export const modernZine: PublicationBlueprint = {
  id: "modern_zine",
  label: "Modern Zine",
  feel: "High-Creativity Studio Issue",
  description:
    "Swiss-poster cover split with oversized display type, a duotone-framed plate, two-column zine contents, and alternating ink/paper section bands.",
  archetype: "visual_zine",
  fonts: {
    displayFont: "Syne",
    bodyFont: "Plus Jakarta Sans",
    displayStack: fontStack("Syne"),
    bodyStack: fontStack("Plus Jakarta Sans"),
    googleFontsUrl: googleFontsUrl("Syne", "Plus Jakarta Sans"),
  },
  palette: accessiblePalette({
    paper: "#FBF9F5",
    ink: "#17161B",
    muted: "#54505F",
    accent: "#0E6859",
    rule: "#E1DDD4",
    soft: "#EFECE4",
  }),
  sectionWord: "Issue",

  cover(book) {
    const art = artImage(book, "mzn-art");
    return `<section class="cover cover-page blueprint-modern_zine archetype-${this.archetype} ${
      art ? "mzn-has-art" : "mzn-type-only"
    }">
      <header class="mzn-band">
        <span class="mzn-eyebrow">${escapeHtml(cut(book.eyebrow, 42))}</span>
        <span class="mzn-year">${book.year} · ISSUE ${String(book.chapterCount).padStart(2, "0")}</span>
      </header>
      <div class="mzn-body">
        <h1 class="mzn-title">${escapeHtml(book.title)}</h1>
        <figure class="mzn-frame">
          ${art || `<span class="mzn-frame-empty" aria-hidden="true"></span>`}
        </figure>
      </div>
      <div class="mzn-foot">
        <span class="mzn-slash" aria-hidden="true"></span>
        <div>
          <p class="mzn-deck">${escapeHtml(deckFor(book, 140))}</p>
          <p class="mzn-byline">${escapeHtml(byline(book) || imprintLine(book) || wordsLabel(book))}</p>
        </div>
      </div>
    </section>`;
  },

  frontMatter(book) {
    const cards = book.outcomes
      .map(
        (outcome, index) => `<li class="mzn-card">
          <span class="mzn-card-num">${String(index + 1).padStart(2, "0")}</span>
          <strong>${escapeHtml(outcome.label)}</strong>
          <span class="mzn-card-detail">${escapeHtml(outcome.detail)}</span>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter mzn-frontmatter">
      ${folioChrome(book, "Studio note")}
      <header class="mzn-fm-band">
        <p class="kicker">Studio note</p>
        <h2>${escapeHtml(book.title)}</h2>
      </header>
      <div class="mzn-fm-cols">
        ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      </div>
      <p class="mzn-fm-label">Three things this issue builds</p>
      <ul class="mzn-cards">${cards}</ul>
      <p class="mzn-fm-meta">${book.chapterCount} issues · ${wordsLabel(book)}</p>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<li class="mzn-toc-item">
          <a href="#chapter-${chapter.chapterIndex}">
            <span class="mzn-toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
            <span class="mzn-toc-title">${escapeHtml(chapter.title)}</span>
            <span class="mzn-toc-meta">${minutesLabel(chapter.readMinutes)}</span>
          </a>
          ${chapter.summary ? `<p class="mzn-toc-sum toc-summary">${escapeHtml(chapter.summary)}</p>` : ""}
        </li>`,
      )
      .join("");
    return `<nav class="toc mzn-contents" id="contents">
      <header class="mzn-toc-head">
        <p class="kicker">Index</p>
        <h2>Inside The Issue</h2>
        <p class="mzn-toc-deck">${escapeHtml(cut(book.thesis, 118))}</p>
      </header>
      <ol class="mzn-grid">
        ${rows}
        <li class="mzn-toc-item">
          <a href="#tracker">
            <span class="mzn-toc-num">14</span>
            <span class="mzn-toc-title">14-Day Action Tracker</span>
            <span class="mzn-toc-meta">Print</span>
          </a>
          <p class="mzn-toc-sum toc-summary">A two-week execution sheet you can pin up.</p>
        </li>
        <li class="mzn-toc-item">
          <a href="#sources">
            <span class="mzn-toc-num">§</span>
            <span class="mzn-toc-title">References</span>
            <span class="mzn-toc-meta">Back</span>
          </a>
          <p class="mzn-toc-sum toc-summary">Verified reading, printed in full.</p>
        </li>
      </ol>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const mark = `<p class="mzn-opener-mark"><span>${escapeHtml(
      input.sectionWord,
    )} ${num}</span><span>${minutesLabel(input.readMinutes)}</span></p>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "mzn-opener-art");
      return `<header class="chapter-opener mzn-opener ${openerClass}">
        ${mark}
        ${art ? `<figure class="mzn-opener-figure">${art}</figure>` : ""}
        <div class="mzn-opener-caption">
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "mzn-split-art");
      return `<header class="chapter-opener mzn-opener mzn-opener-split ${openerClass}">
        <div class="mzn-split-copy">
          ${mark}
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
        <figure class="mzn-split-frame">
          ${art || `<span class="mzn-split-fallback" aria-hidden="true">${num}</span>`}
        </figure>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener mzn-opener mzn-opener-ink ${openerClass}">
        ${mark}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        <span class="mzn-ink-rule" aria-hidden="true"></span>
      </header>`;
    }

    return `<header class="chapter-opener mzn-opener ${openerClass}">
      ${mark}
      <div class="mzn-gallery-row">
        <span class="mzn-gallery-chip" aria-hidden="true">${num}</span>
        <div>
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
          <span class="mzn-gallery-rule" aria-hidden="true"></span>
        </div>
      </div>
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote mzn-pullquote">
      <p class="mzn-pullquote-label">Filed under: insight</p>
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="mzn-pullquote-meta">${escapeHtml(
        input.attribution || `Issue ${String(input.chapterIndex).padStart(2, "0")}`,
      )}</p>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card mzn-callout ${isTakeaway ? "mzn-callout-lift" : "mzn-callout-steps"}">
      <div class="mzn-callout-tab">${isTakeaway ? "Lift" : "Steps"}</div>
      <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page mzn-tracker" id="tracker">
      ${footerTag(`Studio sprint · ${input.chapterCount} issues`)}
      <header class="mzn-tracker-head">
        <div>
          <p class="kicker">Studio sprint</p>
          <h2>14-Day Action Tracker</h2>
        </div>
        <p class="mzn-tracker-note">Pin it up. One move a day, box ticked.</p>
      </header>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "mzn-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page mzn-references" id="sources">
      ${footerTag(input.colophon)}
      <header class="mzn-ref-head">
        <p class="kicker">Filed</p>
        <h2>References &amp; Further Reading</h2>
      </header>
      ${sourceDirectory(input, "mzn-src")}
    </section>`;
  },

  styles: `
    /* ---- Modern Zine: Swiss poster cover, two-column index, ink bands ---- */
    .cover.blueprint-modern_zine { padding: 0; display: flex; flex-direction: column; background: var(--paper); color: var(--ink); }
    .mzn-band { display: flex; justify-content: space-between; align-items: baseline; gap: 3cqw; padding: 5% 7% 2%; border-bottom: 4px solid var(--ink); font-size: 1.28cqw; letter-spacing: 0.24em; text-transform: uppercase; color: var(--ink); }
    .mzn-eyebrow { color: var(--accent); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mzn-year { flex-shrink: 0; white-space: nowrap; }
    .mzn-body { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 3.5cqw; align-items: end; padding: 4% 7% 0; flex: 1; }
    .mzn-title { margin: 0; font-family: var(--display); font-weight: 800; font-size: 7.6cqw; line-height: 0.9; letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); text-wrap: balance; overflow-wrap: break-word; }
    .mzn-frame { position: relative; margin: 0 0 -4%; aspect-ratio: 3 / 4; max-height: 118mm; border: 3px solid var(--ink); background: var(--soft); overflow: hidden; }
    .mzn-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mzn-frame-empty { display: block; width: 100%; height: 100%; background: linear-gradient(150deg, var(--accent) 0%, #12312A 58%, var(--ink) 100%); opacity: 0.9; }
    .mzn-foot { display: grid; grid-template-columns: 16mm 1fr; gap: 3cqw; align-items: start; padding: 4% 7% 6%; margin-top: auto; background: var(--ink); color: var(--paper); }
    .mzn-slash { display: block; width: 100%; height: 100%; min-height: 12mm; background: var(--accent); }
    .mzn-deck { margin: 0 0 2cqw; font-size: 2cqw; line-height: 1.42; color: rgba(255,255,255,0.92); max-width: 42ch; }
    .mzn-byline { margin: 0; font-size: 1.16cqw; letter-spacing: 0.2em; text-transform: uppercase; color: rgba(255,255,255,0.66); }

    .mzn-fm-band { background: var(--ink); color: var(--paper); padding: 5mm 6mm; margin: 3mm 0 6mm; border-left: 8px solid var(--accent); }
    .mzn-fm-band .kicker { color: #7FC0B0; }
    .mzn-fm-band h2 { color: var(--paper); margin: 1.4mm 0 0; font-family: var(--display); font-size: 22pt; font-weight: 800; letter-spacing: -0.03em; text-transform: uppercase; }
    .mzn-fm-cols { columns: 2; column-gap: 8mm; margin-bottom: 7mm; }
    .mzn-fm-cols p { font-size: 9.9pt; line-height: 1.66; }
    .mzn-fm-label { margin: 0 0 3mm; font-size: 7.8pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); }
    .mzn-cards { list-style: none; margin: 0 0 6mm; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
    .mzn-card { border: 1px solid var(--rule); background: var(--soft); padding: 4mm; }
    .mzn-card:first-child { grid-column: 1 / -1; background: var(--paper); border-left: 5px solid var(--accent); }
    .mzn-card-num { display: block; font-family: var(--display); font-size: 17pt; font-weight: 800; line-height: 1; color: var(--accent); margin-bottom: 1.6mm; }
    .mzn-card strong { display: block; font-family: var(--display); font-size: 11pt; font-weight: 700; line-height: 1.26; margin-bottom: 1.4mm; }
    .mzn-card-detail { display: block; font-size: 8.8pt; line-height: 1.52; color: var(--muted); }
    .mzn-fm-meta { margin: 0; font-size: 8pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); border-top: 3px solid var(--ink); padding-top: 2.6mm; }

    .mzn-toc-head { border-bottom: 5px solid var(--ink); padding-bottom: 3mm; margin-bottom: 4mm; }
    .mzn-toc-head h2 { font-family: var(--display); font-weight: 800; font-size: 25pt; letter-spacing: -0.035em; text-transform: uppercase; margin: 1mm 0 2mm; }
    .mzn-toc-deck { margin: 0; font-size: 9.6pt; line-height: 1.5; color: var(--muted); max-width: 132mm; }
    .mzn-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0 7mm; }
    .mzn-toc-item { border-bottom: 1px solid var(--rule); padding: 3mm 0; break-inside: avoid; page-break-inside: avoid; }
    .mzn-toc-item a { display: grid; grid-template-columns: 11mm 1fr; column-gap: 2.5mm; row-gap: 0.6mm; text-decoration: none; color: var(--ink); }
    .mzn-toc-num { font-family: var(--display); font-weight: 800; font-size: 13pt; line-height: 1.1; color: var(--accent); }
    .mzn-toc-title { font-family: var(--display); font-weight: 700; font-size: 11pt; line-height: 1.28; }
    .mzn-toc-meta { grid-column: 2; font-size: 7.2pt; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }
    .mzn-toc-sum { margin: 1mm 0 0; font-size: 8.4pt; line-height: 1.48; color: var(--muted); }

    .mzn-opener-mark { display: flex; justify-content: space-between; gap: 4mm; margin: 0 0 2.4mm; font-size: 7.6pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: var(--accent); }
    .mzn-opener-figure { margin: 0 0 4mm; aspect-ratio: 16 / 7; max-height: 188px; overflow: hidden; border-bottom: 5px solid var(--accent); }
    .mzn-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mzn-opener-caption { border-top: 1px solid var(--ink); padding-top: 3mm; }
    .mzn-opener-ink { background: var(--ink); color: var(--paper); padding: 5.5mm 6mm; }
    .mzn-opener-ink .mzn-opener-mark { color: #7FC0B0; }
    .mzn-opener-ink .chapter-title { color: var(--paper); font-weight: 800; letter-spacing: -0.03em; }
    .mzn-opener-ink .chapter-deck { color: rgba(255,255,255,0.84); }
    .mzn-ink-rule { display: block; width: 100%; height: 6px; background: var(--accent); margin-top: 3.4mm; }
    .mzn-opener-split { border-bottom: 3px solid var(--ink); }
    .mzn-split-frame { margin: 0; aspect-ratio: 1 / 1; max-height: 178px; overflow: hidden; border: 3px solid var(--ink); background: var(--soft); display: grid; place-items: center; }
    .mzn-split-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .mzn-split-fallback { font-family: var(--display); font-size: 40pt; font-weight: 800; color: var(--accent); line-height: 1; }
    .mzn-gallery-row { display: grid; grid-template-columns: 16mm 1fr; gap: 4.5mm; align-items: start; margin-top: 2mm; }
    .mzn-gallery-chip { display: block; width: 16mm; height: 16mm; background: var(--accent); color: #FFFFFF; font-family: var(--display); font-size: 15pt; font-weight: 800; line-height: 16mm; text-align: center; }
    .mzn-gallery-rule { display: block; height: 3px; background: var(--ink); margin-top: 3mm; }

    .mzn-pullquote { margin: 7mm 0; padding: 4.4mm 5mm 4.4mm 0; border-left: 10px solid var(--accent); background: var(--soft); break-inside: avoid; page-break-inside: avoid; }
    .mzn-pullquote-label { margin: 0 0 1.8mm 5mm; font-size: 7.2pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); }
    .mzn-pullquote blockquote { margin: 0; padding: 0 0 0 5mm !important; border: none !important; background: transparent !important; font-family: var(--display); font-size: 16.5pt; font-weight: 700; line-height: 1.32; color: var(--ink); }
    .mzn-pullquote blockquote::before { display: none; }
    .mzn-pullquote-meta { margin: 2.2mm 0 0 5mm; font-size: 7.2pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); }

    .mzn-callout { position: relative; border: 1px solid var(--rule); background: var(--paper); padding: 5mm 5mm 4.4mm; border-radius: 0; border-top-width: 6px; }
    .mzn-callout-lift { border-top-color: var(--accent); }
    .mzn-callout-steps { border-top-color: var(--ink); background: var(--soft); }
    .mzn-callout-tab { position: absolute; top: -3mm; right: 4mm; background: var(--ink); color: var(--paper); padding: 0.6mm 2.2mm; font-size: 7pt; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; }
    .mzn-callout ul { font-size: 9.6pt; line-height: 1.58; }
    .mzn-callout .card-kicker { border-bottom: 2px solid var(--ink); padding-bottom: 1.8mm; }

    .mzn-tracker-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; border-bottom: 5px solid var(--ink); padding-bottom: 3mm; margin-bottom: 4mm; }
    .mzn-tracker-head h2 { font-family: var(--display); font-weight: 800; font-size: 24pt; letter-spacing: -0.03em; text-transform: uppercase; margin: 1mm 0 0; }
    .mzn-tracker-note { margin: 0; font-size: 8.6pt; color: var(--muted); max-width: 56mm; text-align: right; }
    .mzn-tracker-table tbody tr:nth-child(odd) td { background: var(--soft); }
    .mzn-tracker-table th { background: var(--ink); color: var(--paper); }
    .mzn-tracker-table .trk-box { border-width: 2px; border-radius: 1px; border-color: var(--ink); }
    .mzn-ref-head { border-bottom: 5px solid var(--ink); padding-bottom: 3mm; margin-bottom: 3mm; }
    .mzn-ref-head h2 { font-family: var(--display); font-weight: 800; font-size: 24pt; letter-spacing: -0.03em; text-transform: uppercase; margin: 1mm 0 0; }
    .mzn-src { display: grid; grid-template-columns: 1fr 1fr; gap: 0 7mm; }
    .mzn-src li { border-top: 1px solid var(--rule); }
    .mzn-src .src-num { font-weight: 800; color: var(--accent); }
  `,
};
