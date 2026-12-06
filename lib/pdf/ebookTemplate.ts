import type {
  ArtDirection,
  ChapterVisualItem,
  Citation,
  DesignSpec,
  EditorialArchetypeId,
  PublicationBlueprintId,
  ThemeId,
} from "@/lib/types";
import { countWords, truncate } from "@/lib/text";
import { paletteFor } from "@/lib/themePalettes";
import { renderCoverMarkup, type CoverLayoutId } from "@/lib/cover/layouts";
import {
  buildTrackerMilestones,
  detectPreferredCurrency,
  normalizeBookCurrency,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { isRealSourceUrl } from "@/lib/search/webSearch";
import { enforceEditorialContent } from "@/lib/ebooks/contentPolicy";
import {
  generateTopicEyebrow,
  selectArchetypeForTopic,
} from "./archetypes";
import {
  blueprintForArchetype,
  buildBookModel,
  resolveBlueprint,
  type BlueprintFonts,
  type OpenerArchitecture,
  type PublicationBlueprint,
} from "./blueprints";
import { publicCopy } from "./blueprints/shared";
import { extractVisualBlocks, renderVisualBlocks, type VisualBlock } from "./visualBlocks";
import {
  escapeAttribute,
  escapeHtml,
  markdownToHtml,
  sanitizeHref,
  sanitizeImageSrc,
  stripDisallowedSvgMarkup,
} from "./markdown";
import { magazineCss } from "./magazineCss";

export { escapeHtml, markdownToHtml, sanitizeHref, sanitizeImageSrc } from "./markdown";

export interface RenderChapter {
  chapterIndex: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  actionChecklist: string[];
  citations: Citation[];
  visualSvg?: string | null;
  featureImageUrl?: string | null;
  featureCaption?: string | null;
  heroImageUrl?: string | null;
  chapterVisuals?: ChapterVisualItem[];
}

export interface RenderEbookInput {
  title: string;
  subtitle: string;
  authorName?: string | null;
  targetBuyer?: string;
  corePromise?: string;
  niche?: string;
  theme: ThemeId;
  archetype?: EditorialArchetypeId | null;
  blueprint?: PublicationBlueprintId | null;
  designSpec?: DesignSpec | null;
  artDirection?: ArtDirection | null;
  badge?: string;
  coverImageUrl?: string | null;
  /** Legacy explicit layout override; blueprints own the cover otherwise. */
  coverLayout?: CoverLayoutId;
  chapters: RenderChapter[];
  sources?: { label: string; url: string }[];
  generatedAt?: string;
  preview?: { badge: string; note?: string } | null;
  autoPrint?: boolean;
}

const WORDS_PER_MINUTE = 220;

/**
 * Four chapter-opener architectures rotate deterministically by chapter index:
 * 0 statement ink band, 1 panoramic hero, 2 split editorial, 3 gallery minimal.
 */
const OPENER_ROTATION: OpenerArchitecture[] = ["ink", "panoramic", "split", "gallery"];

const VARIANT_CLASS: Record<OpenerArchitecture, string> = {
  ink: "chapter-variant-typographic",
  panoramic: "chapter-variant-banner",
  split: "chapter-variant-split",
  gallery: "chapter-variant-gallery",
};

function readingTime(markdown: string): number {
  return Math.max(1, Math.round(countWords(markdown ?? "") / WORDS_PER_MINUTE));
}

function resolvePublicationYear(generatedAt?: string): number {
  if (generatedAt) {
    const parsed = Number(generatedAt.slice(0, 4));
    if (Number.isInteger(parsed) && parsed >= 2020 && parsed <= 2100) return parsed;
  }
  return new Date().getFullYear();
}

function resolveEffectiveArchetype(input: RenderEbookInput): EditorialArchetypeId {
  if (input.designSpec?.archetype) return input.designSpec.archetype;
  if (input.archetype) return input.archetype;
  const topicText = [input.title, input.subtitle, input.niche, input.targetBuyer]
    .filter(Boolean)
    .join(" ");
  return selectArchetypeForTopic(topicText);
}

function resolveEyebrow(input: RenderEbookInput, archetype: EditorialArchetypeId): string {
  const clean = (value?: string | null) => publicCopy(value).slice(0, 52);
  const fromSpec = clean(input.designSpec?.eyebrow);
  if (fromSpec && !/^(independent edition|practical field guide)$/i.test(fromSpec)) {
    return fromSpec;
  }
  const fromBadge = clean(input.badge);
  if (fromBadge && !/^(independent edition|practical field guide)$/i.test(fromBadge)) {
    return fromBadge;
  }
  return publicCopy(
    generateTopicEyebrow({
      title: input.title,
      subtitle: input.subtitle,
      niche: input.niche,
      archetype,
    }),
  );
}

function collectSources(
  chapters: RenderChapter[],
  extra: { label: string; url: string }[],
): { label: string; url: string }[] {
  const seen = new Set<string>();
  const out: { label: string; url: string }[] = [];
  for (const source of [...chapters.flatMap((chapter) => chapter.citations ?? []), ...extra]) {
    const href = sanitizeHref(source?.url ?? "");
    if (!href || !isRealSourceUrl(href) || seen.has(href)) continue;
    seen.add(href);
    out.push({ label: truncate(source.label || href, 140), url: href });
  }
  return out;
}

function resolveBlueprintFor(
  input: RenderEbookInput,
  archetype: EditorialArchetypeId,
): PublicationBlueprint {
  return (
    resolveBlueprint(input.blueprint) ??
    resolveBlueprint(input.designSpec?.blueprint) ??
    resolveBlueprint(input.artDirection?.blueprint) ??
    blueprintForArchetype(archetype)
  );
}

function resolveFonts(
  input: RenderEbookInput,
  blueprint: PublicationBlueprint,
): BlueprintFonts {
  if (input.designSpec) {
    return {
      displayFont: input.designSpec.displayFont || blueprint.fonts.displayFont,
      bodyFont: input.designSpec.bodyFont || blueprint.fonts.bodyFont,
      displayStack: blueprint.fonts.displayStack,
      bodyStack: blueprint.fonts.bodyStack,
      googleFontsUrl: blueprint.fonts.googleFontsUrl,
    };
  }
  if (input.artDirection) {
    return {
      displayFont: input.artDirection.displayFont,
      bodyFont: input.artDirection.bodyFont,
      displayStack: input.artDirection.displayStack,
      bodyStack: input.artDirection.bodyStack,
      googleFontsUrl: input.artDirection.googleFontsUrl,
    };
  }
  return blueprint.fonts;
}

function renderFeatureBanner(chapter: RenderChapter, extraClass = ""): string {
  const image = sanitizeImageSrc(chapter.featureImageUrl ?? "");
  if (!image) return "";

  const caption = truncate(
    publicCopy(chapter.featureCaption || chapter.summary || chapter.title),
    140,
  );
  return `<figure class="feature-banner ${extraClass}">
    <img class="feature-image" src="${escapeAttribute(image)}" alt="Editorial artwork for ${escapeAttribute(
      chapter.title,
    )}" />
    <div class="feature-veil"></div>
    <figcaption>
      <span class="caption-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
      <span>${escapeHtml(caption)}</span>
    </figcaption>
  </figure>`;
}

function renderInlineVisualFigure(
  chapterIndex: number,
  item: ChapterVisualItem,
  variantIndex: number,
): string {
  const image = sanitizeImageSrc(item.dataUrl);
  if (!image) return "";
  const caption = truncate(sanitizeChapterProse(item.caption || ""), 140);
  const label = `Fig ${chapterIndex}.${variantIndex + 1}`;
  const isSplit = variantIndex % 2 === 1;

  if (isSplit) {
    return `<figure class="chapter-inline-visual chapter-inline-split">
      <div class="inline-split-media">
        <img src="${escapeAttribute(image)}" alt="${escapeAttribute(caption || "Chapter illustration")}" />
      </div>
      <figcaption class="inline-split-copy">
        <span class="inline-fig-label">${escapeHtml(label)}</span>
        <span class="inline-fig-caption">${escapeHtml(caption || "Editorial perspective")}</span>
      </figcaption>
    </figure>`;
  }

  return `<figure class="chapter-inline-visual chapter-inline-wide">
    <div class="inline-wide-media">
      <img src="${escapeAttribute(image)}" alt="${escapeAttribute(caption || "Chapter illustration")}" />
    </div>
    ${
      caption
        ? `<figcaption class="inline-wide-caption">
            <span class="inline-fig-label">${escapeHtml(label)}</span>
            <span class="inline-fig-caption">${escapeHtml(caption)}</span>
          </figcaption>`
        : ""
    }
  </figure>`;
}

/**
 * Weaves autonomous chapter images at their planned `afterHeadingIndex`
 * positions and spreads up to 2 visual blocks between mid-chapter sections
 * instead of dumping everything in one cluster.
 */
function interleaveChapterBody(
  bodyHtml: string,
  chapterIndex: number,
  visuals: ChapterVisualItem[],
  blocks: VisualBlock[],
  architecture: OpenerArchitecture,
): { body: string; trailingBlocksHtml: string } {
  const cleanVisuals = visuals
    .filter((v) => Boolean(sanitizeImageSrc(v.dataUrl)))
    .slice()
    .sort((a, b) => a.afterHeadingIndex - b.afterHeadingIndex);

  if (cleanVisuals.length === 0 && blocks.length === 0) {
    return { body: bodyHtml, trailingBlocksHtml: "" };
  }

  const parts = bodyHtml
    .split(/(?=<h[2-4]\b|<p\b|<ul\b|<ol\b|<blockquote\b|<div\b|<pre\b)/i)
    .filter((part) => part.trim().length > 0);

  if (parts.length === 0) {
    const inline = cleanVisuals
      .map((item, idx) => renderInlineVisualFigure(chapterIndex, item, idx))
      .join("\n");
    return {
      body: `${bodyHtml}\n${inline}`,
      trailingBlocksHtml: renderVisualBlocks(blocks),
    };
  }

  const headingInsertAfterChunk = new Map<number, number>();
  let headingCounter = 0;
  let firstParaChunk = -1;

  for (let i = 0; i < parts.length; i += 1) {
    const trimmed = parts[i].trim();
    if (firstParaChunk === -1 && /^<p\b/i.test(trimmed)) {
      firstParaChunk = i;
    }
    if (/^<h[2-4]\b/i.test(trimmed)) {
      headingCounter += 1;
      const nextIsProse = i + 1 < parts.length && /^<(?:p|ul|ol)\b/i.test(parts[i + 1].trim());
      headingInsertAfterChunk.set(headingCounter, nextIsProse ? i + 1 : i);
    }
  }
  headingInsertAfterChunk.set(0, firstParaChunk >= 0 ? firstParaChunk : 0);

  const insertionsAfterChunk = new Map<number, string[]>();
  const usedChunkIndices = new Set<number>();

  cleanVisuals.forEach((item, idx) => {
    const html = renderInlineVisualFigure(chapterIndex, item, idx);
    if (!html) return;
    let targetChunk = headingInsertAfterChunk.get(item.afterHeadingIndex);
    if (targetChunk === undefined) {
      targetChunk = Math.min(
        parts.length - 1,
        Math.max(0, Math.round(((idx + 1) / (cleanVisuals.length + 1)) * (parts.length - 1))),
      );
    }
    while (usedChunkIndices.has(targetChunk) && targetChunk + 1 < parts.length) {
      targetChunk += 1;
    }
    usedChunkIndices.add(targetChunk);
    const list = insertionsAfterChunk.get(targetChunk) ?? [];
    list.push(html);
    insertionsAfterChunk.set(targetChunk, list);
  });

  // Statement-ink openers get a two-column magazine lead on their first paragraph.
  if (architecture === "ink" && firstParaChunk >= 0 && parts[firstParaChunk]) {
    parts[firstParaChunk] = `<div class="chapter-lead-twocol">${parts[firstParaChunk]}</div>`;
  }

  // Spread visual blocks mid-chapter (~52% down) for magazine rhythm.
  let trailingBlocks = blocks;
  if (blocks.length >= 1 && parts.length >= 4) {
    let midChunk = Math.floor(parts.length * 0.52);
    while (usedChunkIndices.has(midChunk) && midChunk + 1 < parts.length) {
      midChunk += 1;
    }
    const midBlockHtml = renderVisualBlocks([blocks[0]], 1);
    if (midBlockHtml) {
      const list = insertionsAfterChunk.get(midChunk) ?? [];
      list.push(midBlockHtml);
      insertionsAfterChunk.set(midChunk, list);
      trailingBlocks = blocks.slice(1);
    }
  }

  const rebuilt: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    rebuilt.push(parts[i]);
    const extra = insertionsAfterChunk.get(i);
    if (extra && extra.length > 0) rebuilt.push(...extra);
  }

  return {
    body: rebuilt.join("\n"),
    trailingBlocksHtml: renderVisualBlocks(trailingBlocks),
  };
}

/** Three closing blocks alternate so no two consecutive chapters close alike. */
function renderChapterClosure(
  chapter: RenderChapter,
  blueprint: PublicationBlueprint,
  takeaways: string[],
  checklist: string[],
): string {
  const variant = ((chapter.chapterIndex % 3) + 3) % 3;

  if (variant === 1) {
    return `<div class="closure closure-audit">
      ${blueprint.callout({
        kind: "takeaways",
        kicker: "Key takeaways · quick audit",
        items: takeaways,
        chapterIndex: chapter.chapterIndex,
        chapterTitle: chapter.title,
      })}
      <div class="closure-steps">
        <p class="card-kicker">Action checklist · 5-minute sprint</p>
        <ol class="closure-sprint">${checklist
          .slice(0, 3)
          .map((item) => `<li><span>${escapeHtml(sanitizeChapterProse(item))}</span></li>`)
          .join("")}</ol>
        ${
          checklist.length > 3
            ? `<p class="closure-more">Remaining ${checklist.length - 3} actions stay on the chapter checklist.</p>`
            : ""
        }
      </div>
    </div>`;
  }

  if (variant === 2) {
    return `<div class="closure closure-rules">
      ${blueprint.callout({
        kind: "takeaways",
        kicker: "Key takeaways · pitfalls to avoid",
        items: takeaways,
        chapterIndex: chapter.chapterIndex,
        chapterTitle: chapter.title,
      })}
      ${blueprint.callout({
        kind: "checklist",
        kicker: "Action checklist · pro rules",
        items: checklist,
        chapterIndex: chapter.chapterIndex,
        chapterTitle: chapter.title,
      })}
      <p class="closure-footnote">Rules before tactics: finish every action before adding a new tool.</p>
    </div>`;
  }

  return `<div class="closure closure-standard">
    ${blueprint.callout({
      kind: "takeaways",
      kicker: "Key takeaways",
      items: takeaways,
      chapterIndex: chapter.chapterIndex,
      chapterTitle: chapter.title,
    })}
    ${blueprint.callout({
      kind: "checklist",
      kicker: "Action checklist",
      items: checklist,
      chapterIndex: chapter.chapterIndex,
      chapterTitle: chapter.title,
    })}
  </div>`;
}

function renderChapter(
  chapter: RenderChapter,
  citationIndexMap: Map<string, number>,
  blueprint: PublicationBlueprint,
  totalChapters: number,
  previousTitle: string,
  nextTitle: string,
): string {
  const takeaways = (chapter.keyTakeaways ?? []).filter(Boolean);
  const checklist = (chapter.actionChecklist ?? []).filter(Boolean);
  const citations = (chapter.citations ?? []).filter((citation) => {
    const href = sanitizeHref(citation.url);
    return Boolean(href && isRealSourceUrl(href));
  });

  const sanitizedMarkdown = sanitizeChapterProse(chapter.contentMarkdown ?? "");
  const { markdown, blocks } = extractVisualBlocks(sanitizedMarkdown);
  const hasCallouts = takeaways.length > 0 || checklist.length > 0;
  const rawBody = markdown
    ? markdownToHtml(markdown, { citationIndexMap }).replace("<p>", '<p class="chapter-lede">')
    : '<p class="chapter-lede">This chapter has not been written yet.</p>';

  const visuals = chapter.chapterVisuals ?? [];
  const architecture = OPENER_ROTATION[chapter.chapterIndex % OPENER_ROTATION.length] ?? "ink";
  const variantClass = VARIANT_CLASS[architecture];

  const { body: chapterBody, trailingBlocksHtml } = interleaveChapterBody(
    rawBody,
    chapter.chapterIndex,
    visuals,
    blocks,
    architecture,
  );

  const readMinutes = readingTime(chapter.contentMarkdown);
  const openerSource = sanitizeImageSrc(chapter.heroImageUrl || chapter.featureImageUrl || "");
  const openerCaption = truncate(
    publicCopy(chapter.featureCaption || chapter.summary || chapter.title),
    120,
  );

  const openerHtml = blueprint.chapterOpener({
    chapterIndex: chapter.chapterIndex,
    title: chapter.title,
    deck: truncate(publicCopy(chapter.summary || ""), 190),
    readMinutes,
    imageUrl: openerSource,
    imageCaption: openerCaption,
    architecture,
    sectionWord: blueprint.sectionWord,
    totalChapters,
    previousTitle,
    nextTitle,
  });

  const quoteText =
    takeaways[0] ||
    sanitizeChapterProse(chapter.summary || "") ||
    "Execution compounds when every system is small enough to repeat daily.";
  const wantsQuote =
    !/<blockquote\b/i.test(chapterBody) &&
    (architecture === "split" || chapter.chapterIndex % 3 === 2);

  const pullQuoteHtml = wantsQuote
    ? blueprint.pullQuote({
        text: quoteText,
        attribution: truncate(chapter.title, 60),
        chapterIndex: chapter.chapterIndex,
      })
    : "";

  const bannerHtml =
    architecture === "panoramic" ? renderFeatureBanner(chapter, "feature-banner-wide") : "";

  return `<section class="chapter chapter-${blueprint.archetype} blueprint-${blueprint.id} ${variantClass}" id="chapter-${chapter.chapterIndex}">
    ${openerHtml}
    ${pullQuoteHtml}
    ${architecture === "panoramic" ? "" : bannerHtml}
    <div class="chapter-body">
      ${chapterBody}
    </div>
    ${hasCallouts ? `<div class="callout-grid">${renderChapterClosure(chapter, blueprint, takeaways, checklist)}</div>` : ""}
    ${trailingBlocksHtml}
    ${
      citations.length > 0
        ? `<div class="citations"><h4>Chapter references</h4><ul>${citations
            .map((citation) => {
              const href = sanitizeHref(citation.url);
              const num = citationIndexMap.get(href);
              return `<li>${num ? `<span class="cite-idx">[${num}]</span> ` : ""}<a href="${escapeAttribute(
                href,
              )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                citation.label || href,
              )}</a></li>`;
            })
            .join("")}</ul></div>`
        : ""
    }
    <div class="chapter-end" aria-hidden="true"><span></span><span></span><span></span></div>
  </section>`;
}

export function renderEbookHtml(input: RenderEbookInput): string {
  const currency = detectPreferredCurrency(
    [input.title, input.subtitle, input.niche, input.corePromise].filter(Boolean).join(" "),
  );
  // Every printed string is unescaped, currency-normalised and stripped of
  // internal labels and stock-vector credits before it reaches a page.
  const cleanStr = (v?: string | null) =>
    v ? publicCopy(normalizeBookCurrency(sanitizeChapterProse(v), currency)) : v ?? undefined;

  const normalizedInput: RenderEbookInput = {
    ...input,
    title: cleanStr(input.title) || "Untitled Edition",
    subtitle: cleanStr(input.subtitle) || "",
    corePromise: cleanStr(input.corePromise),
  };

  // Render-time enforcement: even content generated before the code policy
  // existed cannot print source code in a reader-facing publication.
  const codeIntent = {
    title: input.title,
    subtitle: input.subtitle,
    niche: input.niche,
    targetBuyer: input.targetBuyer,
    corePromise: input.corePromise,
  };

  const chapters = [...(input.chapters ?? [])]
    .sort((a, b) => a.chapterIndex - b.chapterIndex)
    .map((chapter) => ({
      ...chapter,
      title: cleanStr(chapter.title) || chapter.title,
      summary: cleanStr(chapter.summary) || "",
      contentMarkdown: enforceEditorialContent(
        normalizeBookCurrency(
          sanitizeChapterProse(chapter.contentMarkdown ?? ""),
          currency,
        ),
        codeIntent,
      ).markdown,
      keyTakeaways: (chapter.keyTakeaways ?? []).map((t) => cleanStr(t) || t),
      actionChecklist: (chapter.actionChecklist ?? []).map((a) => cleanStr(a) || a),
      featureCaption: cleanStr(chapter.featureCaption) ?? null,
    }));

  const photoCredits = Array.from(
    new Set(
      chapters
        .flatMap((ch) => ch.chapterVisuals ?? [])
        .map((v) => v.attribution?.trim() ?? "")
        .filter((credit) => Boolean(credit) && !/pixabay|vector|svg/i.test(credit)),
    ),
  );

  const sources = collectSources(chapters, input.sources ?? []);
  const citationIndexMap = new Map<string, number>();
  sources.forEach((source, index) => {
    citationIndexMap.set(source.url, index + 1);
  });

  const year = resolvePublicationYear(input.generatedAt);
  const totalWords = chapters.reduce(
    (sum, chapter) => sum + countWords(chapter.contentMarkdown ?? ""),
    0,
  );
  const archetype = resolveEffectiveArchetype(normalizedInput);
  const eyebrow = resolveEyebrow(normalizedInput, archetype);
  const blueprint = resolveBlueprintFor(normalizedInput, archetype);
  const fonts = resolveFonts(normalizedInput, blueprint);
  const palette =
    input.designSpec?.palette ??
    input.artDirection?.palette ??
    paletteFor(input.theme) ??
    blueprint.palette;

  const coverImage = sanitizeImageSrc(input.coverImageUrl ?? "");

  const book = buildBookModel({
    title: normalizedInput.title,
    subtitle: normalizedInput.subtitle,
    authorName: normalizedInput.authorName,
    eyebrow,
    niche: input.niche ?? input.title,
    targetBuyer: input.targetBuyer ?? "",
    corePromise: normalizedInput.corePromise ?? "",
    year,
    totalWords,
    coverImageUrl: coverImage,
    palette: {
      paper: palette.paper,
      ink: palette.ink,
      muted: palette.muted,
      accent: palette.accent,
      rule: palette.rule,
      soft: palette.soft,
    },
    fonts,
    chapters: chapters.map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: chapter.title,
      summary: chapter.summary,
      readMinutes: readingTime(chapter.contentMarkdown),
    })),
  });

  const toolbar = input.preview
    ? `<div class="dps-toolbar no-print">
        <span class="dps-badge">${escapeHtml(input.preview.badge)}</span>
        <span class="dps-note">${escapeHtml(
          input.preview.note
            ? `${input.preview.note} Tip: Headers & footers are suppressed cleanly via @page.`
            : "Tip: Headers & footers are suppressed cleanly via @page.",
        )}</span>
        <button type="button" onclick="dpsPrint()">Print / Save as PDF</button>
      </div>`
    : "";

  /**
   * Print is only triggered once Google Fonts and every raster image have
   * finished, so a captured PDF never shows missing type or broken art.
   */
  const printScript = `<script>
function dpsPrint(){
  var fired=false;
  var run=function(){ if(fired) return; fired=true; window.print(); };
  var settle=function(){
    var images=Array.prototype.slice.call(document.images,0);
    var pending=images.filter(function(img){return !img.complete}).map(function(img){
      return new Promise(function(resolve){
        img.addEventListener("load",resolve,{once:true});
        img.addEventListener("error",resolve,{once:true});
      });
    });
    var fonts=(document.fonts&&document.fonts.ready)?document.fonts.ready:Promise.resolve();
    Promise.all([fonts].concat(pending)).then(function(){setTimeout(run,80)},function(){setTimeout(run,80)});
  };
  if(document.readyState==="complete"){settle()}else{window.addEventListener("load",settle)}
}
${input.autoPrint ? 'window.addEventListener("load",function(){setTimeout(dpsPrint,200)});' : ""}
</script>`;

  const css = magazineCss(
    input.theme,
    input.artDirection ?? null,
    archetype,
    input.designSpec ?? null,
    blueprint,
  );
  const previewPrintCss = input.preview
    ? `@media print { body.has-toolbar .frontmatter, body.has-toolbar .toc, body.has-toolbar .chapter, body.has-toolbar .tracker-page, body.has-toolbar .sources-page { padding: 0; } }`
    : "";

  const tracker = blueprint.tracker({
    days: buildTrackerMilestones(chapters),
    chapterCount: chapters.length,
    eyebrow,
  });
  const references = blueprint.references({
    sources: sources.map((source, index) => ({
      label: source.label,
      url: source.url,
      index: index + 1,
    })),
    photoCredits,
    colophon: normalizedInput.authorName?.trim() || normalizedInput.title,
    year,
  });

  const fullDocument = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(normalizedInput.title)}</title>
<style>${css}${previewPrintCss}</style>
</head>
<body class="theme-${input.theme} archetype-${archetype} blueprint-${blueprint.id}${input.preview ? " has-toolbar" : ""}">
${toolbar}
<main class="book">
  ${
    input.coverLayout
      ? renderCoverMarkup({
          title: normalizedInput.title,
          subtitle: normalizedInput.subtitle,
          authorName: normalizedInput.authorName,
          theme: input.theme,
          eyebrow,
          niche: input.niche,
          imageUrl: coverImage,
          targetBuyer: input.targetBuyer,
          corePromise: normalizedInput.corePromise,
          chapterCount: chapters.length,
          totalWords,
          layout: input.coverLayout,
          year,
        })
      : blueprint.cover(book)
  }
  ${blueprint.frontMatter(book)}
  ${blueprint.contents(book)}
  ${chapters
    .map((chapter, index) =>
      renderChapter(
        chapter,
        citationIndexMap,
        blueprint,
        chapters.length,
        chapters[index - 1]?.title ?? "",
        chapters[index + 1]?.title ?? "",
      ),
    )
    .join("\n")}
  ${tracker}
  ${references}
</main>
${printScript}
</body>
</html>`;

  return stripDisallowedSvgMarkup(fullDocument);
}
