import { accessiblePalette, fontStack, googleFontsUrl } from "../artDirection";
import {
  artImage,
  byline,
  cut,
  deckFor,
  docCode,
  escapeHtml,
  folioChrome,
  footerTag,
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

export const executiveDossier: PublicationBlueprint = {
  id: "executive_dossier",
  label: "Executive Dossier",
  feel: "McKinsey · HBR Special Issue",
  description:
    "Typographic authority band over a full-width panoramic art strip, abstract front matter, restrained evidence tables, and numbered footnotes.",
  archetype: "editorial_monograph",
  fonts: {
    displayFont: "Lora",
    bodyFont: "Inter",
    displayStack: fontStack("Lora"),
    bodyStack: fontStack("Inter"),
    googleFontsUrl: googleFontsUrl("Lora", "Inter"),
  },
  palette: accessiblePalette({
    paper: "#F6F5F1",
    ink: "#182135",
    muted: "#4E5666",
    accent: "#7A4A24",
    rule: "#DAD8D0",
    soft: "#ECEAE3",
  }),
  sectionWord: "Section",

  cover(book) {
    const art = artImage(book, "exd-strip-art");
    return `<section class="cover cover-page blueprint-executive_dossier archetype-${this.archetype} ${
      art ? "exd-has-art" : "exd-type-only"
    }">
      <header class="exd-band">
        <span class="exd-band-label">${escapeHtml(cut(book.eyebrow, 44))}</span>
        <span class="exd-band-code">${escapeHtml(docCode(book, "REPORT"))}</span>
      </header>
      <div class="exd-titleblock">
        <h1 class="exd-title">${escapeHtml(book.title)}</h1>
        <p class="exd-deck">${escapeHtml(deckFor(book, 148))}</p>
      </div>
      <figure class="exd-strip">
        ${art || `<span class="exd-strip-empty" aria-hidden="true"><span></span></span>`}
      </figure>
      <footer class="exd-meta">
        <span>${escapeHtml(byline(book) || book.eyebrow)}</span>
        <span>${book.chapterCount} sections · ${wordsLabel(book)}</span>
        <span>${book.year}</span>
      </footer>
    </section>`;
  },

  frontMatter(book) {
    const findings = book.outcomes
      .map(
        (outcome, index) => `<li class="exd-finding">
          <p class="exd-finding-label">Finding ${String(index + 1).padStart(2, "0")}</p>
          <strong>${escapeHtml(outcome.label)}</strong>
          <span class="exd-finding-detail">${escapeHtml(outcome.detail)}</span>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter exd-frontmatter">
      ${folioChrome(book, "Abstract")}
      <div class="exd-abstract">
        <p class="kicker">Abstract</p>
        <p class="exd-abstract-thesis">${escapeHtml(book.thesis)}</p>
        <div class="exd-abstract-body">
          ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
        </div>
      </div>
      <p class="exd-fm-label">Evidence summary</p>
      <ul class="exd-findings">${findings}</ul>
      <dl class="exd-fm-meta">
        <div><dt>Scope</dt><dd>${book.chapterCount} sections</dd></div>
        <div><dt>Length</dt><dd>${wordsLabel(book)}</dd></div>
        <div><dt>Prepared for</dt><dd>${escapeHtml(cut(book.targetBuyer || book.niche || book.title, 40))}</dd></div>
      </dl>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<tr>
          <td class="exd-toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</td>
          <td class="exd-toc-title">
            <a href="#chapter-${chapter.chapterIndex}">${escapeHtml(chapter.title)}</a>
            ${chapter.summary ? `<span class="exd-toc-sum toc-summary">${escapeHtml(chapter.summary)}</span>` : ""}
          </td>
          <td class="exd-toc-meta">${minutesLabel(chapter.readMinutes)}</td>
        </tr>`,
      )
      .join("");
    return `<nav class="toc exd-contents" id="contents">
      <header class="exd-toc-head">
        <p class="kicker">Contents</p>
        <h2>Section Register</h2>
      </header>
      <table class="exd-register">
        <thead>
          <tr><th class="exd-toc-num">No.</th><th>Section</th><th class="exd-toc-meta">Read</th></tr>
        </thead>
        <tbody>
          ${rows}
          <tr>
            <td class="exd-toc-num">14</td>
            <td class="exd-toc-title"><a href="#tracker">14-Day Action Tracker</a><span class="exd-toc-sum toc-summary">Printable execution register.</span></td>
            <td class="exd-toc-meta">Print</td>
          </tr>
          <tr>
            <td class="exd-toc-num">§</td>
            <td class="exd-toc-title"><a href="#sources">References &amp; Further Reading</a><span class="exd-toc-sum toc-summary">Verified source register.</span></td>
            <td class="exd-toc-meta">Back</td>
          </tr>
        </tbody>
      </table>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const meta = `<div class="exd-opener-meta">
      <span class="exd-opener-section">${escapeHtml(input.sectionWord)} ${num}</span>
      <span>${minutesLabel(input.readMinutes)}</span>
      <span class="exd-opener-total">${num} / ${String(input.totalChapters).padStart(2, "0")}</span>
    </div>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "exd-opener-art");
      return `<header class="chapter-opener exd-opener ${openerClass}">
        ${meta}
        ${art ? `<figure class="exd-opener-figure">${art}</figure>` : ""}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        <span class="exd-opener-rule" aria-hidden="true"></span>
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "exd-split-art");
      return `<header class="chapter-opener exd-opener exd-opener-split ${openerClass}">
        <div class="exd-split-copy">
          ${meta}
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
        <div class="exd-split-aside">
          <table class="exd-split-facts">
            <tbody>
              <tr><th>Section</th><td>${num}</td></tr>
              <tr><th>Reading</th><td>${minutesLabel(input.readMinutes)}</td></tr>
              <tr><th>Total</th><td>${input.totalChapters} sections</td></tr>
            </tbody>
          </table>
          ${art ? `<figure class="exd-split-figure">${art}</figure>` : ""}
        </div>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener exd-opener exd-opener-navy ${openerClass}">
        ${meta}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        <span class="exd-navy-rule" aria-hidden="true"></span>
      </header>`;
    }

    return `<header class="chapter-opener exd-opener ${openerClass}">
      ${meta}
      <div class="exd-gallery-row">
        <span class="exd-gallery-num" aria-hidden="true">${num}</span>
        <div class="exd-gallery-main">
          <span class="exd-gallery-rule" aria-hidden="true"></span>
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </div>
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote exd-pullquote">
      <p class="exd-pullquote-label">Key finding</p>
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="exd-pullquote-meta">${escapeHtml(
        input.attribution || `Section ${String(input.chapterIndex).padStart(2, "0")}`,
      )}</p>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card exd-callout ${isTakeaway ? "exd-callout-evidence" : "exd-callout-actions"}">
      <header class="exd-callout-head">
        <span class="exd-callout-kind">${isTakeaway ? "Evidence" : "Actions"}</span>
        <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      </header>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page exd-tracker" id="tracker">
      ${footerTag(`Execution register · ${input.chapterCount} sections`)}
      <header class="exd-tracker-head">
        <p class="kicker">Execution Register</p>
        <h2>14-Day Action Tracker</h2>
        <p class="exd-tracker-note">One row per day. Every milestone prints in full and every box is a square you can tick.</p>
      </header>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "exd-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page exd-references" id="sources">
      ${footerTag(input.colophon)}
      <header class="exd-ref-head">
        <p class="kicker">References</p>
        <h2>References &amp; Further Reading</h2>
        <p class="frontmatter-deck">Numbered source register. Each entry was cited in at least one section.</p>
      </header>
      ${sourceDirectory(input, "exd-src")}
    </section>`;
  },

  styles: `
    /* ---- Executive Dossier: authority band, panoramic strip, evidence register ---- */
    .cover.blueprint-executive_dossier { padding: 0; display: flex; flex-direction: column; background: var(--paper); color: var(--ink); }
    .exd-band { display: flex; justify-content: space-between; align-items: baseline; gap: 3cqw; padding: 5.5% 8% 2.4%; border-bottom: 2px solid var(--ink); background: var(--paper); }
    .exd-band-label { font-size: 1.3cqw; letter-spacing: 0.24em; text-transform: uppercase; color: var(--accent); font-weight: 700; }
    .exd-band-code { font-size: 1.2cqw; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }
    .exd-titleblock { padding: 4% 8% 3%; }
    .exd-title { margin: 0 0 2.2cqw; font-family: var(--display); font-weight: 600; font-size: 6.4cqw; line-height: 1.04; letter-spacing: -0.02em; color: var(--ink); text-wrap: balance; overflow-wrap: break-word; }
    .exd-deck { margin: 0; font-size: 2cqw; line-height: 1.44; color: var(--muted); max-width: 46ch; }
    .exd-strip { margin: 0 8%; width: 84%; aspect-ratio: 21 / 9; max-height: 92mm; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink); overflow: hidden; background: var(--soft); }
    .exd-strip-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .exd-strip-empty { display: grid; place-items: center; width: 100%; height: 100%; background: repeating-linear-gradient(135deg, var(--soft) 0 10px, var(--paper) 10px 20px); }
    .exd-strip-empty span { display: block; width: 34%; height: 2px; background: var(--accent); }
    .exd-meta { margin-top: auto; display: grid; grid-template-columns: 1fr auto auto; gap: 4cqw; align-items: baseline; padding: 3% 8% 5%; border-top: 1px solid var(--rule); font-size: 1.1cqw; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
    .exd-meta span:first-child { color: var(--ink); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .exd-abstract { border-top: 3px solid var(--ink); padding-top: 4mm; margin: 4mm 0 7mm; }
    .exd-abstract-thesis { margin: 0 0 4mm; font-family: var(--display); font-size: 15pt; line-height: 1.42; color: var(--ink); max-width: 140mm; }
    .exd-abstract-body p { font-size: 9.8pt; line-height: 1.68; }
    .exd-fm-label { margin: 0 0 3mm; font-size: 7.6pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: var(--muted); }
    .exd-findings { list-style: none; margin: 0 0 6mm; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink); }
    .exd-finding { padding: 3.4mm 3mm; border-right: 1px solid var(--rule); }
    .exd-finding:last-child { border-right: none; }
    .exd-finding-label { margin: 0 0 1.6mm; font-size: 7pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--accent); font-weight: 700; }
    .exd-finding strong { display: block; font-family: var(--display); font-size: 10.8pt; font-weight: 600; line-height: 1.3; margin-bottom: 1.2mm; }
    .exd-finding-detail { display: block; font-size: 8.6pt; line-height: 1.5; color: var(--muted); }
    .exd-fm-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; margin: 0; padding-top: 3mm; border-top: 1px solid var(--rule); }
    .exd-fm-meta dt { margin: 0; font-size: 7pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); }
    .exd-fm-meta dd { margin: 1mm 0 0; font-family: var(--display); font-size: 10.4pt; }

    .exd-toc-head { border-bottom: 3px solid var(--ink); padding-bottom: 3mm; margin-bottom: 2mm; }
    .exd-toc-head h2 { font-family: var(--display); font-weight: 600; font-size: 24pt; letter-spacing: -0.018em; margin: 1.4mm 0 0; }
    .exd-register { width: 100%; border-collapse: collapse; font-size: 9.4pt; }
    .exd-register th { text-align: left; padding: 2mm 2mm; font-size: 7.2pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); border-bottom: 1px solid var(--ink); background: transparent; }
    .exd-register td { padding: 3mm 2mm; border-bottom: 1px dotted var(--rule); vertical-align: top; }
    .exd-toc-num { width: 12mm; font-family: var(--display); font-size: 11pt; color: var(--accent); }
    .exd-toc-title a { font-weight: 600; color: var(--ink); text-decoration: none; }
    .exd-toc-sum { display: block; font-size: 8.4pt; line-height: 1.44; color: var(--muted); margin-top: 0.8mm; }
    .exd-toc-meta { width: 22mm; text-align: right; font-size: 7.4pt; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }

    .exd-opener-meta { display: grid; grid-template-columns: auto auto 1fr; gap: 4mm; border-bottom: 1px solid var(--ink); padding-bottom: 2mm; font-size: 7.4pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); }
    .exd-opener-section { color: var(--accent); font-weight: 700; }
    .exd-opener-total { text-align: right; }
    .exd-opener-figure { margin: 4mm 0 4mm; aspect-ratio: 21 / 8; max-height: 164px; overflow: hidden; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink); }
    .exd-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .exd-opener-rule { display: block; height: 1px; background: var(--ink); margin-top: 3mm; }
    .exd-opener-navy { background: var(--ink); color: var(--paper); padding: 6mm; }
    .exd-opener-navy .exd-opener-meta { color: rgba(255,255,255,0.7); border-bottom-color: rgba(255,255,255,0.28); }
    .exd-opener-navy .exd-opener-section { color: #D9B382; }
    .exd-opener-navy .chapter-title { color: var(--paper); }
    .exd-opener-navy .chapter-deck { color: rgba(255,255,255,0.82); }
    .exd-navy-rule { display: block; width: 30%; height: 3px; background: #C79A63; margin-top: 3.4mm; }
    .exd-split-aside { border-left: 1px solid var(--rule); padding-left: 5mm; }
    .exd-split-facts { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
    .exd-split-facts th { text-align: left; font-weight: 500; color: var(--muted); font-size: 7.4pt; letter-spacing: 0.14em; text-transform: uppercase; padding: 1.4mm 0; border-bottom: 1px solid var(--rule); }
    .exd-split-facts td { text-align: right; padding: 1.4mm 0; border-bottom: 1px solid var(--rule); color: var(--ink); }
    .exd-split-figure { margin: 3mm 0 0; aspect-ratio: 16 / 6; max-height: 118px; overflow: hidden; }
    .exd-split-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .exd-gallery-row { display: grid; grid-template-columns: 22mm 1fr; gap: 6mm; align-items: start; margin-top: 4mm; }
    .exd-gallery-num { font-family: var(--display); font-size: 40pt; line-height: 0.86; color: var(--accent); }
    .exd-gallery-rule { display: block; height: 1px; background: var(--ink); margin-bottom: 3mm; }

    .exd-pullquote { margin: 7mm 0; border: 1px solid var(--rule); border-left: 4px solid var(--accent); background: var(--paper); padding: 4.4mm 5mm; break-inside: avoid; page-break-inside: avoid; }
    .exd-pullquote-label { margin: 0 0 2mm; font-size: 7.2pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); font-weight: 700; }
    .exd-pullquote blockquote { margin: 0; border: none !important; background: transparent !important; padding: 0 !important; font-family: var(--display); font-style: italic; font-size: 15.5pt; line-height: 1.44; color: var(--ink); }
    .exd-pullquote blockquote::before { display: none; }
    .exd-pullquote-meta { margin: 2.4mm 0 0; font-size: 7.2pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }

    .exd-callout { border: 1px solid var(--ink); border-top-width: 4px; background: var(--paper); padding: 4.4mm 5mm; border-radius: 0; }
    .exd-callout-evidence { border-top-color: var(--accent); }
    .exd-callout-actions { border-top-color: var(--ink); background: var(--soft); }
    .exd-callout-head { display: flex; align-items: baseline; justify-content: space-between; gap: 4mm; border-bottom: 1px solid var(--rule); padding-bottom: 2mm; margin-bottom: 2.4mm; }
    .exd-callout-kind { font-size: 7pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); }
    .exd-callout-head .card-kicker { margin: 0; }
    .exd-callout ul { font-size: 9.4pt; line-height: 1.56; }
    .exd-callout .checklist li { border-bottom: 1px dotted var(--rule); }

    .exd-tracker-head { border-top: 3px solid var(--ink); padding-top: 3mm; margin-bottom: 4mm; }
    .exd-tracker-head h2 { font-family: var(--display); font-weight: 600; font-size: 24pt; letter-spacing: -0.018em; margin: 1.4mm 0 2mm; }
    .exd-tracker-note { margin: 0; font-size: 8.8pt; line-height: 1.5; color: var(--muted); max-width: 128mm; }
    .exd-tracker-table th { background: var(--ink); color: var(--paper); }
    .exd-tracker-table .trk-day { font-family: var(--display); font-size: 11pt; color: var(--accent); white-space: nowrap; }
    .exd-tracker-table .trk-box { border-radius: 0; border-width: 1.5px; }
    .exd-ref-head { border-top: 3px solid var(--ink); padding-top: 3mm; margin-bottom: 3mm; }
    .exd-ref-head h2 { font-family: var(--display); font-weight: 600; font-size: 24pt; letter-spacing: -0.018em; margin: 1.4mm 0 2mm; }
    .exd-src li { border-top: 1px solid var(--rule); }
    .exd-src .src-num { font-family: var(--display); font-size: 11pt; color: var(--accent); }
  `,
};
