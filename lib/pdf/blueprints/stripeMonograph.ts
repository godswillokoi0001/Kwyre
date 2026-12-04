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

export const stripeMonograph: PublicationBlueprint = {
  id: "stripe_monograph",
  label: "Stripe Monograph",
  feel: "Stripe Press · Silicon Bestseller",
  description:
    "Two-zone architectural cover: a deep-slate typographic field over a crisp framed art plate, Swiss ledger contents, and restrained analytical insets.",
  archetype: "modern_playbook",
  fonts: {
    displayFont: "Space Grotesk",
    bodyFont: "Inter",
    displayStack: fontStack("Space Grotesk"),
    bodyStack: fontStack("Inter"),
    googleFontsUrl: googleFontsUrl("Space Grotesk", "Inter"),
  },
  palette: accessiblePalette({
    paper: "#F7F8FC",
    ink: "#121629",
    muted: "#4C536E",
    accent: "#2E40C8",
    rule: "#DCE0EE",
    soft: "#ECEFF8",
  }),
  sectionWord: "Section",

  cover(book) {
    const art = artImage(book, "spe-plate-art");
    return `<section class="cover cover-page blueprint-stripe_monograph archetype-${this.archetype} ${
      art ? "spe-has-art" : "spe-type-only"
    }">
      <div class="spe-typography">
        <header class="spe-rail">
          <span class="spe-wordmark">${escapeHtml(cut(book.eyebrow, 46))}</span>
          <span class="spe-year">${book.year}</span>
        </header>
        <h1 class="spe-title">${escapeHtml(book.title)}</h1>
        <p class="spe-deck">${escapeHtml(deckFor(book, 154))}</p>
        <ul class="spe-facts">
          <li><span>Chapters</span><strong>${book.chapterCount}</strong></li>
          <li><span>Words</span><strong>${book.totalWords.toLocaleString("en-US")}</strong></li>
          <li><span>Edition</span><strong>${book.year}</strong></li>
        </ul>
      </div>
      <figure class="spe-plate">
        ${art || `<div class="spe-plate-empty"><span class="spe-plate-rule"></span><span class="spe-plate-label">${escapeHtml(
          cut(publicCopy(book.thesis), 74),
        )}</span></div>`}
      </figure>
      <p class="spe-foot">${escapeHtml(byline(book) || imprintLine(book) || book.eyebrow)}</p>
    </section>`;
  },

  frontMatter(book) {
    const outcomes = book.outcomes
      .map(
        (outcome, index) => `<li class="spe-outcome">
          <span class="spe-outcome-index">${String(index + 1).padStart(2, "0")}</span>
          <div>
            <strong>${escapeHtml(outcome.label)}</strong>
            <span>${escapeHtml(outcome.detail)}</span>
          </div>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter spe-frontmatter">
      ${folioChrome(book, "Executive Summary")}
      <div class="spe-fm-head">
        <p class="kicker">Executive Summary</p>
        <p class="spe-fm-thesis">${escapeHtml(book.thesis)}</p>
      </div>
      <div class="spe-fm-body">
        ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      </div>
      <div class="spe-fm-outcomes">
        <p class="spe-fm-label">Reader outcomes</p>
        <ol class="spe-outcome-list">${outcomes}</ol>
      </div>
      <dl class="spe-fm-meta">
        <div><dt>Length</dt><dd>${wordsLabel(book)}</dd></div>
        <div><dt>Chapters</dt><dd>${book.chapterCount}</dd></div>
        <div><dt>Audience</dt><dd>${escapeHtml(cut(book.targetBuyer || book.niche || book.title, 46))}</dd></div>
      </dl>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<tr>
          <td class="spe-toc-index">${String(chapter.chapterIndex).padStart(2, "0")}</td>
          <td class="spe-toc-title">
            <a href="#chapter-${chapter.chapterIndex}">${escapeHtml(chapter.title)}</a>
            ${chapter.summary ? `<span class="spe-toc-sum toc-summary">${escapeHtml(chapter.summary)}</span>` : ""}
          </td>
          <td class="spe-toc-meta">${minutesLabel(chapter.readMinutes)}</td>
        </tr>`,
      )
      .join("");
    return `<nav class="toc spe-contents" id="contents">
      <header class="spe-toc-head">
        <p class="kicker">Contents</p>
        <h2>Table of Contents</h2>
      </header>
      <table class="spe-ledger">
        <thead>
          <tr><th>§</th><th>Section</th><th class="spe-toc-meta">Read</th></tr>
        </thead>
        <tbody>
          ${rows}
          <tr>
            <td class="spe-toc-index">14</td>
            <td class="spe-toc-title"><a href="#tracker">14-Day Action Tracker</a><span class="spe-toc-sum toc-summary">Printable execution ledger.</span></td>
            <td class="spe-toc-meta">Print</td>
          </tr>
          <tr>
            <td class="spe-toc-index">§</td>
            <td class="spe-toc-title"><a href="#sources">References &amp; Further Reading</a><span class="spe-toc-sum toc-summary">Verified source directory.</span></td>
            <td class="spe-toc-meta">Back</td>
          </tr>
        </tbody>
      </table>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const meta = `<div class="spe-opener-meta">
      <span>${escapeHtml(input.sectionWord)}</span>
      <span>${num} / ${String(input.totalChapters).padStart(2, "0")}</span>
      <span>${minutesLabel(input.readMinutes)}</span>
    </div>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "spe-opener-art");
      return `<header class="chapter-opener spe-opener ${openerClass}">
        ${meta}
        ${art ? `<figure class="spe-opener-figure">${art}</figure>` : ""}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "spe-split-art");
      return `<header class="chapter-opener spe-opener ${openerClass}">
        <div class="spe-split-aside">
          <p class="spe-split-index">${num}</p>
          <dl class="spe-split-facts">
            <div><dt>Read</dt><dd>${minutesLabel(input.readMinutes)}</dd></div>
            <div><dt>Part</dt><dd>${escapeHtml(input.sectionWord)} ${num}</dd></div>
          </dl>
        </div>
        <div class="spe-split-main">
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
          ${art ? `<figure class="spe-split-figure">${art}</figure>` : ""}
        </div>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener spe-opener spe-opener-solid ${openerClass}">
        ${meta}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        <span class="spe-opener-strike" aria-hidden="true"></span>
      </header>`;
    }

    return `<header class="chapter-opener spe-opener ${openerClass}">
      ${meta}
      <div class="spe-gallery-row">
        <span class="spe-gallery-index" aria-hidden="true">${num}</span>
        <div class="spe-gallery-main">
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
          <span class="spe-gallery-base" aria-hidden="true"></span>
        </div>
      </div>
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote spe-pullquote">
      <span class="spe-pullquote-index" aria-hidden="true">${String(input.chapterIndex).padStart(2, "0")}</span>
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="spe-pullquote-meta">${escapeHtml(input.attribution || "Operating note")}</p>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card spe-callout ${isTakeaway ? "spe-callout-analysis" : "spe-callout-checklist"}">
      <header class="spe-callout-head">
        <span class="spe-callout-tag">${isTakeaway ? "Analysis" : "Checklist"}</span>
        <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      </header>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item, index) => `<li><span class="spe-callout-num">${String(index + 1).padStart(2, "0")}</span><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page spe-tracker" id="tracker">
      ${footerTag(`Execution ledger · ${input.chapterCount} sections`)}
      <div class="spe-tracker-head">
        <div>
          <p class="kicker">Execution Ledger</p>
          <h2>14-Day Action Tracker</h2>
        </div>
        <p class="spe-tracker-note">Print this page. One row per day, no merged milestones.</p>
      </div>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "spe-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page spe-references" id="sources">
      ${footerTag(input.colophon)}
      <p class="kicker">References</p>
      <h2>References &amp; Further Reading</h2>
      ${sourceDirectory(input, "spe-src")}
    </section>`;
  },

  styles: `
    /* ---- Stripe Monograph: Swiss two-zone cover, ledger contents ---- */
    .cover.blueprint-stripe_monograph { padding: 0; display: grid; grid-template-rows: 1fr 44%; background: #0D1120; color: #F4F6FC; }
    .spe-typography { display: flex; flex-direction: column; gap: 2.4cqw; padding: 9% 9% 6%; }
    .spe-rail { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid rgba(157,168,201,0.32); padding-bottom: 2cqw; font-size: 1.3cqw; letter-spacing: 0.22em; text-transform: uppercase; color: #9DA8C9; }
    .spe-wordmark { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .spe-title { font-family: var(--display); font-weight: 700; font-size: 6.6cqw; line-height: 1.02; letter-spacing: -0.032em; color: #FFFFFF; margin: 0; text-wrap: balance; overflow-wrap: break-word; }
    .spe-deck { margin: 0; font-size: 2cqw; line-height: 1.46; color: #C7D0EA; max-width: 40ch; }
    .spe-facts { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; border-top: 1px solid rgba(157,168,201,0.28); padding-top: 2.4cqw; }
    .spe-facts li span { display: block; font-size: 1.1cqw; letter-spacing: 0.2em; text-transform: uppercase; color: #7F8BB0; }
    .spe-facts li strong { display: block; font-family: var(--display); font-size: 2.2cqw; line-height: 1.2; color: #FFFFFF; }
    .spe-plate { margin: 0; border-top: 1px solid rgba(141,162,255,0.4); overflow: hidden; background: #151B31; }
    .spe-plate-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .spe-plate-empty { display: flex; flex-direction: column; justify-content: flex-end; gap: 2cqw; height: 100%; padding: 5% 9%; background: radial-gradient(120% 130% at 80% 0%, rgba(77,102,255,0.28), transparent 62%); }
    .spe-plate-rule { width: 34%; height: 2px; background: #4D66FF; }
    .spe-plate-label { font-family: var(--display); font-size: 2.4cqw; line-height: 1.34; color: #D6DDF4; max-width: 34ch; }
    .spe-foot { position: absolute; bottom: 0; left: 0; right: 0; margin: 0; padding: 0 9% 3%; font-size: 1.15cqw; letter-spacing: 0.2em; text-transform: uppercase; color: #9DA8C9; }

    .spe-frontmatter .spe-fm-head { border-left: 4px solid var(--accent); padding-left: 5mm; margin: 6mm 0; }
    .spe-fm-thesis { font-family: var(--display); font-size: 15pt; line-height: 1.44; color: var(--ink); margin: 0; max-width: 118mm; }
    .spe-fm-body { columns: 2; column-gap: 8mm; margin-bottom: 7mm; }
    .spe-fm-body p { font-size: 9.8pt; line-height: 1.66; }
    .spe-fm-outcomes { border-top: 2px solid var(--ink); padding-top: 3.4mm; }
    .spe-fm-label { font-size: 8pt; letter-spacing: 0.22em; text-transform: uppercase; color: var(--accent); margin: 0 0 3mm; }
    .spe-outcome-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
    .spe-outcome { border-top: 1px solid var(--rule); padding-top: 2.6mm; }
    .spe-outcome-index { display: block; font-family: var(--display); font-size: 13pt; line-height: 1; color: var(--accent); margin-bottom: 1.4mm; }
    .spe-outcome strong { display: block; font-family: var(--display); font-size: 10.6pt; line-height: 1.3; margin-bottom: 1.2mm; }
    .spe-outcome div span { display: block; font-size: 8.8pt; line-height: 1.5; color: var(--muted); }
    .spe-fm-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; margin: 6mm 0 0; padding-top: 3mm; border-top: 1px solid var(--rule); }
    .spe-fm-meta dt { font-size: 7.6pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); margin: 0; }
    .spe-fm-meta dd { margin: 1mm 0 0; font-family: var(--display); font-size: 10.4pt; }

    .spe-toc-head { border-bottom: 2px solid var(--ink); padding-bottom: 3mm; margin-bottom: 2mm; }
    .spe-ledger { width: 100%; border-collapse: collapse; font-size: 9.6pt; }
    .spe-ledger th { text-align: left; font-size: 7.4pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); border-bottom: 1px solid var(--ink); padding: 2mm 2mm; background: transparent; }
    .spe-ledger td { border-bottom: 1px solid var(--rule); padding: 3mm 2mm; vertical-align: top; }
    .spe-toc-index { width: 13mm; font-family: var(--display); font-weight: 700; font-size: 12pt; color: var(--accent); }
    .spe-toc-title a { font-weight: 600; text-decoration: none; color: var(--ink); }
    .spe-toc-sum { display: block; font-size: 8.4pt; line-height: 1.46; color: var(--muted); margin-top: 0.8mm; }
    .spe-toc-meta { width: 24mm; text-align: right; font-size: 7.6pt; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }

    .spe-opener-meta { display: grid; grid-template-columns: auto auto 1fr; gap: 4mm; border-bottom: 2px solid var(--ink); padding-bottom: 2.2mm; font-size: 7.6pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
    .spe-opener-meta span:last-child { text-align: right; }
    .spe-opener-figure { margin: 4mm 0 5mm; aspect-ratio: 16 / 6; max-height: 172px; overflow: hidden; border: 1px solid var(--rule); }
    .spe-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .spe-opener-solid { background: var(--ink); color: var(--paper); padding: 6mm; }
    .spe-opener-solid .spe-opener-meta { color: rgba(255,255,255,0.74); border-bottom-color: rgba(255,255,255,0.3); }
    .spe-opener-solid .chapter-title { color: var(--paper); margin-bottom: 2mm; }
    .spe-opener-solid .chapter-deck { color: rgba(255,255,255,0.82); }
    .spe-opener-strike { display: block; width: 26%; height: 3px; background: var(--accent); margin-top: 3mm; }
    .spe-split-aside { border-right: 1px solid var(--rule); padding-right: 5mm; }
    .spe-split-index { margin: 0 0 2mm; font-family: var(--display); font-weight: 700; font-size: 38pt; line-height: 0.9; color: var(--accent); }
    .spe-split-facts dt { font-size: 7.2pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); margin: 0; }
    .spe-split-facts dd { margin: 0.6mm 0 2mm; font-size: 9.4pt; color: var(--ink); }
    .spe-split-figure { margin: 3mm 0 0; aspect-ratio: 16 / 5; max-height: 132px; overflow: hidden; }
    .spe-split-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .spe-gallery-row { display: grid; grid-template-columns: 18mm 1fr; gap: 5mm; align-items: start; margin-top: 3.4mm; }
    .spe-gallery-index { font-family: var(--display); font-weight: 700; font-size: 40pt; line-height: 0.82; color: var(--accent); }
    .spe-gallery-base { display: block; height: 1px; background: var(--ink); margin-top: 3mm; }

    .spe-pullquote { display: grid; grid-template-columns: 14mm 1fr; gap: 4mm; margin: 7mm 0; break-inside: avoid; page-break-inside: avoid; }
    .spe-pullquote-index { font-family: var(--display); font-size: 20pt; line-height: 1; color: var(--accent); border-top: 2px solid var(--accent); padding-top: 2mm; }
    .spe-pullquote blockquote { margin: 0; border: none !important; background: transparent !important; padding: 0 !important; font-family: var(--display); font-size: 15.5pt; line-height: 1.42; color: var(--ink); }
    .spe-pullquote blockquote::before { display: none; }
    .spe-pullquote-meta { grid-column: 2; margin: 0; font-size: 7.4pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }

    .spe-callout { background: var(--soft); border: 1px solid var(--rule); border-radius: 4px; padding: 4.4mm 5mm; }
    .spe-callout-head { display: flex; align-items: baseline; justify-content: space-between; gap: 4mm; border-bottom: 1px solid var(--rule); padding-bottom: 2mm; margin-bottom: 2.4mm; }
    .spe-callout-tag { font-size: 7.2pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--paper); background: var(--ink); padding: 0.8mm 2mm; border-radius: 2px; }
    .spe-callout-head .card-kicker { margin: 0; }
    .spe-callout ul { list-style: none; margin: 0; padding: 0; }
    .spe-callout li { display: grid; grid-template-columns: 9mm 1fr; gap: 2mm; align-items: start; padding: 1.6mm 0; border-bottom: 1px solid var(--rule); font-size: 9.4pt; line-height: 1.5; }
    .spe-callout li:last-child { border-bottom: none; }
    .spe-callout-num { font-family: var(--display); font-size: 9pt; color: var(--accent); }
    .spe-callout-checklist ul.checklist { padding-left: 0; }
    .spe-callout-checklist li { grid-template-columns: 9mm 1fr; }

    .spe-tracker-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; border-bottom: 2px solid var(--ink); padding-bottom: 3mm; margin-bottom: 4mm; }
    .spe-tracker-note { margin: 0; font-size: 8.4pt; line-height: 1.5; color: var(--muted); max-width: 62mm; text-align: right; }
    .spe-tracker-table th { background: var(--ink); color: var(--paper); }
    .spe-src .src-num { padding: 1mm 2mm; background: var(--ink); color: var(--paper); border-radius: 2px; }
  `,
};
