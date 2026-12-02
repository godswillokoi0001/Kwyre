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
    .cover h1 { font-weight: 400; letter-spacing: -2px; }
    .cover-deck { font-family: var(--display); font-style: italic; }
    .chapter-numeral { font-family: var(--display); font-size: 42pt; color: var(--accent); opacity: 0.78; }
    .chapter-title { font-weight: 400; letter-spacing: -1.2px; }
    .chapter-deck { font-family: var(--display); font-style: italic; font-size: 13pt; color: var(--muted); }
    blockquote { font-family: var(--display); font-style: italic; font-size: 16pt; }
    .toc-text strong { font-family: var(--display); font-weight: 400; }
    .callout-card { background: #F7EFE1; border-top-color: var(--accent); }
    .feature-banner figcaption { font-family: var(--display); font-style: italic; }
  `,
  modern_minimal: `
    .kicker, .card-kicker, .opener-meta, .cover-masthead, .cover-badge { text-transform: uppercase; letter-spacing: 0.22em; }
    .cover h1 { font-weight: 700; letter-spacing: -2.4px; }
    .chapter-numeral {
      font-size: 40pt; font-weight: 700; color: var(--accent); opacity: 0.92;
    }
    .chapter-title { font-weight: 700; letter-spacing: -1.6px; border-bottom: 2px solid var(--ink); padding-bottom: 8px; }
    .chapter-deck { font-weight: 500; color: var(--ink); font-size: 12pt; }
    .callout-card { border: 1px solid var(--ink); border-top-width: 4px; background: var(--paper); border-radius: 0; }
    .feature-banner { border-radius: 10px; }
    .toc-text strong { text-transform: uppercase; letter-spacing: 0.04em; font-size: 10.5pt; }
    table th { background: var(--accent); color: #FFFFFF; }
  `,
  bold_playbook: `
    .cover h1 { font-weight: 700; letter-spacing: -2.4px; }
    .cover-badge { background: var(--cover-accent); color: #0B2118; border-color: transparent; }
    .chapter-numeral {
      display: inline-block; background: var(--ink); color: var(--paper);
      font-size: 28pt; line-height: 1; padding: 5px 14px 7px; letter-spacing: -0.5px; opacity: 1;
      border-radius: 4px;
    }
    .chapter-title { font-weight: 700; letter-spacing: -1.6px; }
    .chapter-deck { font-weight: 600; color: var(--ink); }
    .callout-card { background: var(--ink); color: var(--paper); border-top-color: var(--cover-accent); }
    .callout-card .card-kicker { color: var(--cover-accent); }
    .callout-card .checklist li { border-color: rgba(255,255,255,0.28); }
    .callout-card a { color: #BFE6D2; }
    .framework { background: var(--soft); border: 2px solid var(--ink); }
  `,
};

const BASE = `
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; padding: 0; background: var(--paper); color: var(--ink);
    font-family: var(--body); font-size: 11pt; line-height: 1.64;
    -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  }
  .book { max-width: 190mm; margin: 0 auto; padding: 0 0 18mm; }
  p { margin: 0 0 10px; }
  h1, h2, h3, h4 { font-family: var(--display); line-height: 1.14; margin: 22px 0 9px; color: var(--ink); font-weight: var(--display-weight, 600); }
  h2 { font-size: 21pt; text-wrap: balance; }
  h3 { font-size: 14pt; text-wrap: balance; }
  h4 { font-size: 10.5pt; letter-spacing: 0.14em; text-transform: uppercase; }
  a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; word-break: break-word; }
  code { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; font-size: 0.88em; background: var(--soft); padding: 1px 4px; }
  pre { background: var(--soft); padding: 12px 14px; white-space: pre-wrap; border: 1px solid var(--rule); }
  pre code { background: transparent; padding: 0; }
  hr { border: none; border-top: 1px solid var(--rule); margin: 20px 0; }
  ul, ol { margin: 0 0 13px; padding-left: 20px; }
  li { margin-bottom: 5px; }
  .kicker { font-size: 8.4pt; letter-spacing: 0.24em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }
  .card-kicker { font-size: 8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }

  /* Full-bleed cover — container-query typography so A4, 3D mockups, and thumbnails scale without clipping */
  .cover {
    position: relative; width: 100%; min-height: 252mm; overflow: hidden; box-sizing: border-box;
    container-type: inline-size; container-name: cover;
    background: var(--cover-bg); color: var(--cover-ink);
    display: flex; flex-direction: column; justify-content: space-between; padding: 10%;
    page-break-after: always; break-after: page;
  }
  .cover * { box-sizing: border-box; }
  .cover-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover-veil {
    position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(12,13,11,0.34) 0%, rgba(12,13,11,0.18) 38%, rgba(12,13,11,0.72) 72%, rgba(10,11,10,0.90) 100%);
  }
  .cover-masthead {
    position: relative; z-index: 2; display: flex; justify-content: space-between; align-items: baseline; gap: 2.5cqw;
    width: 100%; max-width: 100%; overflow: hidden;
    font-size: 1.35cqw; letter-spacing: 0.16em; text-transform: uppercase; color: var(--cover-muted);
    border-bottom: 1px solid rgba(255,255,255,0.28); padding-bottom: 1.5cqw;
  }
  .cover-brand { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cover-year { flex-shrink: 0; white-space: nowrap; }
  .cover-copy {
    position: relative; z-index: 2; margin-top: auto; width: 100%; max-width: 100%;
    overflow: hidden;
  }
  .cover-badge {
    display: inline-block; max-width: 100%; margin: 0 0 2.2cqw; padding: 0.7cqw 1.6cqw;
    border: 1px solid rgba(255,255,255,0.45); border-radius: 999px;
    font-size: 1.25cqw; letter-spacing: 0.16em; text-transform: uppercase; color: var(--cover-ink);
  }
  .cover-edition-badge {
    display: inline-block; max-width: 100%; margin: 0 0 1.6cqw; margin-right: 1.2cqw;
    padding: 0.65cqw 1.3cqw; background: var(--cover-accent); color: #141512;
    font-size: 1.2cqw; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
  }
  .cover h1 {
    font-size: 6.8cqw; line-height: 1.02; letter-spacing: -0.025em; color: var(--cover-ink);
    margin: 0 0 2.2cqw; max-width: 100%; text-wrap: balance;
    overflow-wrap: break-word; word-break: normal;
  }
  .cover h1.cover-title-compact { font-size: 5.5cqw; line-height: 1.05; }
  .cover h1.cover-title-dense { font-size: 4.5cqw; line-height: 1.08; }
  .cover-deck {
    font-size: 2.25cqw; line-height: 1.38; color: var(--cover-muted);
    margin: 0 0 2.4cqw; max-width: 34ch; overflow-wrap: break-word; word-break: normal;
  }
  .cover-rule { width: 18%; min-width: 16px; height: max(1px, 0.5cqw); background: var(--cover-accent); margin: 0 0 2cqw; }
  .cover-foot {
    font-size: 1.35cqw; letter-spacing: 0.14em; text-transform: uppercase; color: var(--cover-muted);
    margin: 0; max-width: 100%; overflow-wrap: break-word;
  }

  /* Pure typographic hardcover fallback when no cover image is generated */
  .cover-typographic-hardcover {
    background: var(--cover-bg);
    border-top: max(2px, 0.8cqw) solid var(--cover-accent);
  }
  .cover-typographic-hardcover .cover-veil {
    background: radial-gradient(circle at 20% 20%, rgba(255,255,255,0.06), transparent 60%);
  }

  .cover-layout-stripe_press { background: #F7F3EA; color: #24211B; }
  .cover-layout-stripe_press .cover-art { height: 58%; }
  .cover-layout-stripe_press .cover-veil { height: 58%; background: linear-gradient(180deg, rgba(20,18,14,.02), rgba(20,18,14,.12)); }
  .cover-layout-stripe_press.cover-has-art .cover-masthead { color: #FFF; border-color: rgba(255,255,255,0.45); }
  .cover-layout-stripe_press.cover-typographic-hardcover .cover-masthead { color: #544D42; border-color: rgba(36,33,27,0.2); }
  .cover-layout-stripe_press h1 { color: #24211B; font-size: 6.5cqw; }
  .cover-layout-stripe_press h1.cover-title-compact { font-size: 5.3cqw; }
  .cover-layout-stripe_press h1.cover-title-dense { font-size: 4.3cqw; }
  .cover-layout-stripe_press .cover-deck { color: #544D42; }
  .cover-layout-stripe_press .cover-foot { color: #746C60; }
  .cover-layout-stripe_press .cover-badge { border-color: var(--cover-accent); color: var(--cover-accent); }
  .cover-layout-stripe_press .cover-rule { width: 14%; height: max(1px, 0.35cqw); }

  .cover-layout-magazine_hero .cover-masthead { border-color: rgba(255,255,255,.55); }
  .cover-layout-magazine_hero .cover-badge { border-radius: 0; }

  .cover-layout-bestseller_split { background: #F3F0E9; color: #181A18; }
  .cover-layout-bestseller_split .cover-art { left: 53%; width: 47%; }
  .cover-layout-bestseller_split .cover-veil { left: 53%; width: 47%; background: linear-gradient(90deg, rgba(0,0,0,.05), rgba(0,0,0,.28)); }
  .cover-layout-bestseller_split .cover-masthead { color: #51554F; border-color: #C8CBC4; }
  .cover-layout-bestseller_split .cover-copy { margin-top: auto; max-width: 48%; }
  .cover-layout-bestseller_split.cover-typographic-hardcover .cover-copy { max-width: 100%; }
  .cover-layout-bestseller_split h1 { color: #171A18; font-size: 5.8cqw; }
  .cover-layout-bestseller_split h1.cover-title-compact { font-size: 4.7cqw; }
  .cover-layout-bestseller_split h1.cover-title-dense { font-size: 3.9cqw; }
  .cover-layout-bestseller_split .cover-deck { color: #424943; font-size: 2cqw; }
  .cover-layout-bestseller_split .cover-foot { color: #5D655F; }
  .cover-layout-bestseller_split .cover-badge { border-color: var(--cover-accent); color: var(--cover-accent); border-radius: 2px; }

  .cover-layout-dark_obsidian_playbook { background: #101411; color: #F6F4ED; padding: 10%; }
  .cover-layout-dark_obsidian_playbook .cover-art { inset: 8% 8% auto; width: 84%; height: 54%; }
  .cover-layout-dark_obsidian_playbook .cover-veil { inset: 8% 8% auto; width: 84%; height: 54%; background: linear-gradient(180deg, rgba(0,0,0,.08) 38%, rgba(12,15,13,.64)); }
  .cover-layout-dark_obsidian_playbook .cover-masthead { color: #D7DED8; border-color: rgba(255,255,255,.22); }
  .cover-layout-dark_obsidian_playbook .cover-copy { margin: auto 0 0; max-width: 100%; }
  .cover-layout-dark_obsidian_playbook h1 { color: #F6F4ED; font-size: 6.4cqw; letter-spacing: -0.025em; }
  .cover-layout-dark_obsidian_playbook h1.cover-title-compact { font-size: 5.2cqw; }
  .cover-layout-dark_obsidian_playbook h1.cover-title-dense { font-size: 4.2cqw; }
  .cover-layout-dark_obsidian_playbook .cover-deck { color: #C8D1CA; }
  .cover-layout-dark_obsidian_playbook .cover-foot { color: #AEB9B0; }
  .cover-layout-dark_obsidian_playbook .cover-badge { border-color: #8AD5AF; color: #9AE0BC; }
  .cover-layout-dark_obsidian_playbook .cover-rule { width: 100%; background: #34443A; height: 1px; }

  /* Front matter */
  .frontmatter { padding: 2mm 0 0; position: relative; }
  .book-footer {
    string-set: book-footer content(text);
    position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none;
  }
  .frontmatter h2 { font-size: 24pt; margin-top: 0; }
  .frontmatter-deck { font-size: 12pt; line-height: 1.55; color: var(--muted); max-width: 132mm; }
  .howto-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin: 8mm 0 7mm; }
  .howto-step { border-top: 2px solid var(--accent); padding-top: 3.5mm; }
  .howto-step b { display: block; font-family: var(--display); font-size: 11pt; line-height: 1.25; margin-bottom: 2mm; }
  .howto-step p { font-size: 9pt; line-height: 1.5; color: var(--muted); margin: 0; }
  .frontmatter-meta { display: flex; flex-wrap: wrap; gap: 3mm 8mm; border-top: 1px solid var(--rule); padding-top: 4mm; font-size: 8.4pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }

  /* Visual table of contents — flex rows with strict break-inside: avoid so items never collide */
  .toc { padding-top: 2mm; }
  .toc-header { border-bottom: 2px solid var(--ink); padding-bottom: 4mm; margin-bottom: 2mm; }
  .toc-header h2 { margin: 0; font-size: 26pt; }
  .toc-list { list-style: none; margin: 0; padding: 0; }
  .toc-list li {
    border-bottom: 1px solid var(--rule);
    break-inside: avoid; page-break-inside: avoid;
  }
  .toc-list a {
    display: flex; align-items: baseline; gap: 12px;
    padding: 3.2mm 0; text-decoration: none; color: var(--ink);
    break-inside: avoid; page-break-inside: avoid;
  }
  .toc-num {
    flex: 0 0 36px; width: 36px;
    font-family: var(--display); font-size: 15pt; line-height: 1; color: var(--accent);
  }
  .toc-text { flex: 1; min-width: 0; }
  .toc-text strong { display: block; font-size: 11.2pt; line-height: 1.3; }
  .toc-summary { display: block; font-family: var(--body); font-size: 8.6pt; line-height: 1.42; color: var(--muted); margin-top: 0.8mm; font-style: normal; }
  .toc-meta {
    flex-shrink: 0; white-space: nowrap;
    font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); text-align: right;
  }

  /* Chapter opener — single, aligned, never clipped */
  .chapter { padding-top: 0; }
  .chapter-opener { margin: 0 0 6mm; padding-bottom: 3mm; border-bottom: 1px solid var(--rule); break-inside: avoid; page-break-inside: avoid; }
  .opener-meta { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--rule); padding-bottom: 2.6mm; font-size: 8pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
  .chapter-numeral { margin: 4mm 0 2mm; padding: 0; line-height: 1; }
  .chapter-title { font-size: 28pt; margin: 1.5mm 0 2.5mm; max-width: 156mm; text-wrap: balance; }
  .chapter-deck { font-size: 12pt; line-height: 1.5; color: var(--muted); max-width: 140mm; margin: 0; }

  /* Feature banner — clean 16:9 image inside page measure, max 210px height */
  .feature-banner {
    position: relative; margin: 0 0 6mm; width: 100%;
    aspect-ratio: 16 / 9; max-height: 210px;
    overflow: hidden; border-radius: 10px; background: var(--soft);
    break-inside: avoid; page-break-inside: avoid;
  }
  .feature-image { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .feature-veil { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6,14,10,0.02) 48%, rgba(6,14,10,0.72) 100%); }
  .feature-banner figcaption {
    position: absolute; z-index: 2; left: 0; right: 0; bottom: 0;
    display: flex; align-items: baseline; gap: 10px;
    padding: 3.5mm 4.5mm; color: #FFFFFF; font-size: 8.4pt; line-height: 1.4;
  }
  .caption-num { flex-shrink: 0; font-size: 7.8pt; letter-spacing: 0.16em; border-top: 1px solid rgba(255,255,255,0.7); padding-top: 1mm; }

  /* Autonomous inline magazine visuals (woven across sections, break-inside safe) */
  .chapter-inline-visual {
    margin: 6mm 0; padding: 0; overflow: hidden; border-radius: 10px;
    border: 1px solid var(--rule); background: var(--soft);
    break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-inline-wide .inline-wide-media {
    width: 100%; aspect-ratio: 16 / 10; max-height: 220px; overflow: hidden;
  }
  .chapter-inline-wide .inline-wide-media img {
    width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .inline-wide-caption {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 2mm 3.5mm;
    padding: 2.8mm 4mm; border-top: 1px solid var(--rule);
    font-size: 8.4pt; line-height: 1.45; color: var(--muted);
  }
  .chapter-inline-split {
    display: grid; grid-template-columns: 1.35fr 1fr; align-items: stretch;
  }
  .inline-split-media {
    width: 100%; aspect-ratio: 4 / 3; max-height: 205px; overflow: hidden;
  }
  .inline-split-media img {
    width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .inline-split-copy {
    display: flex; flex-direction: column; justify-content: center; gap: 1.8mm;
    padding: 4.5mm 5mm; border-left: 3px solid var(--accent);
    font-size: 8.8pt; line-height: 1.5; color: var(--ink);
  }
  .inline-fig-label {
    font-size: 7.2pt; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase;
    color: var(--accent);
  }
  .inline-fig-caption { color: var(--ink); font-weight: 500; }
  .inline-fig-credit { font-size: 7.4pt; color: var(--muted); }

  /* Chapter body */
  .chapter-body { font-size: 11pt; line-height: 1.66; }
  .chapter-body > * { max-width: 100%; }
  .chapter-lede { font-size: 11.5pt; line-height: 1.62; color: var(--ink); margin-bottom: 4.5mm; }
  .chapter-body h3 {
    margin-top: 7.5mm; border-top: 1px solid var(--rule); padding-top: 2.8mm;
    font-size: 13.4pt; break-after: avoid; page-break-after: avoid;
  }
  .chapter-body h4 { margin-top: 5mm; break-after: avoid; page-break-after: avoid; }
  .chapter-body p { margin: 0 0 3.2mm; orphans: 3; widows: 3; }
  .chapter-body ul, .chapter-body ol { margin-bottom: 4mm; }
  .chapter-body li { margin-bottom: 1.6mm; }
  .chapter-body blockquote {
    position: relative; margin: 7mm 0; padding: 5mm 6mm 5mm 8mm;
    border: 0; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule);
    background: var(--soft); color: var(--ink); font-size: 15pt; line-height: 1.38;
    break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-body blockquote p { margin: 0; max-width: none; }
  .chapter-body blockquote::before {
    content: "“"; position: absolute; left: 2.5mm; top: 1mm;
    font-family: Georgia, serif; font-size: 40pt; line-height: 1; color: var(--accent); opacity: 0.18;
  }

  /* Template callout cards & merge tags */
  .template-card {
    margin: 5.5mm 0; padding: 4.5mm 5mm;
    background: var(--soft); border: 1px solid var(--rule); border-left: 3px solid var(--accent);
    border-radius: 6px; break-inside: avoid; page-break-inside: avoid;
    font-size: 9.8pt; line-height: 1.55;
  }
  .template-kicker {
    font-size: 7.4pt; letter-spacing: 0.18em; text-transform: uppercase;
    color: var(--accent); font-weight: 700; margin: 0 0 2.2mm;
  }
  .template-card p:last-child { margin-bottom: 0; }
  .merge-tag {
    display: inline-block; padding: 0 4px; border-radius: 3px;
    background: rgba(0,0,0,0.06); font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size: 0.86em; color: var(--ink);
  }

  /* Superscript footnotes */
  .cite-sup { font-size: 0.74em; line-height: 0; vertical-align: super; margin-left: 1px; }
  .cite-sup a { text-decoration: none; font-weight: 600; color: var(--accent); }
  .cite-idx { font-weight: 700; color: var(--accent); font-size: 0.9em; }

  .table-wrap { margin: 5.5mm 0; break-inside: avoid; page-break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 9.2pt; }
  thead { display: table-header-group; }
  th, td { border-bottom: 1px solid var(--rule); padding: 2.4mm 2.8mm; text-align: left; vertical-align: top; }
  th { background: var(--soft); font-size: 7.8pt; letter-spacing: 0.1em; text-transform: uppercase; }
  tbody tr:nth-child(even) td { background: rgba(0,0,0,0.018); }
  tr { break-inside: avoid; page-break-inside: avoid; }

  /* End mark */
  .chapter-end {
    display: flex; justify-content: center; gap: 6px; margin: 7mm 0 0;
    padding-top: 3mm; border-top: 1px solid var(--rule);
    break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-end span {
    display: block; width: 5px; height: 5px; background: var(--accent);
    transform: rotate(45deg); opacity: 0.6;
  }

  /* Stacked callouts with crisp grid-aligned checkboxes */
  .callout-grid {
    display: grid; grid-template-columns: 1fr; gap: 4mm;
    margin: 7mm 0; break-inside: avoid; page-break-inside: avoid;
  }
  .callout-card {
    background: var(--soft); border-top: 4px solid var(--accent); padding: 5mm;
    border-radius: 4px; break-inside: avoid; page-break-inside: avoid;
  }
  .callout-card .card-kicker { border-bottom: 1px solid var(--rule); padding-bottom: 2mm; }
  .callout-card ul { margin: 0; padding-left: 17px; font-size: 9.4pt; line-height: 1.55; }
  .callout-card li { break-inside: avoid; page-break-inside: avoid; }
  .callout-card ul.checklist, .callout-card .checklist { list-style: none; padding-left: 0; }
  .callout-card .checklist li {
    display: grid; grid-template-columns: 18px 1fr; gap: 6px; align-items: start;
    border-bottom: 1px solid rgba(0,0,0,0.08); padding: 5px 0; margin: 0;
  }
  .callout-card .checklist li:last-child { border-bottom: none; }
  .callout-card .checklist li::before { content: "☐"; font-size: 10.5pt; line-height: 1.35; }

  .citations { margin-top: 6mm; border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 8.6pt; break-inside: avoid; page-break-inside: avoid; }
  .citations h4 { margin: 0 0 2mm; }
  .citations ul { margin: 0; padding-left: 16px; }

  /* 14-Day Action Tracker structured table */
  .tracker-page { padding-top: 2mm; }
  .tracker-grid { margin-top: 5mm; }
  .tracker-table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
  .tracker-table th { background: var(--soft); font-size: 7.4pt; letter-spacing: 0.1em; text-transform: uppercase; padding: 2.2mm 2.5mm; border-bottom: 2px solid var(--ink); }
  .tracker-table td { padding: 2.2mm 2.5mm; border-bottom: 1px solid var(--rule); vertical-align: middle; }
  .tracker-day-cell { font-family: var(--display); font-weight: 700; color: var(--accent); white-space: nowrap; width: 18mm; }
  .tracker-milestone-cell { color: var(--ink); line-height: 1.38; }
  .tracker-target-cell { color: var(--muted); font-size: 8.2pt; width: 34mm; }
  .tracker-done-cell { text-align: center; width: 14mm; }
  .day-box { display: inline-flex; align-items: center; justify-content: center; width: 5.5mm; height: 5.5mm; font-size: 10pt; line-height: 1; }

  /* References directory */
  .sources-page { padding-top: 2mm; }
  .source-list { list-style: none; margin: 5mm 0 0; padding: 0; }
  .source-list li { display: grid; grid-template-columns: 10mm 1fr; gap: 3mm; border-top: 1px solid var(--rule); padding: 3mm 0; break-inside: avoid; page-break-inside: avoid; }
  .source-num { font-family: var(--display); font-size: 11pt; color: var(--accent); font-weight: 700; }
  .source-list a { font-size: 9.6pt; font-weight: 600; }
  .source-url { display: block; font-size: 7.8pt; color: var(--muted); word-break: break-all; margin-top: 0.8mm; }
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
      content: string(book-footer);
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
    .cover {
      height: 297mm; min-height: 297mm; max-height: 297mm; width: 210mm;
      padding: 22mm 20mm 20mm; overflow: hidden;
      page-break-after: always; break-after: page;
    }
    /* Avoid double break-after (.cover) + break-before (.frontmatter) blank page */
    .toc, .chapter, .tracker-page, .sources-page {
      page-break-before: always; break-before: page;
    }
    .feature-banner, .feature-image, .template-card,
    .callout-card, .callout-grid > *, .table-wrap, table, tr, blockquote, pre,
    .toc-list li, .toc-list a, .source-list li, img {
      break-inside: avoid; page-break-inside: avoid;
    }
    h1, h2, h3, h4, .chapter-opener { break-after: avoid; page-break-after: avoid; }
    a { color: inherit; }
  }

  @media screen and (max-width: 760px) {
    body { font-size: 15px; }
    .book { max-width: 100%; padding: 0 18px 30px; }
    .cover { min-height: 76vh; padding: 26px 20px 28px; margin: 0 -18px 26px; }
    .cover h1 { font-size: 36px; max-width: 100%; }
    .cover-deck { font-size: 17px; }
    .cover-copy { max-width: 100%; }
    .cover-layout-bestseller_split .cover-copy { max-width: 50%; }
    .cover-layout-bestseller_split h1 { font-size: 32px; }
    .cover-layout-dark_obsidian_playbook { padding: 26px 20px 28px; }
    .cover-layout-dark_obsidian_playbook .cover-art, .cover-layout-dark_obsidian_playbook .cover-veil { inset: 12px 12px auto; width: calc(100% - 24px); }
    .cover-layout-dark_obsidian_playbook .cover-layout-mark { inset: 12px; }
    .chapter-numeral { font-size: 34pt; }
    .chapter-title { font-size: 28px; }
    .chapter-deck { font-size: 16px; }
    .toc-list a { flex-wrap: wrap; }
    .howto-grid { grid-template-columns: 1fr; }
    .toc-header h2, .frontmatter h2 { font-size: 26px; }
    body.has-toolbar { padding-top: 86px; }
  }
`;

export function magazineCss(theme: ThemeId, artDirection: ArtDirection | null = null): string {
  const palette = printPalette(artDirection, theme);
  const fonts = printFonts(artDirection, theme);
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
    margin: 7mm 0; padding: 5mm; background: var(--paper);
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
  .cover-no-art { background: linear-gradient(160deg, var(--cover-bg) 0%, var(--cover-bg) 46%, var(--paper) 130%); }
`;
