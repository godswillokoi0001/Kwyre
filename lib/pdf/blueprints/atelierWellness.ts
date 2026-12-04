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

export const atelierWellness: PublicationBlueprint = {
  id: "atelier_wellness",
  label: "Atelier Wellness",
  feel: "Boutique Print · Slow Living",
  description:
    "Soft gallery card cover with a centred framed plate, generous margins, hairline dividers, and gentle numbered protocol cards.",
  archetype: "editorial_monograph",
  fonts: {
    displayFont: "Cormorant Garamond",
    bodyFont: "DM Sans",
    displayStack: fontStack("Cormorant Garamond"),
    bodyStack: fontStack("DM Sans"),
    googleFontsUrl: googleFontsUrl("Cormorant Garamond", "DM Sans"),
  },
  palette: accessiblePalette({
    paper: "#F7F5EF",
    ink: "#1F2A22",
    muted: "#566257",
    accent: "#55694C",
    rule: "#DCDCCF",
    soft: "#EEEFE6",
  }),
  sectionWord: "Practice",

  cover(book) {
    const art = artImage(book, "atw-art");
    return `<section class="cover cover-page blueprint-atelier_wellness archetype-${this.archetype} ${
      art ? "atw-has-art" : "atw-type-only"
    }">
      <div class="atw-card">
        <p class="atw-mark">${escapeHtml(cut(book.eyebrow, 44))}</p>
        <figure class="atw-plate">
          ${art || `<div class="atw-plate-empty"><span class="atw-plate-rule"></span></div>`}
        </figure>
        <h1 class="atw-title">${escapeHtml(book.title)}</h1>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
        <p class="atw-deck">${escapeHtml(deckFor(book, 138))}</p>
        <p class="atw-byline">${escapeHtml(byline(book) || imprintLine(book) || book.eyebrow)}</p>
      </div>
      <p class="atw-year">${book.year}</p>
    </section>`;
  },

  frontMatter(book) {
    const outcomes = book.outcomes
      .map(
        (outcome, index) => `<li class="atw-outcome">
          <span class="atw-outcome-num">${String(index + 1).padStart(2, "0")}</span>
          <strong>${escapeHtml(outcome.label)}</strong>
          <span class="atw-outcome-detail">${escapeHtml(outcome.detail)}</span>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter atw-frontmatter">
      ${folioChrome(book, "Before you begin")}
      <div class="atw-fm-head">
        <p class="kicker">A note before you begin</p>
        <h2>${escapeHtml(book.title)}</h2>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
      </div>
      <div class="atw-fm-note">
        ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      </div>
      <p class="atw-fm-label">Your practice, in three parts</p>
      <ol class="atw-outcome-list">${outcomes}</ol>
      <p class="atw-fm-meta">${book.chapterCount} chapters · ${wordsLabel(book)}</p>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<li>
          <a href="#chapter-${chapter.chapterIndex}">
            <span class="atw-toc-title">${escapeHtml(chapter.title)}</span>
            <span class="atw-leader" aria-hidden="true"></span>
            <span class="atw-toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
          </a>
          ${chapter.summary ? `<p class="atw-toc-sum toc-summary">${escapeHtml(chapter.summary)}</p>` : ""}
          <span class="atw-toc-read">${minutesLabel(chapter.readMinutes)}</span>
        </li>`,
      )
      .join("");
    return `<nav class="toc atw-contents" id="contents">
      <header class="atw-toc-head">
        <p class="kicker">Contents</p>
        <h2>The Sequence</h2>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
      </header>
      <ol class="atw-toc-list">
        ${rows}
        <li>
          <a href="#tracker">
            <span class="atw-toc-title">14-Day Action Tracker</span>
            <span class="atw-leader" aria-hidden="true"></span>
            <span class="atw-toc-num">14</span>
          </a>
          <p class="atw-toc-sum toc-summary">A printable ritual sheet for the next two weeks.</p>
        </li>
        <li>
          <a href="#sources">
            <span class="atw-toc-title">References</span>
            <span class="atw-leader" aria-hidden="true"></span>
            <span class="atw-toc-num">§</span>
          </a>
          <p class="atw-toc-sum toc-summary">Further reading, quietly cited.</p>
        </li>
      </ol>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const mark = `<p class="atw-opener-mark">${escapeHtml(
      input.sectionWord,
    )} ${num} · ${minutesLabel(input.readMinutes)}</p>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "atw-opener-art");
      return `<header class="chapter-opener atw-opener ${openerClass}">
        ${mark}
        ${art ? `<figure class="atw-opener-figure">${art}</figure>` : ""}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "atw-split-art");
      return `<header class="chapter-opener atw-opener ${openerClass}">
        <div class="atw-split-copy">
          ${mark}
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
        <figure class="atw-split-figure">
          ${art || `<span class="atw-split-fallback" aria-hidden="true">${num}</span>`}
        </figure>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener atw-opener atw-opener-tint ${openerClass}">
        ${mark}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
      </header>`;
    }

    return `<header class="chapter-opener atw-opener ${openerClass}">
      ${mark}
      <p class="atw-gallery-num" aria-hidden="true">${num}</p>
      <div class="atw-divider" aria-hidden="true"><span></span></div>
      <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
      ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote atw-pullquote">
      <div class="atw-pullquote-rule" aria-hidden="true"></div>
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="atw-pullquote-meta">${escapeHtml(
        input.attribution || `Practice ${String(input.chapterIndex).padStart(2, "0")}`,
      )}</p>
      <div class="atw-pullquote-rule atw-pullquote-rule-low" aria-hidden="true"></div>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card atw-callout ${isTakeaway ? "atw-callout-note" : "atw-callout-protocol"}">
      <p class="atw-callout-label">${isTakeaway ? "Gentle reminders" : "Daily protocol"}</p>
      <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page atw-tracker" id="tracker">
      ${footerTag(`Practice plan · ${input.chapterCount} chapters`)}
      <header class="atw-tracker-head">
        <p class="kicker">Practice Plan</p>
        <h2>14-Day Action Tracker</h2>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
        <p class="frontmatter-deck">Print this page. One small practice each day, marked gently as you go.</p>
      </header>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "atw-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page atw-references" id="sources">
      ${footerTag(input.colophon)}
      <header class="atw-ref-head">
        <p class="kicker">Further Reading</p>
        <h2>References &amp; Further Reading</h2>
        <div class="atw-divider" aria-hidden="true"><span></span></div>
      </header>
      ${sourceDirectory(input, "atw-src")}
    </section>`;
  },

  styles: `
    /* ---- Atelier Wellness: soft gallery card, hairline dividers, airy margins ---- */
    .cover.blueprint-atelier_wellness { display: grid; place-items: center; padding: 8% 9%; background: #F2EFE6; color: #1F2A22; }
    .atw-card { display: flex; flex-direction: column; align-items: center; gap: 3cqw; width: 100%; height: 100%; padding: 7% 7.5%; border: 1px solid #D3D2C2; background: var(--paper); text-align: center; }
    .atw-mark { margin: 0; font-size: 1.28cqw; letter-spacing: 0.3em; text-transform: uppercase; color: #6C7566; }
    .atw-plate { margin: 0; width: 100%; flex: 1; min-height: 34cqw; max-height: 104mm; padding: 1.2cqw; border: 1px solid #D8D6C6; background: #FBFAF4; overflow: hidden; }
    .atw-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .atw-plate-empty { display: grid; place-items: center; width: 100%; height: 100%; background: radial-gradient(circle at 50% 42%, #E8E9DC, #F6F4EA 72%); }
    .atw-plate-rule { width: 22%; height: 1px; background: #A9B49A; }
    .atw-title { margin: 0; font-family: var(--display); font-weight: 600; font-size: 6.6cqw; line-height: 1.04; letter-spacing: -0.012em; color: #1F2A22; text-wrap: balance; }
    .atw-divider { display: flex; align-items: center; justify-content: center; width: 100%; }
    .atw-divider span { display: block; width: 20mm; height: 1px; background: #B6BFA9; }
    .atw-deck { margin: 0; font-family: var(--display); font-style: italic; font-size: 2.1cqw; line-height: 1.5; color: #566257; max-width: 40ch; }
    .atw-byline { margin: 0; font-size: 1.2cqw; letter-spacing: 0.24em; text-transform: uppercase; color: #6C7566; }
    .atw-year { position: absolute; bottom: 3.4%; right: 6%; margin: 0; font-size: 1.1cqw; letter-spacing: 0.26em; color: #8C9484; }

    .atw-fm-head { text-align: center; margin: 6mm auto 7mm; max-width: 150mm; }
    .atw-fm-head h2 { font-family: var(--display); font-size: 27pt; font-weight: 600; letter-spacing: -0.01em; margin: 2mm 0 3mm; }
    .atw-fm-note { margin: 0 auto 8mm; max-width: 142mm; text-align: center; }
    .atw-fm-note p { font-size: 10.6pt; line-height: 1.72; color: var(--ink); }
    .atw-fm-label { text-align: center; font-size: 7.8pt; letter-spacing: 0.28em; text-transform: uppercase; color: var(--accent); margin: 0 0 4mm; }
    .atw-outcome-list { list-style: none; margin: 0 auto; padding: 0; max-width: 150mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4.5mm; text-align: center; }
    .atw-outcome { padding: 4.5mm 3mm; border: 1px solid var(--rule); border-radius: 12px; background: var(--soft); }
    .atw-outcome-num { display: block; margin: 0 auto 2mm; width: 8mm; height: 8mm; border-radius: 50%; border: 1px solid #B6BFA9; font-family: var(--display); font-size: 10.6pt; line-height: 8mm; color: #55694C; }
    .atw-outcome strong { display: block; font-family: var(--display); font-size: 11.6pt; font-weight: 600; line-height: 1.3; margin-bottom: 1.6mm; }
    .atw-outcome-detail { display: block; font-size: 8.8pt; line-height: 1.55; color: var(--muted); }
    .atw-fm-meta { text-align: center; margin: 7mm 0 0; font-size: 8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }

    .atw-toc-head { text-align: center; margin-bottom: 4mm; }
    .atw-toc-head h2 { font-family: var(--display); font-size: 26pt; font-weight: 600; margin: 2mm 0 3mm; }
    .atw-toc-list { list-style: none; margin: 0; padding: 0; max-width: 148mm; margin-inline: auto; }
    .atw-toc-list li { padding: 3mm 0; border-bottom: 1px solid var(--rule); break-inside: avoid; page-break-inside: avoid; }
    .atw-toc-list a { display: grid; grid-template-columns: 1fr 22px 16mm; align-items: baseline; gap: 3mm; text-decoration: none; color: var(--ink); }
    .atw-toc-title { font-family: var(--display); font-size: 13pt; font-weight: 600; line-height: 1.28; }
    .atw-leader { display: block; height: 1px; border-bottom: 1px dotted #B9BFB0; align-self: center; }
    .atw-toc-num { font-family: var(--display); font-size: 10.6pt; color: var(--accent); text-align: right; }
    .atw-toc-sum { margin: 1.2mm 0 0; font-size: 8.6pt; line-height: 1.5; color: var(--muted); }
    .atw-toc-read { display: block; margin-top: 0.8mm; font-size: 7.4pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }

    .atw-opener { text-align: center; border-bottom: 1px solid var(--rule); padding-bottom: 4mm; }
    .atw-opener-mark { margin: 0 0 3mm; font-size: 7.6pt; letter-spacing: 0.26em; text-transform: uppercase; color: var(--accent); }
    .atw-opener-figure { margin: 0 0 5mm; aspect-ratio: 16 / 8; max-height: 186px; overflow: hidden; }
    .atw-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .atw-opener-tint { background: var(--soft); border: 1px solid var(--rule); border-radius: 12px; padding: 6mm 5mm; }
    .atw-gallery-num { margin: 0 0 2mm; font-family: var(--display); font-size: 46pt; font-weight: 600; line-height: 0.9; color: #C3CBB6; }
    .atw-split-figure { margin: 0; aspect-ratio: 4 / 5; max-height: 200px; overflow: hidden; border-radius: 10px; background: var(--soft); display: grid; place-items: center; }
    .atw-split-art { width: 100%; height: 100%; object-fit: cover; display: block; border-radius: 10px; }
    .atw-split-fallback { font-family: var(--display); font-size: 40pt; color: #C3CBB6; line-height: 1; }
    .atw-split-copy { text-align: left; }

    .atw-pullquote { margin: 8mm auto; padding: 0 10mm; text-align: center; max-width: 132mm; break-inside: avoid; page-break-inside: avoid; }
    .atw-pullquote blockquote { margin: 4mm 0 3mm; border: none !important; background: transparent !important; padding: 0 !important; font-family: var(--display); font-style: italic; font-size: 19pt; line-height: 1.36; color: var(--ink); }
    .atw-pullquote blockquote::before { display: none; }
    .atw-pullquote-rule { height: 1px; background: #C4CBB8; }
    .atw-pullquote-meta { margin: 0; font-size: 7.4pt; letter-spacing: 0.24em; text-transform: uppercase; color: var(--muted); }

    .atw-callout { border-radius: 12px; padding: 5mm 5.5mm; }
    .atw-callout-note { background: var(--soft); border: 1px solid var(--rule); border-top-width: 1px; }
    .atw-callout-protocol { background: #FBFAF4; border: 1px dashed #C4CBB8; }
    .atw-callout-label { margin: 0 0 1.6mm; font-size: 7.2pt; letter-spacing: 0.26em; text-transform: uppercase; color: var(--accent); }
    .atw-callout ul { font-size: 9.6pt; line-height: 1.62; }
    .atw-callout .checklist li::before { border-radius: 50%; border-color: #A5B098; }
    .atw-callout .checklist li { border-bottom-style: dotted; }

    .atw-tracker-head { text-align: center; margin-bottom: 4mm; }
    .atw-tracker-head h2 { font-family: var(--display); font-size: 25pt; font-weight: 600; margin: 2mm 0 3mm; }
    .atw-tracker-table { font-size: 9pt; }
    .atw-tracker-table th { background: var(--soft); border-bottom: 1px solid #B6BFA9; letter-spacing: 0.18em; }
    .atw-tracker-table td { border-bottom: 1px dotted var(--rule); }
    .atw-tracker-table .trk-box { border-radius: 50%; border-color: #A5B098; }
    .atw-ref-head { text-align: center; margin-bottom: 4mm; }
    .atw-ref-head h2 { font-family: var(--display); font-size: 25pt; font-weight: 600; margin: 2mm 0 3mm; }
    .atw-src li { border-top: 1px dotted var(--rule); }
  `,
};
