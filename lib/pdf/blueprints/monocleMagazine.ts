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
  issueNumber,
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

export const monocleMagazine: PublicationBlueprint = {
  id: "monocle_magazine",
  label: "Monocle Magazine",
  feel: "Kinfolk · Monocle · Cereal",
  description:
    "Edge-to-edge documentary cover under a deep editorial scrim, oversized serif masthead, sunken editor's letter, and asymmetric two-column magazine leads.",
  archetype: "glossy_magazine",
  fonts: {
    displayFont: "Playfair Display",
    bodyFont: "Plus Jakarta Sans",
    displayStack: fontStack("Playfair Display"),
    bodyStack: fontStack("Plus Jakarta Sans"),
    googleFontsUrl: googleFontsUrl("Playfair Display", "Plus Jakarta Sans"),
  },
  palette: accessiblePalette({
    paper: "#FBF7F1",
    ink: "#16130F",
    muted: "#5C5347",
    accent: "#97472A",
    rule: "#E4D9C9",
    soft: "#F3EBDE",
  }),
  sectionWord: "Chapter",

  cover(book) {
    const art = artImage(book, "bpm-art");
    const imprint = escapeHtml(cut(book.eyebrow, 48));
    return `<section class="cover cover-page blueprint-monocle_magazine archetype-${this.archetype} ${
      art ? "bpm-has-art" : "bpm-type-only"
    }">
      ${art}
      <div class="bpm-scrim" aria-hidden="true"></div>
      <div class="bpm-frame">
        <header class="bpm-masthead">
          <span class="bpm-imprint">${imprint}</span>
          <span class="bpm-issue">No. ${issueNumber(book)} · ${book.year}</span>
        </header>
        <div class="bpm-copy">
          <p class="bpm-kicker">${book.chapterCount} chapters · ${wordsLabel(book)}</p>
          <h1 class="bpm-title">${escapeHtml(book.title)}</h1>
          <p class="bpm-deck">${escapeHtml(deckFor(book, 148))}</p>
          <div class="bpm-rule" aria-hidden="true"></div>
          <p class="bpm-byline">${escapeHtml(byline(book) || imprintLine(book) || book.eyebrow)}</p>
        </div>
      </div>
    </section>`;
  },

  frontMatter(book) {
    const outcomes = book.outcomes
      .map(
        (outcome, index) => `<li class="bpm-outcome">
          <span class="bpm-outcome-num">${String(index + 1).padStart(2, "0")}</span>
          <span class="bpm-outcome-body">
            <strong>${escapeHtml(outcome.label)}</strong>
            <span>${escapeHtml(outcome.detail)}</span>
          </span>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter bpm-frontmatter">
      ${folioChrome(book, "Editor's Letter")}
      <p class="kicker">Editor's Letter</p>
      <div class="bpm-fm-grid">
        <h2 class="bpm-fm-title">${escapeHtml(book.title)}</h2>
        <div class="bpm-fm-note">
          ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        </div>
      </div>
      <p class="bpm-fm-label">What you will build</p>
      <ol class="bpm-outcomes">${outcomes}</ol>
      <p class="bpm-fm-meta">${book.chapterCount} chapters · ${wordsLabel(book)}</p>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<li>
          <a href="#chapter-${chapter.chapterIndex}">
            <span class="bpm-toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
            <span class="bpm-toc-body">
              <strong>${escapeHtml(chapter.title)}</strong>
              ${chapter.summary ? `<span class="bpm-toc-sum toc-summary">${escapeHtml(chapter.summary)}</span>` : ""}
            </span>
            <span class="bpm-toc-meta">${minutesLabel(chapter.readMinutes)}</span>
          </a>
        </li>`,
      )
      .join("");
    return `<nav class="toc bpm-contents" id="contents">
      <header class="bpm-toc-head">
        <p class="kicker">Contents</p>
        <h2>In This Issue</h2>
        <p class="bpm-toc-deck">${escapeHtml(cut(book.thesis, 132))}</p>
      </header>
      <ol class="bpm-toc-list">
        ${rows}
        <li><a href="#tracker">
          <span class="bpm-toc-num">14</span>
          <span class="bpm-toc-body"><strong>14-Day Action Tracker</strong><span class="bpm-toc-sum toc-summary">Printable daily execution table.</span></span>
          <span class="bpm-toc-meta">Print</span>
        </a></li>
        <li><a href="#sources">
          <span class="bpm-toc-num">§</span>
          <span class="bpm-toc-body"><strong>References</strong><span class="bpm-toc-sum toc-summary">Verified reading directory.</span></span>
          <span class="bpm-toc-meta">Back</span>
        </a></li>
      </ol>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const meta = `<div class="bpm-opener-meta">
      <span>${escapeHtml(input.sectionWord)} ${num}</span>
      <span>${minutesLabel(input.readMinutes)}</span>
    </div>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "bpm-opener-art");
      return `<header class="chapter-opener bpm-opener ${openerClass}">
        ${meta}
        ${art ? `<figure class="bpm-opener-figure">${art}</figure>` : ""}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "bpm-split-art");
      return `<header class="chapter-opener bpm-opener ${openerClass}">
        <div class="bpm-split-copy">
          ${meta}
          <p class="bpm-split-num" aria-hidden="true">${num}</p>
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
        <div class="bpm-split-media">
          ${art || `<span class="bpm-split-fallback">${escapeHtml(cut(publicCopy(input.imageCaption || input.deck || input.title), 92))}</span>`}
        </div>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener bpm-opener bpm-opener-ink ${openerClass}">
        ${meta}
        <div class="bpm-ink-row">
          <p class="bpm-ink-num" aria-hidden="true">${num}</p>
          <div>
            <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
            ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
          </div>
        </div>
      </header>`;
    }

    return `<header class="chapter-opener bpm-opener ${openerClass}">
      ${meta}
      <div class="bpm-gallery-row">
        <p class="bpm-gallery-num" aria-hidden="true">${num}</p>
        <div class="bpm-gallery-copy">
          <div class="bpm-gallery-rule" aria-hidden="true"></div>
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </div>
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote bpm-pullquote">
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="bpm-quote-mark">${escapeHtml(input.attribution || `Chapter ${String(input.chapterIndex).padStart(2, "0")}`)}</p>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card bpm-callout ${isTakeaway ? "bpm-callout-note" : "bpm-callout-checklist"}">
      <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
      <p class="bpm-callout-source">${escapeHtml(cut(input.chapterTitle, 58))}</p>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page bpm-tracker" id="tracker">
      ${footerTag(`Execution · ${input.chapterCount} chapters`)}
      <p class="kicker">Execution Plan</p>
      <h2>14-Day Action Tracker</h2>
      <p class="frontmatter-deck">Print this page and work down one day at a time. Each milestone maps to the systems in this issue.</p>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "bpm-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page bpm-references" id="sources">
      ${footerTag(input.colophon)}
      <p class="kicker">References</p>
      <h2>References &amp; Further Reading</h2>
      <p class="frontmatter-deck">Primary articles and market references cited across this issue.</p>
      ${sourceDirectory(input, "bpm-src")}
    </section>`;
  },

  styles: `
    /* ---- Monocle Magazine: full-bleed editorial cover + letter-spaced rails ---- */
    .cover.blueprint-monocle_magazine { padding: 0; display: block; background: #0E0D0B; color: #FBF7F1; }
    .bpm-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpm-scrim { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(12,11,9,0.46) 0%, rgba(12,11,9,0.10) 30%, rgba(12,11,9,0.68) 68%, rgba(10,9,8,0.97) 100%); }
    .blueprint-monocle_magazine.bpm-type-only { background: radial-gradient(120% 90% at 20% 0%, #2A241C 0%, #14110E 58%, #0B0A08 100%); }
    .bpm-frame { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: space-between; gap: 6cqw; height: 100%; min-height: 252mm; padding: 9% 8.5% 7.5%; }
    .bpm-masthead { display: flex; justify-content: space-between; align-items: baseline; gap: 3cqw; border-bottom: 1px solid rgba(255,255,255,0.34); padding-bottom: 2.2cqw; font-size: 1.32cqw; letter-spacing: 0.26em; text-transform: uppercase; color: rgba(255,255,255,0.84); }
    .bpm-imprint { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bpm-issue { flex-shrink: 0; white-space: nowrap; letter-spacing: 0.18em; }
    .bpm-copy { margin-top: auto; }
    .bpm-kicker { margin: 0 0 2.4cqw; padding-top: 1.4cqw; border-top: 2px solid #D08A63; font-size: 1.28cqw; letter-spacing: 0.22em; text-transform: uppercase; color: rgba(255,255,255,0.82); }
    .bpm-title { font-family: var(--display); font-weight: 700; font-size: 8.4cqw; line-height: 0.94; letter-spacing: -0.032em; color: #FFFFFF; margin: 0 0 2.6cqw; text-wrap: balance; overflow-wrap: break-word; }
    .bpm-deck { font-family: var(--display); font-style: italic; font-size: 2.1cqw; line-height: 1.4; color: rgba(255,255,255,0.9); max-width: 38ch; margin: 0 0 3cqw; }
    .bpm-rule { width: 82%; height: 1px; background: rgba(255,255,255,0.46); margin: 0 0 2.2cqw; }
    .bpm-byline { margin: 0; font-size: 1.24cqw; letter-spacing: 0.24em; text-transform: uppercase; color: rgba(255,255,255,0.8); }

    .bpm-frontmatter .bpm-fm-grid { display: grid; grid-template-columns: 0.9fr 1.1fr; gap: 9mm; align-items: start; margin: 6mm 0 7mm; }
    .bpm-fm-title { font-family: var(--display); font-size: 30pt; line-height: 1.04; letter-spacing: -0.025em; margin: 0; }
    .bpm-fm-note p { font-family: var(--body); font-size: 10.6pt; line-height: 1.66; }
    .bpm-fm-note p:first-child { border-left: 3px solid var(--accent); padding-left: 4mm; }
    .bpm-fm-label { font-size: 8pt; letter-spacing: 0.24em; text-transform: uppercase; color: var(--accent); border-bottom: 1px solid var(--rule); padding-bottom: 2mm; margin: 0 0 3mm; }
    .bpm-outcomes { list-style: none; margin: 0 0 6mm; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
    .bpm-outcome { border-top: 2px solid var(--ink); padding-top: 3mm; }
    .bpm-outcome-num { display: block; font-family: var(--display); font-size: 18pt; line-height: 1; color: var(--accent); margin-bottom: 1.6mm; }
    .bpm-outcome-body strong { display: block; font-family: var(--display); font-size: 11.4pt; line-height: 1.28; margin-bottom: 1.4mm; }
    .bpm-outcome-body span { display: block; font-size: 9pt; line-height: 1.5; color: var(--muted); }
    .bpm-fm-meta { border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 8.2pt; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }

    .bpm-contents .bpm-toc-head { border-bottom: 2px solid var(--ink); padding-bottom: 3.5mm; margin-bottom: 3mm; }
    .bpm-toc-deck { font-family: var(--display); font-style: italic; font-size: 11pt; line-height: 1.5; color: var(--muted); margin: 2mm 0 0; max-width: 120mm; }
    .bpm-toc-list { list-style: none; margin: 0; padding: 0; }
    .bpm-toc-list li { border-bottom: 1px solid var(--rule); break-inside: avoid; page-break-inside: avoid; }
    .bpm-toc-list a { display: grid; grid-template-columns: 32px 1fr 70px; column-gap: 10px; align-items: start; padding: 3.6mm 0; text-decoration: none; color: var(--ink); }
    .bpm-toc-num { font-family: var(--display); font-size: 16pt; line-height: 1.05; color: var(--accent); }
    .bpm-toc-body strong { display: block; font-family: var(--display); font-size: 12pt; line-height: 1.26; }
    .bpm-toc-sum { display: block; font-size: 8.6pt; line-height: 1.46; color: var(--muted); margin-top: 1mm; }
    .bpm-toc-meta { text-align: right; font-size: 7.8pt; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }

    .bpm-opener-meta { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--rule); padding-bottom: 2.4mm; font-size: 7.8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
    .bpm-opener-figure { margin: 4mm 0 5mm; aspect-ratio: 16 / 7; max-height: 196px; overflow: hidden; }
    .bpm-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpm-opener-ink { background: var(--ink); color: var(--paper); padding: 5.5mm 6mm; border-bottom: 4px solid var(--accent); }
    .bpm-opener-ink .bpm-opener-meta { color: rgba(255,255,255,0.74); border-bottom-color: rgba(255,255,255,0.22); }
    .bpm-opener-ink .chapter-title { color: var(--paper); }
    .bpm-opener-ink .chapter-deck { color: rgba(255,255,255,0.84); }
    .bpm-ink-row { display: grid; grid-template-columns: 24mm 1fr; gap: 5mm; align-items: start; margin-top: 3.5mm; }
    .bpm-ink-num { margin: 0; font-family: var(--display); font-size: 44pt; line-height: 0.86; color: var(--accent); }
    .bpm-split-num { margin: 3mm 0 1mm; font-family: var(--display); font-size: 34pt; line-height: 0.9; color: var(--accent); }
    .bpm-split-media { border: 1px solid var(--rule); background: var(--soft); aspect-ratio: 4 / 5; max-height: 210px; overflow: hidden; display: flex; align-items: flex-end; }
    .bpm-split-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpm-split-fallback { display: block; padding: 4.5mm; font-family: var(--display); font-style: italic; font-size: 10.4pt; line-height: 1.5; color: var(--muted); }
    .bpm-gallery-row { display: grid; grid-template-columns: 26mm 1fr; gap: 6mm; align-items: start; margin-top: 4mm; }
    .bpm-gallery-num { margin: 0; font-family: var(--display); font-weight: 700; font-size: 46pt; line-height: 0.82; color: var(--accent); }
    .bpm-gallery-rule { width: 100%; height: 1px; background: var(--ink); margin-bottom: 3mm; }

    .bpm-pullquote { margin: 7mm 0; padding: 4mm 0 4mm 8mm; border-left: 4px solid var(--accent); break-inside: avoid; page-break-inside: avoid; }
    .bpm-pullquote blockquote { border: none !important; background: transparent !important; padding: 0 !important; margin: 0; font-family: var(--display); font-style: italic; font-size: 17pt; line-height: 1.36; color: var(--ink); }
    .bpm-pullquote blockquote::before { display: none; }
    .bpm-quote-mark { margin: 2.6mm 0 0; font-size: 7.8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }

    .bpm-callout { background: var(--soft); border: 1px solid var(--rule); border-top: 3px solid var(--accent); padding: 4.6mm 5mm; border-radius: 2px; }
    .bpm-callout-checklist { background: var(--paper); }
    .bpm-callout-source { margin: 3mm 0 0; padding-top: 2mm; border-top: 1px solid var(--rule); font-size: 7.6pt; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }

    .bpm-tracker-table .trk-day { font-family: var(--display); font-size: 14pt; line-height: 1.2; color: var(--accent); white-space: nowrap; }
    .bpm-references .src-num { font-family: var(--display); font-size: 12pt; }
  `,
};
