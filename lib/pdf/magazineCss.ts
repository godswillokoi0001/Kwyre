import type { ArtDirection, ThemeId } from "@/lib/types";
import { printFonts, printPalette } from "./artDirection";

const THEME_EXTRA: Record<ThemeId, string> = {
  editorial_serif: `
    --cover-ink: #FFFDF8;
    --cover-muted: #EFE6D6;
    --cover-accent: #E9C46A;
    --cover-veil: linear-gradient(180deg, rgba(22,18,12,0.28) 0%, rgba(22,18,12,0.52) 46%, rgba(22,18,12,0.9) 100%);
    --cover-bg: #4B3826;
    --display-weight: 400;
  `,
  modern_minimal: `
    --cover-ink: #FFFFFF;
    --cover-muted: #DCEBE2;
    --cover-accent: #9FE3BF;
    --cover-veil: linear-gradient(165deg, rgba(8,32,22,0.28) 0%, rgba(8,42,29,0.58) 48%, rgba(6,28,20,0.94) 100%);
    --cover-bg: #0C3B2A;
    --display-weight: 700;
  `,
  bold_playbook: `
    --cover-ink: #F3FFF8;
    --cover-muted: #C9E4D6;
    --cover-accent: #7FD1A8;
    --cover-veil: linear-gradient(150deg, rgba(6,18,13,0.42) 0%, rgba(8,28,20,0.72) 50%, rgba(4,14,10,0.96) 100%);
    --cover-bg: #0B2118;
    --display-weight: 700;
  `,
};

const THEME_CSS: Record<ThemeId, string> = {
  editorial_serif: `
    .cover h1 { font-weight: 400; letter-spacing: -2.4px; }
    .cover-deck { font-family: var(--display); font-style: italic; }
    .chapter-numeral { font-family: var(--display); font-size: 132pt; color: var(--accent); opacity: 0.24; }
    .chapter-title { font-weight: 400; letter-spacing: -1.4px; }
    .chapter-deck { font-family: var(--display); font-style: italic; font-size: 13.5pt; color: var(--muted); }
    .chapter-body > p:first-of-type::first-letter {
      float: left; font-family: var(--display); font-size: 58pt; line-height: 0.82;
      padding: 5px 9px 0 0; color: var(--accent);
    }
    blockquote { font-family: var(--display); font-style: italic; font-size: 17pt; }
    .toc-text strong { font-family: var(--display); font-weight: 400; }
    .callout-card { background: #F7EFE1; border-top-color: var(--accent); }
    .feature-banner figcaption { font-family: var(--display); font-style: italic; }
  `,
  modern_minimal: `
    .kicker, .card-kicker, .opener-meta, .cover-masthead, .cover-badge { text-transform: uppercase; letter-spacing: 0.22em; }
    .cover h1 { font-weight: 700; letter-spacing: -3px; }
    .chapter-numeral {
      font-size: 104pt; font-weight: 700; color: transparent;
      -webkit-text-stroke: 1.2px var(--ink); opacity: 0.9;
    }
    .chapter-title { font-weight: 700; letter-spacing: -2px; border-bottom: 2px solid var(--ink); padding-bottom: 8px; }
    .chapter-deck { font-weight: 500; color: var(--ink); font-size: 12.5pt; }
    .callout-card { border: 1px solid var(--ink); border-top-width: 4px; background: var(--paper); border-radius: 0; }
    .feature-banner { border-radius: 0; }
    .toc-text strong { text-transform: uppercase; letter-spacing: 0.04em; font-size: 10.5pt; }
    table th { background: var(--accent); color: #FFFFFF; }
    .tracker-day { border-color: var(--ink); background: var(--paper); }
  `,
  bold_playbook: `
    .cover h1 { font-weight: 700; letter-spacing: -3px; }
    .cover-badge { background: var(--cover-accent); color: #0B2118; border-color: transparent; }
    .chapter-numeral {
      display: inline-block; background: var(--ink); color: var(--paper);
      font-size: 38pt; line-height: 1; padding: 6px 18px 10px; letter-spacing: -1px; opacity: 1;
    }
    .chapter-title { font-weight: 700; letter-spacing: -2px; }
    .chapter-deck { font-weight: 600; color: var(--ink); }
    .callout-card { background: var(--ink); color: var(--paper); border-top-color: var(--cover-accent); }
    .callout-card .card-kicker { color: var(--cover-accent); }
    .callout-card .checklist li { border-color: rgba(255,255,255,0.28); }
    .callout-card a { color: #BFE6D2; }
    .tracker-day { border: 2px solid var(--ink); background: var(--paper); }
    .tracker-day .day-num { background: var(--ink); color: var(--paper); padding: 1px 6px; }
    .framework { background: var(--soft); border: 2px solid var(--ink); }
  `,
};

const BASE = `
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; padding: 0; background: var(--paper); color: var(--ink);
    font-family: var(--body); font-size: 11pt; line-height: 1.66;
    -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  }
  .book { max-width: 190mm; margin: 0 auto; padding: 0 0 26mm; }
  p { margin: 0 0 11px; }
  h1, h2, h3, h4 { font-family: var(--display); line-height: 1.14; margin: 24px 0 10px; color: var(--ink); font-weight: var(--display-weight, 600); }
  h2 { font-size: 21pt; text-wrap: balance; }
  h3 { font-size: 14pt; text-wrap: balance; }
  h4 { font-size: 10.5pt; letter-spacing: 0.14em; text-transform: uppercase; }
  a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; word-break: break-word; }
  code { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; font-size: 0.88em; background: var(--soft); padding: 1px 4px; }
  pre { background: var(--soft); padding: 12px 14px; white-space: pre-wrap; border: 1px solid var(--rule); }
  pre code { background: transparent; padding: 0; }
  hr { border: none; border-top: 1px solid var(--rule); margin: 22px 0; }
  ul, ol { margin: 0 0 14px; padding-left: 20px; }
  li { margin-bottom: 6px; }
  .kicker { font-size: 8.4pt; letter-spacing: 0.24em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }
  .card-kicker { font-size: 8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }

  /* Full-bleed cover */
  .cover {
    position: relative; min-height: 252mm; overflow: hidden;
    background: var(--cover-bg); color: var(--cover-ink);
    display: flex; flex-direction: column; padding: 20mm 18mm 18mm;
    page-break-after: always; break-after: page;
  }
  .cover-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .cover-veil { position: absolute; inset: 0; background: var(--cover-veil); }
  .cover-masthead {
    position: relative; z-index: 2; display: flex; justify-content: space-between; gap: 12px;
    font-size: 7.6pt; letter-spacing: 0.24em; text-transform: uppercase; color: var(--cover-muted);
    border-bottom: 1px solid rgba(255,255,255,0.28); padding-bottom: 10px;
  }
  .cover-copy { position: relative; z-index: 2; margin-top: auto; max-width: 158mm; }
  .cover-badge {
    display: inline-block; margin: 0 0 6mm; padding: 5px 10px;
    border: 1px solid rgba(255,255,255,0.45); border-radius: 999px;
    font-size: 7.4pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--cover-ink);
  }
  .cover h1 {
    font-size: 50pt; line-height: 0.96; letter-spacing: -2px; color: var(--cover-ink);
    margin: 0 0 6mm; max-width: 13ch; text-wrap: balance;
  }
  .cover-deck { font-size: 14.5pt; line-height: 1.35; color: var(--cover-muted); margin: 0 0 5mm; max-width: 30ch; }
  .cover-rule { width: 46mm; height: 4px; background: var(--cover-accent); margin: 0 0 5mm; }
  .cover-promise { font-size: 10.5pt; line-height: 1.55; color: var(--cover-ink); max-width: 36ch; margin: 0 0 6mm; }
  .cover-foot { font-size: 8pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--cover-muted); margin: 0; }
  .cover-layout-mark { position: absolute; z-index: 2; pointer-events: none; }
  .cover-layout-stripe_press { background: #F7F3EA; color: #24211B; }
  .cover-layout-stripe_press .cover-art { height: 61%; }
  .cover-layout-stripe_press .cover-veil { height: 61%; background: linear-gradient(180deg, rgba(20,18,14,.02), rgba(20,18,14,.12)); }
  .cover-layout-stripe_press .cover-masthead { color: #FFF; border: 0; }
  .cover-layout-stripe_press .cover-copy { max-width: 154mm; }
  .cover-layout-stripe_press h1 { color: #24211B; font-size: 46pt; }
  .cover-layout-stripe_press .cover-deck { color: #544D42; }
  .cover-layout-stripe_press .cover-promise { color: #363128; }
  .cover-layout-stripe_press .cover-foot { color: #746C60; }
  .cover-layout-stripe_press .cover-badge { border-color: var(--cover-accent); color: var(--cover-accent); }
  .cover-layout-stripe_press .cover-rule { width: 18mm; height: 2px; }
  .cover-layout-stripe_press .cover-layout-mark { top: 61%; left: 18mm; width: 22mm; height: 3px; background: var(--cover-accent); }

  .cover-layout-magazine_hero .cover-masthead { border-color: rgba(255,255,255,.55); }
  .cover-layout-magazine_hero .cover-copy { max-width: 144mm; }
  .cover-layout-magazine_hero .cover-badge { border-radius: 0; }
  .cover-edition-badge {
    position: absolute; z-index: 3; top: 20mm; right: 18mm; max-width: 68mm;
    padding: 2.2mm 3mm; background: var(--cover-accent); color: #141512;
    font-size: 7.3pt; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
  }
  .cover-layout-magazine_hero .cover-layout-mark { top: 0; right: 0; width: 16mm; height: 100%; background: var(--cover-accent); opacity: .9; }

  .cover-layout-bestseller_split { background: #F3F0E9; color: #181A18; }
  .cover-layout-bestseller_split .cover-art { left: 53%; width: 47%; }
  .cover-layout-bestseller_split .cover-veil { left: 53%; width: 47%; background: linear-gradient(90deg, rgba(0,0,0,.05), rgba(0,0,0,.28)); }
  .cover-layout-bestseller_split .cover-masthead { color: #51554F; border-color: #C8CBC4; }
  .cover-layout-bestseller_split .cover-copy { margin-top: 12mm; max-width: 48%; }
  .cover-layout-bestseller_split h1 { color: #171A18; font-size: 44pt; }
  .cover-layout-bestseller_split .cover-deck, .cover-layout-bestseller_split .cover-promise { color: #424943; }
  .cover-layout-bestseller_split .cover-foot { color: #5D655F; }
  .cover-layout-bestseller_split .cover-badge { border-color: var(--cover-accent); color: var(--cover-accent); border-radius: 2px; }
  .cover-layout-bestseller_split .cover-layout-mark { left: 18mm; bottom: 17mm; width: 28mm; height: 5px; background: var(--cover-accent); }

  .cover-layout-dark_obsidian_playbook { background: #101411; color: #F6F4ED; padding: 17mm; }
  .cover-layout-dark_obsidian_playbook .cover-art { inset: 12mm 12mm auto; width: calc(100% - 24mm); height: 59%; }
  .cover-layout-dark_obsidian_playbook .cover-veil { inset: 12mm 12mm auto; width: calc(100% - 24mm); height: 59%; background: linear-gradient(180deg, rgba(0,0,0,.04) 42%, rgba(12,15,13,.52)); }
  .cover-layout-dark_obsidian_playbook .cover-masthead { color: #D7DED8; border-color: rgba(255,255,255,.22); }
  .cover-layout-dark_obsidian_playbook .cover-copy { margin: auto 5mm 1mm; max-width: 155mm; }
  .cover-layout-dark_obsidian_playbook h1 { color: #F6F4ED; font-size: 47pt; letter-spacing: -2.5px; }
  .cover-layout-dark_obsidian_playbook .cover-deck { color: #C8D1CA; }
  .cover-layout-dark_obsidian_playbook .cover-promise { color: #E7ECE7; }
  .cover-layout-dark_obsidian_playbook .cover-foot { color: #AEB9B0; }
  .cover-layout-dark_obsidian_playbook .cover-badge { border-color: #8AD5AF; color: #9AE0BC; }
  .cover-layout-dark_obsidian_playbook .cover-rule { width: 100%; background: #34443A; height: 1px; }
  .cover-layout-dark_obsidian_playbook .cover-layout-mark { inset: 12mm; border: 1px solid rgba(173,205,184,.35); }

  /* Front matter */
  .frontmatter { padding: 2mm 0 0; }
  .frontmatter h2 { font-size: 25pt; margin-top: 0; }
  .frontmatter-deck { font-size: 12.5pt; line-height: 1.55; color: var(--muted); max-width: 120mm; }
  .howto-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin: 9mm 0 8mm; }
  .howto-step { border-top: 2px solid var(--accent); padding-top: 4mm; }
  .howto-step b { display: block; font-family: var(--display); font-size: 11pt; line-height: 1.25; margin-bottom: 2mm; }
  .howto-step p { font-size: 9pt; line-height: 1.5; color: var(--muted); margin: 0; }
  .frontmatter-meta { display: flex; flex-wrap: wrap; gap: 3mm 8mm; border-top: 1px solid var(--rule); padding-top: 4mm; font-size: 8.4pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }

  /* Visual table of contents */
  .toc { padding-top: 2mm; }
  .toc-header { border-bottom: 2px solid var(--ink); padding-bottom: 4mm; margin-bottom: 2mm; }
  .toc-header h2 { margin: 0; font-size: 27pt; }
  .toc-list { list-style: none; margin: 0; padding: 0; }
  .toc-list li { border-bottom: 1px solid var(--rule); }
  .toc-list a {
    display: grid; grid-template-columns: 13mm 1fr 16mm; gap: 4mm; align-items: start;
    padding: 4mm 0; text-decoration: none; color: var(--ink);
  }
  .toc-num { font-family: var(--display); font-size: 17pt; line-height: 1; color: var(--accent); }
  .toc-text strong { display: block; font-size: 11.5pt; line-height: 1.3; }
  .toc-summary { display: block; font-family: var(--body); font-size: 8.8pt; line-height: 1.45; color: var(--muted); margin-top: 1mm; font-style: normal; }
  .toc-meta { font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); text-align: right; white-space: nowrap; }

  /* Chapter opener */
  .chapter { padding-top: 0; }
  .opener-meta { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--rule); padding-bottom: 3mm; font-size: 8pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
  .chapter-numeral { margin: 5mm 0 0; line-height: 0.8; }
  .chapter-title { font-size: 31pt; margin: 2mm 0 3mm; max-width: 150mm; text-wrap: balance; }
  .chapter-deck { font-size: 12.5pt; line-height: 1.5; color: var(--muted); max-width: 128mm; margin: 0 0 6mm; }

  /* Feature banner */
  .feature-banner { position: relative; margin: 0 0 7mm; aspect-ratio: 2 / 1; overflow: hidden; border-radius: 3px; background: var(--soft); break-inside: avoid; page-break-inside: avoid; }
  .feature-image { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .feature-veil { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6,14,10,0.02) 38%, rgba(6,14,10,0.78) 100%); }
  .feature-banner figcaption {
    position: absolute; z-index: 2; left: 0; right: 0; bottom: 0;
    display: grid; grid-template-columns: 12mm 1fr; gap: 4mm; align-items: start;
    padding: 5mm; color: #FFFFFF; font-size: 8.8pt; line-height: 1.45;
  }
  .caption-num { font-size: 8pt; letter-spacing: 0.16em; border-top: 1px solid rgba(255,255,255,0.7); padding-top: 1.5mm; }

  /* Chapter body: a comfortable book measure, with air between ideas. */
  .chapter-body { font-size: 11pt; line-height: 1.68; }
  .chapter-body > * { max-width: 160mm; }
  .chapter-lede { font-size: 12.3pt; line-height: 1.55; color: var(--ink); margin-bottom: 4.5mm; }
  .chapter-body h3 {
    margin-top: 8mm; border-top: 1px solid var(--rule); padding-top: 3mm;
    font-size: 13.4pt; break-after: avoid; page-break-after: avoid;
  }
  .chapter-body h4 { margin-top: 5mm; }
  .chapter-body p { margin: 0 0 3.2mm; orphans: 3; widows: 3; }
  .chapter-body ul, .chapter-body ol { margin-bottom: 4mm; }
  .chapter-body li { margin-bottom: 1.6mm; }
  .chapter-body blockquote {
    position: relative; margin: 9mm 0; padding: 6mm 7mm 6mm 9mm;
    border: 0; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule);
    background: var(--soft); color: var(--ink); font-size: 16pt; line-height: 1.36;
    break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-body blockquote p { margin: 0; max-width: none; }
  .chapter-body blockquote::before {
    content: "“"; position: absolute; left: 2.5mm; top: 1mm;
    font-family: Georgia, serif; font-size: 44pt; line-height: 1; color: var(--accent); opacity: 0.18;
  }
  .table-wrap { margin: 6mm 0; break-inside: avoid; page-break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 9.2pt; }
  thead { display: table-header-group; }
  th, td { border-bottom: 1px solid var(--rule); padding: 2.4mm 2.6mm; text-align: left; vertical-align: top; }
  th { background: var(--soft); font-size: 7.8pt; letter-spacing: 0.1em; text-transform: uppercase; }
  tbody tr:nth-child(even) td { background: rgba(0,0,0,0.018); }
  tr { break-inside: avoid; page-break-inside: avoid; }

  /* A quiet end mark instead of a summary paragraph. */
  .chapter-end {
    display: flex; justify-content: center; gap: 6px; margin: 10mm 0 0;
    padding-top: 4mm; border-top: 1px solid var(--rule);
    break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-end span {
    display: block; width: 5px; height: 5px; background: var(--accent);
    transform: rotate(45deg); opacity: 0.6;
  }

  /* Two-column editorial callouts */
  .callout-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(64mm, 1fr)); gap: 4mm;
    margin: 8mm 0; break-inside: avoid; page-break-inside: avoid;
  }
  .callout-card {
    background: var(--soft); border-top: 4px solid var(--accent); padding: 5.5mm;
    border-radius: 3px; break-inside: avoid; page-break-inside: avoid;
  }
  .callout-card .card-kicker { border-bottom: 1px solid var(--rule); padding-bottom: 2mm; }
  .callout-card ul { margin: 0; padding-left: 17px; font-size: 9.4pt; line-height: 1.55; }
  .callout-card ul.checklist, .callout-card .checklist { list-style: none; padding-left: 0; }
  .callout-card .checklist li { border-bottom: 1px solid rgba(0,0,0,0.08); padding: 5px 0; margin: 0; }
  .callout-card .checklist li::before { content: "☐"; margin-right: 7px; font-size: 11pt; }

  /* Framework SVG */
  .framework { margin: 8mm 0; padding: 5mm; background: var(--paper); border: 1px solid var(--rule); border-radius: 3px; break-inside: avoid; page-break-inside: avoid; }
  .framework-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin-bottom: 3mm; }
  .framework-head .card-kicker { margin: 0; }
  .framework-note { font-size: 7.6pt; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); }
  .framework-svg { width: 100%; overflow: hidden; }
  .framework-svg svg { display: block; width: 100%; height: auto; max-height: 78mm; margin: 0 auto; }
  .framework figcaption { font-size: 8pt; color: var(--muted); margin-top: 3mm; border-top: 1px solid var(--rule); padding-top: 2mm; }

  .citations { margin-top: 7mm; border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 8.8pt; break-inside: avoid; }
  .citations h4 { margin: 0 0 2mm; }
  .citations ul { margin: 0; padding-left: 16px; }

  /* Tracker grid */
  .tracker-page { padding-top: 2mm; }
  .tracker-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; margin-top: 6mm; }
  .tracker-day {
    display: grid; grid-template-columns: 12mm 1fr 8mm; gap: 3mm; align-items: center;
    min-height: 16mm; padding: 3mm; border: 1px solid var(--rule); background: var(--paper);
    break-inside: avoid; page-break-inside: avoid;
  }
  .day-num { font-family: var(--display); font-size: 13pt; line-height: 1; color: var(--accent); }
  .day-line { display: block; border-bottom: 1px dashed var(--muted); height: 1px; opacity: 0.65; }
  .day-box { display: inline-flex; align-items: center; justify-content: center; width: 6mm; height: 6mm; border: 1px solid var(--ink); font-size: 8pt; }

  /* Sources directory */
  .sources-page { padding-top: 2mm; }
  .source-list { list-style: none; margin: 6mm 0 0; padding: 0; }
  .source-list li { display: grid; grid-template-columns: 10mm 1fr; gap: 4mm; border-top: 1px solid var(--rule); padding: 3.4mm 0; break-inside: avoid; }
  .source-num { font-family: var(--display); font-size: 12pt; color: var(--accent); }
  .source-list a { font-size: 9.8pt; font-weight: 600; }
  .source-url { display: block; font-size: 7.9pt; color: var(--muted); word-break: break-all; margin-top: 1mm; }
  .print-colophon { margin-top: 8mm; border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 7.6pt; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }

  /* Preview toolbar */
  .dps-toolbar {
    position: fixed; top: 0; left: 0; right: 0; z-index: 50;
    display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    padding: 10px 14px; background: #111214; color: #FAF9F7;
    font-family: 'Helvetica Neue', Arial, sans-serif;
  }
  .dps-badge { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #BFE6D2; }
  .dps-note { font-size: 11px; color: #C9C6BF; }
  .dps-toolbar button {
    min-height: 44px; padding: 0 16px; border: none; border-radius: 8px;
    background: #0F6E4F; color: #FFFFFF; font-size: 14px; font-weight: 600; cursor: pointer;
  }
  body.has-toolbar { padding-top: 66px; }
  .book-title { string-set: book-title content(text); }
  .chapter-title { string-set: chapter-title content(text); }

  @page {
    size: A4;
    margin: 20mm 19mm 20mm;
    @top-left {
      content: string(book-title);
      font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.6pt;
      letter-spacing: 0.12em; text-transform: uppercase; color: #8A8A84;
    }
    @top-right {
      content: string(chapter-title);
      font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.6pt;
      color: #8A8A84;
    }
    @bottom-left {
      content: "Digital Product Suite";
      font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.4pt;
      letter-spacing: 0.12em; text-transform: uppercase; color: #8A8A84;
    }
    @bottom-right {
      content: "Page " counter(page) " / " counter(pages);
      font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 7.6pt; color: #8A8A84;
    }
  }
  @page :first {
    margin: 0;
    @top-left { content: none; }
    @top-right { content: none; }
    @bottom-left { content: none; }
    @bottom-right { content: none; }
  }

  @media print {
    html, body { background: #FFFFFF; }
    .no-print, .dps-toolbar { display: none !important; }
    body.has-toolbar { padding-top: 0; }
    .book { max-width: none; padding: 0; }
    .cover { min-height: 297mm; width: 210mm; padding: 22mm 20mm 20mm; page-break-after: always; break-after: page; }
    .feature-banner {
      margin-left: -18mm; margin-right: -18mm; width: calc(100% + 36mm); border-radius: 0;
    }
    .frontmatter, .toc, .chapter, .tracker-page, .sources-page {
      page-break-before: always; break-before: page;
    }
    .feature-banner, .feature-image, .framework, .framework-svg, .framework-svg svg,
    .callout-card, .callout-grid > *, .table-wrap, table, tr, blockquote, pre,
    .tracker-day, .source-list li, img {
      break-inside: avoid; page-break-inside: avoid;
    }
    h1, h2, h3, h4 { break-after: avoid; page-break-after: avoid; }
    a { color: inherit; }
  }

  @media screen and (max-width: 760px) {
    body { font-size: 15px; }
    .book { max-width: 100%; padding: 0 18px 30px; }
    .cover { min-height: 76vh; padding: 26px 20px 28px; margin: 0 -18px 26px; }
    .cover h1 { font-size: 38px; max-width: 100%; }
    .cover-deck { font-size: 17px; }
    .cover-copy { max-width: 100%; }
    .cover-layout-bestseller_split .cover-copy { max-width: 50%; }
    .cover-layout-bestseller_split h1 { font-size: 34px; }
    .cover-layout-dark_obsidian_playbook { padding: 26px 20px 28px; }
    .cover-layout-dark_obsidian_playbook .cover-art, .cover-layout-dark_obsidian_playbook .cover-veil { inset: 12px 12px auto; width: calc(100% - 24px); }
    .cover-layout-dark_obsidian_playbook .cover-layout-mark { inset: 12px; }
    .chapter-numeral { font-size: 76pt; }
    .chapter-title { font-size: 30px; }
    .chapter-deck { font-size: 16px; }
    .toc-list a { grid-template-columns: 34px 1fr; }
    .toc-meta { grid-column: 2; text-align: left; margin-top: 2px; }
    .howto-grid { grid-template-columns: 1fr; }
    .callout-grid { grid-template-columns: 1fr; }
    .tracker-grid { grid-template-columns: 1fr; }
    .toc-header h2, .frontmatter h2 { font-size: 26px; }
    .feature-banner { aspect-ratio: 4 / 3; }
    .generated-date { display: none; }
    body.has-toolbar { padding-top: 86px; }
  }
`;

export function magazineCss(theme: ThemeId, artDirection: ArtDirection | null = null): string {
  const palette = printPalette(artDirection, theme);
  const fonts = printFonts(artDirection, theme);
  // A Google Fonts @import is only valid as the first rule in the stylesheet.
  const fontImport = fonts.googleFontsUrl ? `@import url("${fonts.googleFontsUrl}");` : "";
  return `
    ${fontImport}
    :root {
      --paper: ${palette.paper};
      --ink: ${palette.ink};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --rule: ${palette.rule};
      --soft: ${palette.soft};
      --display: ${fonts.display};
      --body: ${fonts.body};
      ${THEME_EXTRA[theme]}
    }
    ${BASE}
    ${THEME_CSS[theme]}
    ${VISUALS}
  `;
}

/** Structured HTML/CSS visual blocks: no raw SVG reaches print. */
const VISUALS = `
  .vb {
    margin: 8mm 0; padding: 5mm; background: var(--paper);
    border-top: 3px solid var(--ink); border-bottom: 1px solid var(--rule);
    break-inside: avoid; page-break-inside: avoid;
  }
  .vb-title { font-family: var(--display); font-size: 13pt; line-height: 1.25; color: var(--ink); margin: 0 0 3.4mm; }
  .vb-body { margin: 0; }
  .vb-row { display: grid; grid-template-columns: 36mm 1fr 20mm; gap: 3mm; align-items: center; margin-bottom: 2.4mm; font-size: 9.4pt; }
  .vb-label { color: var(--ink); line-height: 1.3; }
  .vb-track { display: block; height: 6mm; background: var(--soft); border: 1px solid var(--rule); }
  .vb-fill { display: block; height: 100%; background: var(--accent); }
  .vb-value { text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
  .vb-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(38mm, 1fr)); gap: 4mm; }
  .vb-stat { border-left: 2px solid var(--accent); padding-left: 3mm; }
  .vb-stat-value { display: block; font-family: var(--display); font-size: 22pt; line-height: 1; color: var(--ink); }
  .vb-stat-label { display: block; font-size: 8.4pt; line-height: 1.4; color: var(--muted); margin-top: 1.6mm; }
  .vb-compare { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
  .vb-col { padding: 4mm; border: 1px solid var(--rule); background: var(--paper); }
  .vb-col-before { background: var(--soft); }
  .vb-col-after { border-color: var(--accent); }
  .vb-col-label { font-size: 8pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--accent); margin: 0 0 2.4mm; font-weight: 700; }
  .vb-col ul { margin: 0; padding-left: 15px; font-size: 9.2pt; line-height: 1.5; }
  .vb-flow { list-style: none; margin: 0; padding: 0; }
  .vb-flow li { display: grid; grid-template-columns: 12mm 1fr; gap: 3mm; padding: 2.6mm 0; border-top: 1px solid var(--rule); }
  .vb-flow li:first-child { border-top: none; }
  .vb-step-num { font-family: var(--display); font-size: 14pt; line-height: 1; color: var(--accent); }
  .vb-step-copy strong { display: block; font-size: 10.4pt; line-height: 1.3; }
  .vb-step-copy span { display: block; font-size: 9pt; line-height: 1.45; color: var(--muted); margin-top: 0.8mm; }

  /* Clean typographic chapter divider: used when no photo was generated. */
  .feature-banner.feature-typographic {
    background: var(--soft); border-top: 6px solid var(--accent); border-bottom: 1px solid var(--rule);
    display: flex; align-items: flex-end; gap: 6mm; padding: 6mm;
  }
  .feature-typographic .feature-crop { margin: 0; font-family: var(--display); font-size: 64pt; line-height: 0.78; color: var(--accent); opacity: 0.92; }
  .feature-typographic .feature-copy { display: flex; flex-direction: column; gap: 1.6mm; padding-bottom: 2mm; }
  .feature-typographic .feature-kicker { font-size: 7.8pt; letter-spacing: 0.22em; text-transform: uppercase; color: var(--muted); }
  .feature-typographic .feature-title { font-family: var(--display); font-size: 21pt; line-height: 1.1; color: var(--ink); }
  .feature-typographic .feature-caption { font-size: 9pt; line-height: 1.45; color: var(--muted); }
  .cover-no-art { background: linear-gradient(160deg, var(--cover-bg) 0%, var(--cover-bg) 46%, var(--paper) 130%); }
`;
