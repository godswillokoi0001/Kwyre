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

export const boldPlaybook: PublicationBlueprint = {
  id: "bold_playbook",
  label: "Bold Playbook",
  feel: "High-Converting · Creator Tactical",
  description:
    "Thumbnail-legible 55/45 poster cover, punchy thesis block, bold numbered ladder contents, and sharp before-versus-after tear-down cards.",
  archetype: "bold_bestseller",
  fonts: {
    displayFont: "Archivo",
    bodyFont: "Plus Jakarta Sans",
    displayStack: fontStack("Archivo"),
    bodyStack: fontStack("Plus Jakarta Sans"),
    googleFontsUrl: googleFontsUrl("Archivo", "Plus Jakarta Sans"),
  },
  palette: accessiblePalette({
    paper: "#FFFFFF",
    ink: "#111318",
    muted: "#4E5563",
    accent: "#B8371E",
    rule: "#E2E4EA",
    soft: "#F4F5F8",
  }),
  sectionWord: "Play",

  cover(book) {
    const art = artImage(book, "bpl-art");
    return `<section class="cover cover-page blueprint-bold_playbook archetype-${this.archetype} ${
      art ? "bpl-has-art" : "bpl-type-only"
    }">
      <div class="bpl-visual">
        ${art || `<span class="bpl-visual-empty" aria-hidden="true"></span>`}
      </div>
      <div class="bpl-ink">
        <span class="bpl-stripe" aria-hidden="true"></span>
        <p class="bpl-ribbon"><span>${escapeHtml(cut(book.eyebrow, 42))}</span></p>
        <h1 class="bpl-title">${escapeHtml(book.title)}</h1>
        <p class="bpl-deck">${escapeHtml(deckFor(book, 130))}</p>
        <p class="bpl-proof">${book.chapterCount} chapters · ${wordsLabel(book)}</p>
        <p class="bpl-foot">${escapeHtml(byline(book) || imprintLine(book) || book.eyebrow)}</p>
      </div>
    </section>`;
  },

  frontMatter(book) {
    const tiles = book.outcomes
      .map(
        (outcome, index) => `<li class="bpl-tile">
          <span class="bpl-tile-num">${String(index + 1).padStart(2, "0")}</span>
          <strong>${escapeHtml(outcome.label)}</strong>
          <span class="bpl-tile-detail">${escapeHtml(outcome.detail)}</span>
        </li>`,
      )
      .join("");
    return `<section class="frontmatter bpl-frontmatter">
      ${folioChrome(book, "The thesis")}
      <p class="kicker">Read this first</p>
      <div class="bpl-thesis">
        <p class="bpl-thesis-label">The thesis</p>
        <p class="bpl-thesis-copy">${escapeHtml(book.thesis)}</p>
      </div>
      <div class="bpl-fm-note">
        ${book.editorNote.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
      </div>
      <p class="bpl-fm-label">What you'll build</p>
      <ol class="bpl-tiles">${tiles}</ol>
      <p class="bpl-fm-meta">${book.chapterCount} chapters · ${wordsLabel(book)}</p>
    </section>`;
  },

  contents(book) {
    const rows = book.chapters
      .map(
        (chapter) => `<li class="bpl-row">
          <a href="#chapter-${chapter.chapterIndex}">
            <span class="bpl-row-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
            <span class="bpl-row-body">
              <strong>${escapeHtml(chapter.title)}</strong>
              ${chapter.summary ? `<span class="bpl-row-sum toc-summary">${escapeHtml(chapter.summary)}</span>` : ""}
            </span>
            <span class="bpl-row-meta">${minutesLabel(chapter.readMinutes)}</span>
          </a>
        </li>`,
      )
      .join("");
    return `<nav class="toc bpl-contents" id="contents">
      <header class="bpl-toc-head">
        <p class="kicker">Contents</p>
        <h2>Run The Play</h2>
      </header>
      <ol class="bpl-ladder">
        ${rows}
        <li class="bpl-row">
          <a href="#tracker">
            <span class="bpl-row-num">14</span>
            <span class="bpl-row-body"><strong>14-Day Action Tracker</strong><span class="bpl-row-sum toc-summary">Print it. Check it off daily.</span></span>
            <span class="bpl-row-meta">Print</span>
          </a>
        </li>
        <li class="bpl-row">
          <a href="#sources">
            <span class="bpl-row-num">§</span>
            <span class="bpl-row-body"><strong>References</strong><span class="bpl-row-sum toc-summary">Every cited source, verified.</span></span>
            <span class="bpl-row-meta">Back</span>
          </a>
        </li>
      </ol>
    </nav>`;
  },

  chapterOpener(input) {
    const num = String(input.chapterIndex).padStart(2, "0");
    const openerClass = OPENER_CLASS[input.architecture] ?? "chapter-opener-gallery";
    const mark = `<p class="bpl-opener-mark"><span>${escapeHtml(
      input.sectionWord,
    )} ${num}</span><span>${minutesLabel(input.readMinutes)}</span></p>`;

    if (input.architecture === "panoramic") {
      const art = openerImage(input, "bpl-opener-art");
      return `<header class="chapter-opener bpl-opener ${openerClass}">
        ${art ? `<figure class="bpl-opener-figure">${art}</figure>` : ""}
        <div class="bpl-opener-slab">
          ${mark}
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </header>`;
    }

    if (input.architecture === "split") {
      const art = openerImage(input, "bpl-split-art");
      return `<header class="chapter-opener bpl-opener bpl-opener-split ${openerClass}">
        <figure class="bpl-split-figure">
          ${art || `<span class="bpl-split-fallback" aria-hidden="true">${num}</span>`}
        </figure>
        <div class="bpl-split-copy">
          ${mark}
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </header>`;
    }

    if (input.architecture === "ink") {
      return `<header class="chapter-opener bpl-opener bpl-opener-ink ${openerClass}">
        ${mark}
        <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
        ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        <span class="bpl-opener-bar" aria-hidden="true"></span>
      </header>`;
    }

    return `<header class="chapter-opener bpl-opener ${openerClass}">
      ${mark}
      <div class="bpl-gallery-row">
        <span class="bpl-gallery-num" aria-hidden="true">${num}</span>
        <div>
          <h2 class="chapter-title">${escapeHtml(input.title)}</h2>
          ${input.deck ? `<p class="chapter-deck">${escapeHtml(input.deck)}</p>` : ""}
        </div>
      </div>
    </header>`;
  },

  pullQuote(input) {
    return `<aside class="chapter-pullquote bpl-pullquote">
      <p class="bpl-pullquote-label">The one line that matters</p>
      <blockquote>${escapeHtml(publicCopy(input.text))}</blockquote>
      <p class="bpl-pullquote-meta">${escapeHtml(
        input.attribution || `Play ${String(input.chapterIndex).padStart(2, "0")}`,
      )}</p>
    </aside>`;
  },

  callout(input) {
    const isTakeaway = input.kind === "takeaways";
    return `<aside class="callout-card bpl-callout ${isTakeaway ? "bpl-callout-insight" : "bpl-callout-action"}">
      <p class="bpl-callout-flag">${isTakeaway ? "Key insight" : "Take action"}</p>
      <p class="card-kicker">${escapeHtml(input.kicker)}</p>
      <ul class="${isTakeaway ? "" : "checklist"}">${input.items
        .map((item) => `<li><span>${escapeHtml(item)}</span></li>`)
        .join("")}</ul>
    </aside>`;
  },

  tracker(input) {
    return `<section class="tracker-page bpl-tracker" id="tracker">
      ${footerTag(`14-day sprint · ${input.chapterCount} plays`)}
      <p class="kicker">The sprint</p>
      <h2>14-Day Action Tracker</h2>
      <p class="frontmatter-deck">Print this page. Run one play per day and tick the box before moving on.</p>
      <div class="tracker-grid trk-wrap">${trackerTable(input, "bpl-tracker-table")}</div>
    </section>`;
  },

  references(input) {
    return `<section class="sources-page bpl-references" id="sources">
      ${footerTag(input.colophon)}
      <p class="kicker">Sources</p>
      <h2>References &amp; Further Reading</h2>
      ${sourceDirectory(input, "bpl-src")}
    </section>`;
  },

  styles: `
    /* ---- Bold Playbook: 55/45 poster cover, ladder contents, slab quotes ---- */
    .cover.blueprint-bold_playbook { padding: 0; display: grid; grid-template-columns: 55% 45%; background: #111318; }
    .bpl-visual { position: relative; overflow: hidden; background: #191D26; }
    .bpl-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpl-visual-empty { position: absolute; inset: 0; background: radial-gradient(120% 90% at 30% 20%, rgba(184,55,30,0.46), transparent 62%), linear-gradient(160deg, #1B1F28 0%, #111318 74%); }
    .bpl-ink { display: flex; flex-direction: column; justify-content: flex-end; gap: 2.4cqw; padding: 9% 8.5%; background: #111318; color: #FFFFFF; }
    .bpl-stripe { width: 100%; height: 6px; background: #B8371E; }
    .bpl-ribbon { margin: 0; }
    .bpl-ribbon span { display: inline-block; background: #B8371E; color: #FFFFFF; padding: 0.9cqw 1.6cqw; font-size: 1.16cqw; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; }
    .bpl-title { margin: 0; font-family: var(--display); font-weight: 700; font-size: 6.2cqw; line-height: 0.94; letter-spacing: -0.038em; color: #FFFFFF; text-wrap: balance; overflow-wrap: break-word; }
    .bpl-deck { margin: 0; font-size: 1.95cqw; line-height: 1.42; color: rgba(255,255,255,0.9); font-weight: 500; }
    .bpl-proof { margin: 0; font-size: 1.16cqw; letter-spacing: 0.16em; text-transform: uppercase; color: rgba(255,255,255,0.66); }
    .bpl-foot { margin: 1.6cqw 0 0; padding-top: 1.6cqw; border-top: 2px solid rgba(255,255,255,0.28); font-size: 1.16cqw; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(255,255,255,0.86); }

    .bpl-thesis { border-left: 6px solid var(--accent); background: var(--soft); padding: 4.5mm 5mm; margin: 4mm 0 6mm; }
    .bpl-thesis-label { margin: 0 0 1.6mm; font-size: 7.6pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: var(--accent); }
    .bpl-thesis-copy { margin: 0; font-family: var(--display); font-size: 15pt; line-height: 1.36; font-weight: 600; color: var(--ink); }
    .bpl-fm-note { margin: 0 0 7mm; }
    .bpl-fm-note p { font-size: 10.4pt; line-height: 1.66; }
    .bpl-fm-label { margin: 0 0 3mm; font-size: 8pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink); border-bottom: 2px solid var(--ink); padding-bottom: 2mm; }
    .bpl-tiles { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; }
    .bpl-tile { border: 1px solid var(--rule); border-top: 4px solid var(--accent); background: var(--paper); padding: 3.6mm 3.4mm; border-radius: 3px; }
    .bpl-tile-num { display: block; font-family: var(--display); font-size: 19pt; font-weight: 700; line-height: 1; color: var(--accent); margin-bottom: 2mm; }
    .bpl-tile strong { display: block; font-family: var(--display); font-size: 11pt; font-weight: 700; line-height: 1.28; margin-bottom: 1.6mm; }
    .bpl-tile-detail { display: block; font-size: 8.8pt; line-height: 1.52; color: var(--muted); }
    .bpl-fm-meta { margin: 7mm 0 0; padding-top: 3mm; border-top: 1px solid var(--rule); font-size: 8pt; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }

    .bpl-toc-head { border-bottom: 3px solid var(--ink); padding-bottom: 3mm; margin-bottom: 1mm; }
    .bpl-toc-head h2 { font-family: var(--display); font-weight: 700; font-size: 27pt; letter-spacing: -0.03em; margin: 0; text-transform: uppercase; }
    .bpl-ladder { list-style: none; margin: 0; padding: 0; }
    .bpl-row { border-bottom: 1px solid var(--rule); break-inside: avoid; page-break-inside: avoid; }
    .bpl-row a { display: grid; grid-template-columns: 15mm 1fr 24mm; gap: 4mm; align-items: start; padding: 3.2mm 0; text-decoration: none; color: var(--ink); }
    .bpl-row-num { display: block; font-family: var(--display); font-weight: 700; font-size: 15pt; line-height: 1.1; text-align: center; color: #FFFFFF; background: var(--ink); padding: 1mm 0; border-radius: 3px; }
    .bpl-row-body strong { display: block; font-family: var(--display); font-weight: 700; font-size: 12.4pt; line-height: 1.26; }
    .bpl-row-sum { display: block; font-size: 8.8pt; line-height: 1.5; color: var(--muted); margin-top: 0.8mm; }
    .bpl-row-meta { text-align: right; font-size: 7.6pt; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }

    .bpl-opener-mark { display: flex; justify-content: space-between; gap: 4mm; margin: 0 0 2.6mm; font-size: 7.8pt; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: var(--accent); }
    .bpl-opener-figure { margin: 0 0 3mm; aspect-ratio: 16 / 7; max-height: 190px; overflow: hidden; }
    .bpl-opener-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpl-opener-slab { border-top: 5px solid var(--ink); padding-top: 3mm; }
    .bpl-opener-ink { background: var(--ink); color: var(--paper); padding: 5.5mm 6mm; border-radius: 4px; }
    .bpl-opener-ink .bpl-opener-mark { color: #E9A085; }
    .bpl-opener-ink .chapter-title { color: var(--paper); }
    .bpl-opener-ink .chapter-deck { color: rgba(255,255,255,0.86); }
    .bpl-opener-bar { display: block; width: 40%; height: 5px; background: var(--accent); margin-top: 3mm; }
    .bpl-split-figure { margin: 0; aspect-ratio: 4 / 5; max-height: 200px; overflow: hidden; background: var(--soft); border: 1px solid var(--rule); display: grid; place-items: center; }
    .bpl-split-art { width: 100%; height: 100%; object-fit: cover; display: block; }
    .bpl-split-fallback { font-family: var(--display); font-size: 44pt; font-weight: 700; color: var(--accent); line-height: 1; }
    .bpl-gallery-row { display: grid; grid-template-columns: 20mm 1fr; gap: 5mm; align-items: start; margin-top: 2mm; }
    .bpl-gallery-num { font-family: var(--display); font-weight: 700; font-size: 42pt; line-height: 0.82; color: var(--accent); }

    .bpl-pullquote { margin: 7mm 0; padding: 4.6mm 5mm; background: var(--ink); color: var(--paper); border-radius: 4px; break-inside: avoid; page-break-inside: avoid; }
    .bpl-pullquote-label { margin: 0 0 2mm; font-size: 7.4pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: #E9A085; }
    .bpl-pullquote blockquote { margin: 0; border: none !important; background: transparent !important; padding: 0 !important; font-family: var(--display); font-size: 16.5pt; font-weight: 700; line-height: 1.32; letter-spacing: -0.018em; color: var(--paper); }
    .bpl-pullquote blockquote::before { display: none; }
    .bpl-pullquote-meta { margin: 2.4mm 0 0; font-size: 7.4pt; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(255,255,255,0.68); }

    .bpl-callout { border: 1px solid var(--rule); border-top: 4px solid var(--accent); border-radius: 4px; padding: 4.4mm 5mm; background: var(--paper); }
    .bpl-callout-action { background: var(--soft); }
    .bpl-callout-flag { margin: 0 0 2mm; font-size: 7.2pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); }
    .bpl-callout ul { font-size: 9.6pt; line-height: 1.56; font-weight: 500; }
    .bpl-callout .checklist li::before { border-width: 2px; border-radius: 1px; }
    .bpl-callout .card-kicker { border-bottom: 2px solid var(--ink); padding-bottom: 1.8mm; }

    .bpl-tracker-table th { background: var(--ink); color: var(--paper); font-weight: 700; }
    .bpl-tracker-table .trk-day { background: var(--accent); color: #FFFFFF; font-family: var(--display); font-size: 10.6pt; font-weight: 700; white-space: nowrap; }
    .bpl-tracker-table .trk-box { border-width: 2px; }
    .bpl-references .src-num { background: var(--accent); color: #FFFFFF; padding: 0.8mm 1.6mm; border-radius: 2px; }
  `,
};
