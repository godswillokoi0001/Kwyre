import type {
  ArtDirection,
  DesignSpec,
  EditorialArchetypeId,
  ThemeId,
} from "@/lib/types";
import { archetypeMeta } from "./archetypes";
import { resolveBlueprint } from "./blueprints";
import type { PublicationBlueprint } from "./blueprints/types";
import { fontStack, googleFontsUrl, printFonts, printPalette } from "./artDirection";

const THEME_EXTRA: Record<ThemeId, string> = {
  editorial_serif: `
    --cover-ink: #FFFDF8;
    --cover-muted: #EFE6D6;
    --cover-accent: #C76D4B;
    --cover-veil: linear-gradient(180deg, rgba(16,14,12,0.22) 0%, rgba(16,14,12,0.52) 48%, rgba(14,12,10,0.92) 100%);
    --cover-bg: #1F1B18;
    --display-weight: 500;
  `,
  modern_minimal: `
    --cover-ink: #FFFFFF;
    --cover-muted: #DCEBE2;
    --cover-accent: #4FA882;
    --cover-veil: linear-gradient(165deg, rgba(8,24,18,0.28) 0%, rgba(8,32,24,0.58) 48%, rgba(6,20,16,0.94) 100%);
    --cover-bg: #0D291E;
    --display-weight: 700;
  `,
  bold_playbook: `
    --cover-ink: #F5FAF7;
    --cover-muted: #C9DFD2;
    --cover-accent: #52B788;
    --cover-veil: linear-gradient(150deg, rgba(6,16,12,0.42) 0%, rgba(8,24,18,0.72) 50%, rgba(4,12,9,0.96) 100%);
    --cover-bg: #0B1B14;
    --display-weight: 700;
  `,
};

const THEME_CSS: Record<ThemeId, string> = {
  editorial_serif: `
    .cover h1 { font-weight: 500; letter-spacing: -0.025em; }
    .cover-deck { font-family: var(--display); font-style: italic; }
    .chapter-numeral { font-family: var(--display); font-size: 40pt; color: var(--accent); opacity: 0.82; }
    .chapter-title { font-weight: 500; letter-spacing: -0.02em; }
    .chapter-deck { font-family: var(--display); font-style: italic; font-size: 13pt; color: var(--muted); }
    blockquote { font-family: var(--display); font-style: italic; font-size: 15.5pt; }
    .toc-text strong { font-family: var(--display); font-weight: 500; }
    .callout-card { background: var(--soft); border-top-color: var(--accent); }
    .feature-banner figcaption { font-family: var(--display); font-style: italic; }
  `,
  modern_minimal: `
    .kicker, .card-kicker, .opener-meta, .cover-masthead, .cover-eyebrow { text-transform: uppercase; letter-spacing: 0.2em; }
    .cover h1 { font-weight: 700; letter-spacing: -0.03em; }
    .chapter-numeral { font-size: 38pt; font-weight: 700; color: var(--accent); opacity: 0.92; }
    .chapter-title { font-weight: 700; letter-spacing: -0.025em; border-bottom: 2px solid var(--ink); padding-bottom: 8px; }
    .chapter-deck { font-weight: 500; color: var(--ink); font-size: 12pt; }
    .callout-card { border: 1px solid var(--ink); border-top-width: 4px; background: var(--paper); border-radius: 0; }
    .feature-banner { border-radius: 8px; }
    .toc-text strong { text-transform: uppercase; letter-spacing: 0.04em; font-size: 10.5pt; }
    table th { background: var(--ink); color: var(--paper); }
  `,
  bold_playbook: `
    .cover h1 { font-weight: 700; letter-spacing: -0.03em; }
    .chapter-numeral {
      display: inline-block; background: var(--ink); color: var(--paper);
      font-size: 26pt; line-height: 1; padding: 5px 14px 7px; letter-spacing: -0.02em; opacity: 1;
      border-radius: 4px;
    }
    .chapter-title { font-weight: 700; letter-spacing: -0.025em; }
    .chapter-deck { font-weight: 600; color: var(--ink); }
    .callout-card { background: var(--ink); color: var(--paper); border-top-color: var(--accent); }
    .callout-card .card-kicker { color: var(--soft); border-bottom-color: rgba(255,255,255,0.22); }
    .callout-card .checklist li { border-color: rgba(255,255,255,0.24); }
    .callout-card a { color: #D2EFE0; }
  `,
};

const BASE = `
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; padding: 0; background: var(--paper); color: var(--ink);
    font-family: var(--body); font-size: 10.8pt; line-height: 1.64;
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
  .kicker { font-size: 8.2pt; letter-spacing: 0.22em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }
  .card-kicker { font-size: 8pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; font-weight: 700; }

  /* Full-bleed cover — container-query typography so A4, 3D mockups, and thumbnails scale cleanly */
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
    background: linear-gradient(180deg, rgba(10,11,14,0.34) 0%, rgba(10,11,14,0.16) 38%, rgba(10,11,14,0.72) 72%, rgba(8,9,12,0.92) 100%);
  }
  .cover-masthead {
    position: relative; z-index: 2; display: flex; justify-content: space-between; align-items: baseline; gap: 2.5cqw;
    width: 100%; max-width: 100%; overflow: hidden;
    font-size: 1.35cqw; letter-spacing: 0.18em; text-transform: uppercase; color: var(--cover-muted);
    border-bottom: 1px solid rgba(255,255,255,0.26); padding-bottom: 1.4cqw;
  }
  .cover-brand { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cover-year { flex-shrink: 0; white-space: nowrap; }
  .cover-copy {
    position: relative; z-index: 2; margin-top: auto; width: 100%; max-width: 100%;
    overflow: hidden;
  }
  .cover-eyebrow {
    display: inline-block; max-width: 100%; margin: 0 0 2cqw; padding: 0;
    border: none; border-bottom: 1.5px solid var(--cover-accent); padding-bottom: 0.6cqw;
    font-size: 1.3cqw; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: var(--cover-ink);
  }
  .cover-edition-badge {
    display: inline-block; max-width: 100%; margin: 0 0 1.6cqw; margin-right: 1.2cqw;
    padding: 0.6cqw 1.3cqw; background: var(--cover-accent); color: #FFFFFF;
    font-size: 1.2cqw; font-weight: 700; letter-spacing: .1em; text-transform: uppercase;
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
  .cover-rule { width: 18%; min-width: 16px; height: max(1px, 0.45cqw); background: var(--cover-accent); margin: 0 0 2cqw; }
  .cover-foot {
    font-size: 1.35cqw; letter-spacing: 0.14em; text-transform: uppercase; color: var(--cover-muted);
    margin: 0; max-width: 100%; overflow-wrap: break-word;
  }

  .cover-typographic-hardcover {
    background: var(--cover-bg);
    border-top: max(2px, 0.8cqw) solid var(--cover-accent);
  }
  .cover-typographic-hardcover .cover-veil {
    background: radial-gradient(circle at 20% 20%, rgba(255,255,255,0.06), transparent 60%);
  }

  /* Legacy cover layout classes (kept for backward compatibility) */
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
  .cover-layout-stripe_press .cover-eyebrow { color: var(--accent); border-color: var(--accent); }
  .cover-layout-stripe_press .cover-rule { width: 14%; height: max(1px, 0.35cqw); }

  .cover-layout-magazine_hero .cover-masthead { border-color: rgba(255,255,255,.55); }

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
  .cover-layout-bestseller_split .cover-eyebrow { color: var(--accent); border-color: var(--accent); }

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
  .cover-layout-dark_obsidian_playbook .cover-eyebrow { color: #9AE0BC; border-color: #8AD5AF; }
  .cover-layout-dark_obsidian_playbook .cover-rule { width: 100%; background: #34443A; height: 1px; }

  /* ========================================================================
     5 BESPOKE EDITORIAL ARCHETYPES (Cover + Interior Architecture)
     ======================================================================== */

  /* 1. Blueprint 1 — luxury editorial magazine */
  .cover.archetype-glossy_magazine {
    background: #0D0D10; color: #FAF7F2; padding: 9% 10% 10%;
  }
  .cover.archetype-glossy_magazine .cover-scrim-luxe {
    background: linear-gradient(180deg, rgba(8,8,10,0.42) 0%, rgba(8,8,10,0.14) 36%, rgba(10,9,11,0.78) 68%, rgba(8,8,10,0.96) 100%);
  }
  .cover.archetype-glossy_magazine .cover-masthead-luxe {
    color: rgba(250,247,242,0.82); border-bottom-color: rgba(250,247,242,0.32);
  }
  .cover.archetype-glossy_magazine .cover-eyebrow {
    color: #E7D5C4; border-bottom-color: rgba(231,213,196,0.65); letter-spacing: 0.26em;
  }
  .cover.archetype-glossy_magazine h1 {
    font-family: var(--display); font-weight: 700; font-size: 7.4cqw; line-height: 0.98;
    letter-spacing: -0.025em; color: #FFFFFF;
  }
  .cover.archetype-glossy_magazine h1.cover-title-compact { font-size: 5.9cqw; }
  .cover.archetype-glossy_magazine h1.cover-title-dense { font-size: 4.8cqw; }
  .cover.archetype-glossy_magazine .cover-deck {
    font-family: var(--display); font-style: italic; color: rgba(250,247,242,0.88);
    font-size: 2.35cqw;
  }
  .cover.archetype-glossy_magazine .cover-rule { width: 22%; background: #D79C79; }
  .archetype-glossy_magazine .chapter-title { font-weight: 700; font-size: 29pt; letter-spacing: -0.02em; }
  .archetype-glossy_magazine .chapter-deck { font-family: var(--display); font-style: italic; font-size: 13pt; }
  .archetype-glossy_magazine .chapter-body blockquote,
  .archetype-glossy_magazine .chapter-pullquote blockquote {
    border-top: none; border-bottom: none; border-left: 4px solid var(--accent);
    background: transparent; padding: 3mm 0 3mm 7mm; font-family: var(--display); font-style: italic; font-size: 16.5pt;
  }
  .archetype-glossy_magazine .vb-stat_grid {
    background: var(--ink); color: var(--paper); border-top: none; padding: 6mm; border-radius: 4px;
  }
  .archetype-glossy_magazine .vb-stat_grid .vb-title,
  .archetype-glossy_magazine .vb-stat_grid .vb-stat-value { color: var(--paper); }
  .archetype-glossy_magazine .vb-stat_grid .vb-stat-label { color: rgba(255,255,255,0.72); }

  /* 2. Blueprint 2 — modern business monograph */
  .cover.archetype-modern_playbook {
    background: #0D1120; color: #F4F6FC; padding: 8.5% 9%;
    display: flex; flex-direction: column; gap: 3cqw;
  }
  .cover.archetype-modern_playbook .cover-masthead-playbook {
    color: #9DA8C9; border-bottom-color: rgba(157,168,201,0.22);
  }
  .cover.archetype-modern_playbook .cover-playbook-header {
    position: relative; z-index: 2; margin-top: 1cqw;
  }
  .cover.archetype-modern_playbook .cover-eyebrow {
    color: #8DA2FF; border-bottom-color: #4D66FF; letter-spacing: 0.22em;
  }
  .cover.archetype-modern_playbook h1 {
    font-family: var(--display); font-weight: 700; font-size: 6.4cqw; line-height: 1.03;
    letter-spacing: -0.03em; color: #FFFFFF; margin-bottom: 1.8cqw;
  }
  .cover.archetype-modern_playbook h1.cover-title-compact { font-size: 5.2cqw; }
  .cover.archetype-modern_playbook h1.cover-title-dense { font-size: 4.3cqw; }
  .cover.archetype-modern_playbook .cover-deck { color: #C7D0EA; font-size: 2.15cqw; margin-bottom: 0; }
  .cover.archetype-modern_playbook .cover-playbook-frame {
    position: relative; z-index: 2; flex: 1; min-height: 36cqw; width: 100%;
    border: 1px solid rgba(141,162,255,0.28); border-radius: 6px; overflow: hidden;
    background: #151B31;
  }
  .cover.archetype-modern_playbook .cover-art-framed {
    width: 100%; height: 100%; object-fit: cover; display: block;
  }
  .cover.archetype-modern_playbook .cover-playbook-placeholder {
    width: 100%; height: 100%;
    background: radial-gradient(circle at 75% 30%, rgba(77,102,255,0.28), transparent 60%);
  }
  .cover.archetype-modern_playbook .cover-playbook-footer {
    position: relative; z-index: 2; margin-top: auto;
  }
  .cover.archetype-modern_playbook .cover-rule { width: 100%; height: 1px; background: rgba(141,162,255,0.24); }
  .cover.archetype-modern_playbook .cover-foot { color: #9DA8C9; }
  .archetype-modern_playbook .vb-stat_grid .vb-stats { gap: 3mm; }
  .archetype-modern_playbook .vb-stat_grid .vb-stat {
    background: var(--soft); border: 1px solid var(--rule); border-left: 3px solid var(--accent);
    padding: 3.5mm; border-radius: 6px;
  }
  .archetype-modern_playbook .callout-card.takeaways {
    background: var(--soft); border: 1px solid var(--rule); border-left: 4px solid var(--accent);
    border-top: 1px solid var(--rule); border-radius: 6px;
  }
  .tactical-badge {
    display: inline-block; margin-bottom: 2mm; padding: 1mm 2.4mm;
    background: var(--ink); color: var(--paper); font-size: 7pt; font-weight: 700;
    letter-spacing: 0.16em; text-transform: uppercase; border-radius: 3px;
  }

  /* 3. Blueprint 3 — boutique print book */
  .cover.archetype-editorial_monograph {
    background: #F4EFE6; color: #1D1B17; padding: 7.5%;
  }
  .cover-monograph-frame {
    position: relative; z-index: 2; width: 100%; height: 100%; flex: 1;
    border: 1px solid #C9BFA9; padding: 6.5% 7.5%;
    display: flex; flex-direction: column; justify-content: space-between;
    background: #F7F4ED;
  }
  .cover.archetype-editorial_monograph .cover-masthead-monograph {
    color: #5E574D; border-bottom-color: #D9D0C1;
  }
  .cover-monograph-titleblock { text-align: center; margin: 3cqw auto 2cqw; max-width: 90%; }
  .cover.archetype-editorial_monograph .cover-eyebrow {
    color: #6B4E37; border-bottom-color: #C9BFA9; letter-spacing: 0.24em;
  }
  .cover.archetype-editorial_monograph h1 {
    font-family: var(--display); font-weight: 600; font-size: 6.6cqw; line-height: 1.04;
    color: #1D1B17; letter-spacing: -0.015em; margin-bottom: 1.6cqw;
  }
  .cover.archetype-editorial_monograph h1.cover-title-compact { font-size: 5.4cqw; }
  .cover.archetype-editorial_monograph h1.cover-title-dense { font-size: 4.4cqw; }
  .cover.archetype-editorial_monograph .cover-deck {
    margin: 0 auto; color: #5E574D; font-family: var(--display); font-style: italic; font-size: 2.3cqw;
  }
  .cover-monograph-plate {
    margin: 2cqw auto; width: 78%; flex: 1; min-height: 30cqw; max-height: 46cqw;
    padding: 1.4cqw; border: 1px solid #D1C7B7; background: #FFFDF9; overflow: hidden;
  }
  .cover-art-plate { width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover-monograph-blank { width: 100%; height: 100%; background: #EDE6DA; }
  .cover-monograph-colophon { text-align: center; }
  .cover.archetype-editorial_monograph .cover-rule { margin: 0 auto 1.6cqw; background: #6B4E37; width: 14%; height: 1px; }
  .cover.archetype-editorial_monograph .cover-foot { color: #5E574D; }
  .archetype-editorial_monograph .chapter-inline-visual {
    border-radius: 2px; border: 1px solid var(--rule); padding: 2.5mm; background: #FFFDF9;
  }
  .archetype-editorial_monograph .callout-card {
    background: var(--paper); border: 1px solid var(--rule); border-top: 2px solid var(--ink); border-radius: 0;
  }

  /* 4. Blueprint 4 — direct-response playbook */
  .cover.archetype-bold_bestseller {
    background: #141118; color: #FFFFFF; padding: 9%;
  }
  .cover.archetype-bold_bestseller .cover-scrim-poster {
    background: linear-gradient(180deg, rgba(16,12,22,0.45) 0%, rgba(16,12,22,0.28) 38%, rgba(12,10,18,0.84) 70%, rgba(10,8,14,0.96) 100%);
  }
  .cover.archetype-bold_bestseller .cover-masthead-poster {
    color: rgba(255,255,255,0.85); border-bottom-color: rgba(255,255,255,0.34);
  }
  .cover-poster-ribbon {
    display: inline-block; background: var(--accent); color: #FFFFFF;
    padding: 0.7cqw 1.6cqw; margin-bottom: 2.2cqw;
  }
  .cover-poster-ribbon span {
    font-size: 1.3cqw; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase;
  }
  .cover.archetype-bold_bestseller h1 {
    font-family: var(--display); font-weight: 700; font-size: 7.5cqw; line-height: 0.96;
    letter-spacing: -0.035em; color: #FFFFFF; text-transform: none;
  }
  .cover.archetype-bold_bestseller h1.cover-title-compact { font-size: 6cqw; }
  .cover.archetype-bold_bestseller h1.cover-title-dense { font-size: 4.8cqw; }
  .cover.archetype-bold_bestseller .cover-deck { color: rgba(255,255,255,0.9); font-weight: 500; font-size: 2.3cqw; }
  .cover-poster-bar { border-top: 2px solid rgba(255,255,255,0.28); padding-top: 1.8cqw; }
  .cover.archetype-bold_bestseller .cover-rule { display: none; }
  .insight-ribbon {
    display: inline-block; margin-bottom: 2mm; padding: 1mm 2.8mm;
    background: var(--accent); color: #FFFFFF; font-size: 7.2pt; font-weight: 700;
    letter-spacing: 0.16em; text-transform: uppercase;
  }
  .archetype-bold_bestseller .vb-comparison_card {
    border: 2px solid var(--ink); border-top-width: 5px; background: var(--paper);
  }

  /* 5. VISUAL STUDIO ZINE (60/40 Asymmetric Split Cover + High-Rhythm Dividers) */
  .cover.archetype-visual_zine {
    padding: 0; background: #141418; color: #FFFFFF;
  }
  .cover-zine-grid {
    display: grid; grid-template-columns: 1.5fr 1fr; width: 100%; flex: 1; min-height: 100%;
  }
  .cover-zine-media { position: relative; overflow: hidden; background: #22232A; }
  .cover-art-zine { width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover-zine-fallback {
    width: 100%; height: 100%;
    background: linear-gradient(135deg, #1E3932 0%, #0E6859 60%, #141418 100%);
  }
  .cover-zine-scrim {
    position: absolute; inset: 0;
    background: linear-gradient(90deg, rgba(16,16,20,0.04) 60%, rgba(16,16,20,0.34) 100%);
  }
  .cover-zine-panel {
    background: #141418; color: #FAF9F5; padding: 9% 8%;
    display: flex; flex-direction: column; justify-content: space-between;
    border-left: 4px solid var(--accent);
  }
  .cover.archetype-visual_zine .cover-masthead-zine {
    color: #C7C4CE; border-bottom-color: rgba(255,255,255,0.2); font-size: 1.25cqw;
  }
  .cover.archetype-visual_zine .cover-copy-zine { margin: auto 0; }
  .cover-rule-zine { width: 32%; height: max(2px, 0.55cqw); background: var(--accent); margin: 0 0 2.2cqw; }
  .cover.archetype-visual_zine h1 {
    font-family: var(--display); font-size: 5.2cqw; line-height: 1.04; color: #FFFFFF;
  }
  .cover.archetype-visual_zine h1.cover-title-compact { font-size: 4.3cqw; }
  .cover.archetype-visual_zine h1.cover-title-dense { font-size: 3.6cqw; }
  .cover.archetype-visual_zine .cover-deck { color: #CFCCD6; font-size: 1.95cqw; }
  .cover.archetype-visual_zine .cover-foot { color: #B4B1BC; font-size: 1.25cqw; }
  .zine-accent-divider {
    height: 4px; width: 100%; margin: 0 0 5mm;
    background: linear-gradient(90deg, var(--accent) 0%, var(--ink) 65%, transparent 100%);
  }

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

  /* Visual table of contents — strict per-row grid isolation prevents row collision across pages */
  .toc { padding-top: 2mm; }
  .toc-header { border-bottom: 2px solid var(--ink); padding-bottom: 4mm; margin-bottom: 2mm; }
  .toc-header h2 { margin: 0; font-size: 26pt; }
  .toc-list { list-style: none; margin: 0; padding: 0; }
  .toc-list li {
    display: block;
    border-bottom: 1px solid var(--rule);
    break-inside: avoid; page-break-inside: avoid;
    overflow: hidden;
  }
  .toc-list a {
    display: grid; grid-template-columns: 36px 1fr 64px; align-items: start; column-gap: 12px;
    padding: 3.4mm 0; text-decoration: none; color: var(--ink);
    break-inside: avoid; page-break-inside: avoid;
  }
  .toc-num {
    width: 36px; padding-top: 1px;
    font-family: var(--display); font-size: 15pt; line-height: 1.1; color: var(--accent);
  }
  .toc-text { min-width: 0; }
  .toc-text strong { display: block; font-size: 11.2pt; line-height: 1.3; }
  .toc-summary { display: block; font-family: var(--body); font-size: 8.6pt; line-height: 1.44; color: var(--muted); margin-top: 0.8mm; font-style: normal; }
  .toc-meta {
    width: 64px; white-space: nowrap; padding-top: 2px;
    font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); text-align: right;
  }

  /* Chapter openers — 3 deterministic layout variants across chapters */
  .chapter { padding-top: 0; }
  .chapter-opener { margin: 0 0 6mm; padding-bottom: 3mm; border-bottom: 1px solid var(--rule); break-inside: avoid; page-break-inside: avoid; }
  .opener-meta { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--rule); padding-bottom: 2.6mm; font-size: 8pt; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
  .chapter-numeral { margin: 4mm 0 2mm; padding: 0; line-height: 1; }
  .chapter-title { font-size: 28pt; margin: 1.5mm 0 2.5mm; max-width: 156mm; text-wrap: balance; }
  .chapter-deck { font-size: 12pt; line-height: 1.5; color: var(--muted); max-width: 140mm; margin: 0; }

  /* Variant B: Split-screen opener + oversized magazine pull-quote */
  .chapter-opener-split {
    display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 5mm; align-items: stretch;
    border-bottom: 2px solid var(--ink); padding-bottom: 5mm;
  }
  .opener-split-copy { display: flex; flex-direction: column; justify-content: space-between; }
  .opener-split-media {
    border-radius: 6px; overflow: hidden; aspect-ratio: 4 / 3; background: var(--soft);
    border: 1px solid var(--rule);
  }
  .opener-split-media img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .opener-split-stat {
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    background: var(--soft); border: 1px solid var(--rule); border-left: 4px solid var(--accent);
    padding: 5mm; text-align: center;
  }
  .split-stat-num { font-family: var(--display); font-size: 44pt; line-height: 1; color: var(--accent); }
  .split-stat-label { font-size: 8pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); margin-top: 2mm; }
  .chapter-pullquote {
    margin: 4mm 0 6mm; break-inside: avoid; page-break-inside: avoid;
  }
  .chapter-pullquote blockquote {
    margin: 0; padding: 4.5mm 6mm; border-left: 4px solid var(--accent);
    background: var(--soft); font-family: var(--display); font-style: italic; font-size: 15pt; line-height: 1.38;
  }

  /* Variant C: Bold dark/accent typographic section opener + 2-column intro lead */
  .chapter-opener-typographic {
    background: var(--ink); color: var(--paper); padding: 6mm 6.5mm; border-bottom: 4px solid var(--accent);
    border-radius: 4px;
  }
  .chapter-opener-typographic .opener-meta { color: rgba(255,255,255,0.72); border-bottom-color: rgba(255,255,255,0.22); }
  .chapter-opener-typographic .chapter-numeral { color: var(--paper); opacity: 0.9; font-size: 38pt; margin: 0; }
  .chapter-opener-typographic .chapter-title { color: var(--paper); margin-top: 0; }
  .chapter-opener-typographic .chapter-deck { color: rgba(255,255,255,0.82); }
  .opener-typo-row { display: grid; grid-template-columns: 22mm 1fr; gap: 4mm; align-items: start; margin-top: 3.5mm; }
  .chapter-lead-twocol {
    column-count: 2; column-gap: 7mm; margin-bottom: 5mm;
    border-bottom: 1px solid var(--rule); padding-bottom: 3.5mm;
  }
  .chapter-lead-twocol .chapter-lede { margin-bottom: 0; }

  /* Feature banner — clean 16:9 image inside page measure */
  .feature-banner {
    position: relative; margin: 0 0 6mm; width: 100%;
    aspect-ratio: 16 / 9; max-height: 215px;
    overflow: hidden; border-radius: 8px; background: var(--soft);
    break-inside: avoid; page-break-inside: avoid;
  }
  .feature-image { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .feature-veil { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6,14,10,0.02) 48%, rgba(6,14,10,0.74) 100%); }
  .feature-banner figcaption {
    position: absolute; z-index: 2; left: 0; right: 0; bottom: 0;
    display: flex; align-items: baseline; gap: 10px;
    padding: 3.5mm 4.5mm; color: #FFFFFF; font-size: 8.4pt; line-height: 1.4;
  }
  .caption-num { flex-shrink: 0; font-size: 7.8pt; letter-spacing: 0.16em; border-top: 1px solid rgba(255,255,255,0.7); padding-top: 1mm; }

  /* Autonomous inline magazine visuals */
  .chapter-inline-visual {
    margin: 6mm 0; padding: 0; overflow: hidden; border-radius: 8px;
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
  .chapter-body { font-size: 10.5pt; line-height: 1.64; }
  .chapter-body > * { max-width: 100%; }
  .chapter-body > p, .chapter-body > ul, .chapter-body > ol { max-width: 64ch; }
  .chapter-lede { font-size: 11.2pt; line-height: 1.62; color: var(--ink); margin-bottom: 4.5mm; max-width: 62ch; }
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
    display: grid; grid-template-columns: 16px 1fr; gap: 8px; align-items: start;
    border-bottom: 1px solid rgba(0,0,0,0.08); padding: 5px 0; margin: 0;
  }
  .callout-card .checklist li:last-child { border-bottom: none; }
  .callout-card .checklist li::before {
    content: ""; display: block; width: 11px; height: 11px; margin-top: 4px;
    border: 1.4px solid var(--accent); border-radius: 2px; background: transparent;
  }

  .citations { margin-top: 6mm; border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 8.6pt; break-inside: avoid; page-break-inside: avoid; }
  .citations h4 { margin: 0 0 2mm; }
  .citations ul { margin: 0; padding-left: 16px; }

  /* 14-Day Action Tracker */
  .tracker-page { padding-top: 2mm; }
  .tracker-grid { margin-top: 5mm; }
  .tracker-table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
  .tracker-table th { background: var(--soft); font-size: 7.4pt; letter-spacing: 0.1em; text-transform: uppercase; padding: 2.4mm 2.8mm; border-bottom: 2px solid var(--ink); }
  .tracker-table td { padding: 2.5mm 2.8mm; border-bottom: 1px solid var(--rule); vertical-align: middle; }
  .tracker-day-cell { font-family: var(--display); font-weight: 700; color: var(--accent); white-space: nowrap; width: 19mm; }
  .tracker-milestone-cell { color: var(--ink); line-height: 1.42; }
  .tracker-target-cell { color: var(--muted); font-size: 8.2pt; width: 34mm; }
  .tracker-done-cell { text-align: center; width: 14mm; }
  .day-box {
    display: inline-block; width: 4.2mm; height: 4.2mm;
    border: 1.4px solid var(--ink); border-radius: 2px; background: var(--paper);
    vertical-align: middle;
  }

  /* References directory */
  .sources-page { padding-top: 2mm; }
  .source-list { list-style: none; margin: 5mm 0 0; padding: 0; }
  .source-list li { display: grid; grid-template-columns: 10mm 1fr; gap: 3mm; border-top: 1px solid var(--rule); padding: 3mm 0; break-inside: avoid; page-break-inside: avoid; }
  .source-num { font-family: var(--display); font-size: 11pt; color: var(--accent); font-weight: 700; }
  .source-list a { font-size: 9.6pt; font-weight: 600; }
  .source-url { display: block; font-size: 7.8pt; color: var(--muted); word-break: break-all; margin-top: 0.8mm; }
  .print-photo-colophon { margin-top: 6mm; font-size: 7.4pt; line-height: 1.45; color: var(--muted); }
  .print-colophon { margin-top: 4mm; border-top: 1px solid var(--rule); padding-top: 3mm; font-size: 7.6pt; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); }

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
    margin: 18mm 18mm 20mm 18mm;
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
  /* The cover is a true full-bleed page: named page + zero margin. */
  @page cover {
    size: A4;
    margin: 0;
    @top-left { content: none; }
    @top-right { content: none; }
    @bottom-left { content: none; }
    @bottom-right { content: none; }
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
      overflow: hidden;
      page-break-after: always; break-after: page;
    }
    /* Single-sided section breaks: one break per page start, never both sides. */
    .frontmatter { page-break-before: auto; break-before: auto; }
    .toc, .chapter, .tracker-page, .sources-page {
      page-break-before: always; break-before: page;
    }
    .feature-banner, .feature-image, .chapter-inline-visual, .template-card,
    .callout-card, .callout-grid > *, .table-wrap, table, tr, blockquote, pre,
    .chapter-pullquote, .toc-list li, .toc-list a, .source-list li, img, .vb {
      break-inside: avoid; page-break-inside: avoid;
    }
    h1, h2, h3, h4, .chapter-opener { break-after: avoid; page-break-after: avoid; }
    a { color: inherit; }
  }

  @media screen and (max-width: 760px) {
    body { font-size: 15px; }
    .book { max-width: 100%; padding: 0 18px 30px; }
    .cover { min-height: 76vh; padding: 26px 20px 28px; margin: 0 -18px 26px; }
    .cover.archetype-visual_zine { padding: 0; }
    .cover-zine-grid { grid-template-columns: 1fr; }
    .cover h1 { font-size: 36px; max-width: 100%; }
    .cover-deck { font-size: 17px; }
    .cover-copy { max-width: 100%; }
    .cover-layout-bestseller_split .cover-copy { max-width: 50%; }
    .cover-layout-bestseller_split h1 { font-size: 32px; }
    .cover-layout-dark_obsidian_playbook { padding: 26px 20px 28px; }
    .cover-layout-dark_obsidian_playbook .cover-art, .cover-layout-dark_obsidian_playbook .cover-veil { inset: 12px 12px auto; width: calc(100% - 24px); }
    .chapter-opener-split { grid-template-columns: 1fr; }
    .chapter-lead-twocol { column-count: 1; }
    .opener-typo-row { grid-template-columns: 1fr; }
    .chapter-numeral { font-size: 34pt; }
    .chapter-title { font-size: 28px; }
    .chapter-deck { font-size: 16px; }
    .toc-list a { grid-template-columns: 32px 1fr; row-gap: 4px; }
    .toc-meta { grid-column: 2; text-align: left; width: auto; }
    .howto-grid { grid-template-columns: 1fr; }
    .toc-header h2, .frontmatter h2 { font-size: 26px; }
    body.has-toolbar { padding-top: 86px; }
  }
`;

export function magazineCss(
  theme: ThemeId,
  artDirection: ArtDirection | null = null,
  archetype: EditorialArchetypeId | null = null,
  designSpec: DesignSpec | null = null,
  blueprint: PublicationBlueprint | null = null,
): string {
  const effectiveArchetype = designSpec?.archetype ?? archetype;
  const meta = effectiveArchetype ? archetypeMeta(effectiveArchetype) : null;
  const palette = designSpec?.palette ?? printPalette(artDirection, theme);
  const activeBlueprint =
    blueprint ?? resolveBlueprint(designSpec?.blueprint) ?? resolveBlueprint(artDirection?.blueprint);

  let displayStack: string;
  let bodyStack: string;
  let fontUrl: string;

  if (designSpec && meta) {
    displayStack = fontStack(designSpec.displayFont || meta.displayFont);
    bodyStack = fontStack(designSpec.bodyFont || meta.bodyFont);
    fontUrl = googleFontsUrl(designSpec.displayFont || meta.displayFont, designSpec.bodyFont || meta.bodyFont);
  } else if (artDirection) {
    const fonts = printFonts(artDirection, theme);
    displayStack = fonts.display;
    bodyStack = fonts.body;
    fontUrl = fonts.googleFontsUrl;
  } else if (meta) {
    displayStack = meta.displayStack;
    bodyStack = meta.bodyStack;
    fontUrl = googleFontsUrl(meta.displayFont, meta.bodyFont);
  } else {
    const fonts = printFonts(null, theme);
    displayStack = fonts.display;
    bodyStack = fonts.body;
    fontUrl = fonts.googleFontsUrl;
  }

  const fontImport = fontUrl ? `@import url("${fontUrl}");` : "";
  return `
    ${fontImport}
    :root {
      --paper: ${palette.paper};
      --ink: ${palette.ink};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --rule: ${palette.rule};
      --soft: ${palette.soft};
      --display: ${displayStack};
      --body: ${bodyStack};
      ${THEME_EXTRA[theme]}
    }
    ${BASE}
    ${THEME_CSS[theme]}
    ${runningChrome}
    ${VISUALS}
    ${activeBlueprint ? activeBlueprint.styles : ""}
  `;
}

/**
 * Scrolls with the book: a quiet folio line at the top of every interior page.
 * Chrome's print engine ignores @page margin boxes, so the same information is
 * printed as real in-flow chrome that survives every renderer.
 */
const runningChrome = `
  .page-chrome {
    display: flex; justify-content: space-between; align-items: baseline; gap: 6mm;
    border-bottom: 1px solid var(--rule); padding-bottom: 2mm; margin: 0 0 5mm;
    font-size: 7.4pt; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted);
    break-after: avoid; page-break-after: avoid;
  }
  .chrome-left, .chrome-right { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chrome-right { flex-shrink: 0; }
  .cover .page-chrome { display: none; }
`;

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

  /* Print visual modules 5-8: quote feature, script card, matrix, callout */
  .vb-quote { border-left: 4px solid var(--accent); padding-left: 5mm; }
  .vb-quote blockquote {
    margin: 0; border: none; background: transparent; padding: 0;
    font-family: var(--display); font-style: italic; font-size: 16.5pt; line-height: 1.36; color: var(--ink);
  }
  .vb-quote blockquote::before { display: none; }
  .vb-quote-mark { margin: 2.4mm 0 0; font-size: 7.4pt; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
  .vb-script { border: 1px solid var(--rule); background: var(--soft); }
  .vb-script-tab {
    margin: 0; padding: 1.8mm 3.4mm; background: var(--ink); color: var(--paper);
    font-size: 7.6pt; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;
  }
  .vb-script-well { padding: 3.4mm 3.6mm; }
  .vb-script-well p {
    margin: 0 0 2mm; font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size: 9pt; line-height: 1.5; color: var(--ink);
  }
  .vb-script-well p:last-child { margin-bottom: 0; }
  .vb-matrix table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
  .vb-matrix th, .vb-matrix td { border: 1px solid var(--rule); padding: 2.2mm 2.6mm; text-align: left; vertical-align: top; }
  .vb-matrix thead th { background: var(--ink); color: var(--paper); font-size: 7.4pt; letter-spacing: 0.12em; text-transform: uppercase; }
  .vb-matrix tbody th { background: var(--soft); font-weight: 700; }
  .vb-callout { border: 2px solid var(--ink); border-top-width: 6px; padding: 4mm 4.6mm; background: var(--paper); }
  .vb-callout-label { margin: 0 0 2mm; font-size: 7.4pt; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent); }
  .vb-callout-copy { margin: 0 0 2.4mm; font-size: 9.6pt; line-height: 1.55; color: var(--ink); }
  .vb-callout ul { margin: 0; padding-left: 16px; font-size: 9.2pt; line-height: 1.5; }
`;
