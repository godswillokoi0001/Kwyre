import type {
  ArtDirection,
  ChapterVisualItem,
  Citation,
  DesignSpec,
  EditorialArchetypeId,
  ThemeId,
} from "@/lib/types";
import { countWords, truncate } from "@/lib/text";
import { renderCoverMarkup, type CoverLayoutId } from "@/lib/cover/layouts";
import {
  buildTrackerMilestones,
  detectPreferredCurrency,
  normalizeBookCurrency,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { isRealSourceUrl } from "@/lib/search/webSearch";
import {
  generateTopicEyebrow,
  selectArchetypeForTopic,
} from "./archetypes";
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
  designSpec?: DesignSpec | null;
  artDirection?: ArtDirection | null;
  badge?: string;
  coverImageUrl?: string | null;
  coverLayout?: CoverLayoutId;
  chapters: RenderChapter[];
  sources?: { label: string; url: string }[];
  generatedAt?: string;
  preview?: { badge: string; note?: string } | null;
  autoPrint?: boolean;
}

const WORDS_PER_MINUTE = 220;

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
  const fromSpec = input.designSpec?.eyebrow?.trim();
  if (fromSpec && !/^(independent edition|practical field guide)$/i.test(fromSpec)) {
    return fromSpec;
  }
  const fromBadge = input.badge?.trim();
  if (fromBadge && !/^(independent edition|practical field guide)$/i.test(fromBadge)) {
    return fromBadge;
  }
  return generateTopicEyebrow({
    title: input.title,
    subtitle: input.subtitle,
    niche: input.niche,
    archetype,
  });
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

function renderCover(
  input: RenderEbookInput,
  archetype: EditorialArchetypeId,
  eyebrow: string,
  chapterCount: number,
  totalWords: number,
  year: number,
): string {
  const image = sanitizeImageSrc(input.coverImageUrl ?? "");
  // Preserve explicit legacy coverLayout when caller did not ask for an archetype
  const useArchetype = Boolean(input.designSpec?.archetype || input.archetype || !input.coverLayout);
  return renderCoverMarkup({
    title: input.title,
    subtitle: input.subtitle,
    authorName: input.authorName,
    theme: input.theme,
    archetype: useArchetype ? archetype : undefined,
    eyebrow,
    niche: input.niche,
    imageUrl: image,
    targetBuyer: input.targetBuyer,
    corePromise: input.corePromise,
    chapterCount,
    totalWords,
    badge: eyebrow,
    layout: input.coverLayout,
    year,
  });
}

function renderFrontmatter(
  input: RenderEbookInput,
  archetype: EditorialArchetypeId,
  eyebrow: string,
  chapterCount: number,
  totalWords: number,
  sourceCount: number,
): string {
  const footerLabel = input.authorName?.trim() || input.title;
  return `<section class="frontmatter frontmatter-${archetype}">
    <span class="book-footer" aria-hidden="true">${escapeHtml(footerLabel)}</span>
    <p class="kicker">${escapeHtml(eyebrow)}</p>
    <h2>${escapeHtml(input.title)}</h2>
    <p class="frontmatter-deck">${escapeHtml(
      input.corePromise ||
        input.subtitle ||
        "Structured for rapid comprehension and immediate real-world execution.",
    )}</p>
    <div class="howto-grid">
      <div class="howto-step">
        <b>01 · Focus on one shift per chapter.</b>
        <p>Each chapter isolates a single operating mechanism. Complete the action checklist before moving ahead.</p>
      </div>
      <div class="howto-step">
        <b>02 · Execute the 14-day sprint.</b>
        <p>Use the printable tracker at the back of this issue to turn frameworks into daily measurable output.</p>
      </div>
      <div class="howto-step">
        <b>03 · Adapt to your operating reality.</b>
        <p>Customize the templates, visual benchmarks, and cited references to match your own voice and market.</p>
      </div>
    </div>
    <div class="frontmatter-meta">
      <span>${chapterCount} chapters</span>
      <span>${totalWords.toLocaleString("en-US")} words</span>
      ${sourceCount > 0 ? `<span>${sourceCount} verified references</span>` : ""}
    </div>
  </section>`;
}

function renderToc(chapters: RenderChapter[]): string {
  return `<nav class="toc" id="contents">
    <header class="toc-header">
      <p class="kicker">Contents</p>
      <h2>Issue Index</h2>
    </header>
    <ol class="toc-list">
      ${chapters
        .map(
          (chapter) => `<li><a href="#chapter-${chapter.chapterIndex}">
            <span class="toc-num">${String(chapter.chapterIndex).padStart(2, "0")}</span>
            <span class="toc-text">
              <strong>${escapeHtml(chapter.title)}</strong>
              ${chapter.summary ? `<span class="toc-summary">${escapeHtml(truncate(chapter.summary, 110))}</span>` : ""}
            </span>
            <span class="toc-meta">${readingTime(chapter.contentMarkdown)} min</span>
          </a></li>`,
        )
        .join("")}
      <li><a href="#tracker">
        <span class="toc-num">14</span>
        <span class="toc-text"><strong>14-Day Action Tracker</strong><span class="toc-summary">Printable daily execution table with milestones and check-offs.</span></span>
        <span class="toc-meta">Print</span>
      </a></li>
      <li><a href="#sources">
        <span class="toc-num">§</span>
        <span class="toc-text"><strong>References &amp; Further Reading</strong><span class="toc-summary">Primary references and reading directory.</span></span>
        <span class="toc-meta">Back</span>
      </a></li>
    </ol>
  </nav>`;
}

function renderFeatureBanner(chapter: RenderChapter, extraClass = ""): string {
  const image = sanitizeImageSrc(chapter.featureImageUrl ?? "");
  if (!image) return "";

  const caption = truncate(chapter.featureCaption || chapter.summary || chapter.title, 140);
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
  archetype: EditorialArchetypeId,
): string {
  const image = sanitizeImageSrc(item.dataUrl);
  if (!image) return "";
  const caption = truncate(sanitizeChapterProse(item.caption || ""), 140);
  const label = `Fig ${chapterIndex}.${variantIndex + 1}`;
  const isSplit = variantIndex % 2 === 1;
  const archetypeClass =
    archetype === "editorial_monograph"
      ? "visual-monograph-framed"
      : archetype === "visual_zine"
        ? "visual-zine-spotlight"
        : "";

  if (isSplit) {
    return `<figure class="chapter-inline-visual chapter-inline-split ${archetypeClass}">
      <div class="inline-split-media">
        <img src="${escapeAttribute(image)}" alt="${escapeAttribute(caption || "Chapter illustration")}" />
      </div>
      <figcaption class="inline-split-copy">
        <span class="inline-fig-label">${escapeHtml(label)}</span>
        <span class="inline-fig-caption">${escapeHtml(caption || "Editorial perspective")}</span>
      </figcaption>
    </figure>`;
  }

  return `<figure class="chapter-inline-visual chapter-inline-wide ${archetypeClass}">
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
 * Weaves autonomous chapter images at their planned `afterHeadingIndex` positions
 * and spreads up to 2 visual blocks between mid-chapter sections instead of dumping everything in one cluster.
 */
function interleaveChapterBody(
  bodyHtml: string,
  chapterIndex: number,
  visuals: ChapterVisualItem[],
  blocks: VisualBlock[],
  archetype: EditorialArchetypeId,
  variantIdx: number,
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
      .map((item, idx) => renderInlineVisualFigure(chapterIndex, item, idx, archetype))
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
    const html = renderInlineVisualFigure(chapterIndex, item, idx, archetype);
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

  // For Variant C (typographic opener), wrap the opening lead paragraph in a 2-column editorial spread
  if (variantIdx === 0 && firstParaChunk >= 0 && parts[firstParaChunk]) {
    parts[firstParaChunk] = `<div class="chapter-lead-twocol">${parts[firstParaChunk]}</div>`;
  }

  // Spread visual blocks mid-chapter (~50-60% down) for magazine rhythm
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

function renderChapter(
  chapter: RenderChapter,
  citationIndexMap: Map<string, number>,
  archetype: EditorialArchetypeId,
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
  const hasAutonomousVisuals = visuals.some((item) => Boolean(sanitizeImageSrc(item.dataUrl)));

  // Deterministic 3-way chapter layout rotation across chapters (chapterIndex % 3)
  const variantIdx = ((chapter.chapterIndex % 3) + 3) % 3;
  const variantClass =
    variantIdx === 1
      ? "chapter-variant-banner"
      : variantIdx === 2
        ? "chapter-variant-split"
        : "chapter-variant-typographic";

  const { body: chapterBody, trailingBlocksHtml } = interleaveChapterBody(
    rawBody,
    chapter.chapterIndex,
    visuals,
    blocks,
    archetype,
    variantIdx,
  );

  const splitImage = sanitizeImageSrc(
    chapter.heroImageUrl || chapter.featureImageUrl || visuals[0]?.dataUrl || "",
  );
  const chapterNum = String(chapter.chapterIndex).padStart(2, "0");
  const readMin = readingTime(chapter.contentMarkdown);

  // Build deterministic opener per variant (A: 16:9 banner opener, B: split-screen opener + pull-quote, C: dark/accent typographic opener)
  let openerHtml = "";
  if (variantIdx === 1) {
    // Variant A: Full-bleed 16:9 banner opener
    openerHtml = `<header class="chapter-opener chapter-opener-banner">
      <div class="opener-meta">
        <span>Chapter ${chapterNum}</span>
        <span>${readMin} min read</span>
      </div>
      <p class="chapter-numeral" aria-hidden="true">${chapterNum}</p>
      <h2 class="chapter-title">${escapeHtml(chapter.title)}</h2>
      ${chapter.summary ? `<p class="chapter-deck">${escapeHtml(chapter.summary)}</p>` : ""}
    </header>
    ${hasAutonomousVisuals ? "" : renderFeatureBanner(chapter, "feature-banner-wide")}`;
  } else if (variantIdx === 2) {
    // Variant B: Split-screen opener + oversized magazine pull-quote
    const pullQuoteSource =
      takeaways[0] ||
      chapter.summary ||
      "Execution compounds when every system is small enough to repeat daily.";
    const hasExistingQuote = /<blockquote\b/i.test(chapterBody);
    openerHtml = `<header class="chapter-opener chapter-opener-split ${splitImage ? "has-split-media" : ""}">
      <div class="opener-split-copy">
        <div class="opener-meta">
          <span>Chapter ${chapterNum}</span>
          <span>${readMin} min read</span>
        </div>
        <p class="chapter-numeral" aria-hidden="true">${chapterNum}</p>
        <h2 class="chapter-title">${escapeHtml(chapter.title)}</h2>
        ${chapter.summary ? `<p class="chapter-deck">${escapeHtml(chapter.summary)}</p>` : ""}
      </div>
      ${
        splitImage
          ? `<div class="opener-split-media"><img src="${escapeAttribute(splitImage)}" alt="${escapeAttribute(chapter.title)}" /></div>`
          : `<div class="opener-split-stat"><span class="split-stat-num">${chapterNum}</span><span class="split-stat-label">Playbook Section</span></div>`
      }
    </header>
    ${
      !hasExistingQuote
        ? `<aside class="chapter-pullquote"><blockquote>${escapeHtml(sanitizeChapterProse(pullQuoteSource))}</blockquote></aside>`
        : ""
    }`;
  } else {
    // Variant C: Bold dark/accent typographic section opener + 2-column intro lead
    openerHtml = `<header class="chapter-opener chapter-opener-typographic">
      <div class="opener-meta">
        <span>Section ${chapterNum}</span>
        <span>${readMin} min read</span>
      </div>
      <div class="opener-typo-row">
        <p class="chapter-numeral" aria-hidden="true">${chapterNum}</p>
        <div class="opener-typo-copy">
          <h2 class="chapter-title">${escapeHtml(chapter.title)}</h2>
          ${chapter.summary ? `<p class="chapter-deck">${escapeHtml(chapter.summary)}</p>` : ""}
        </div>
      </div>
    </header>
    ${hasAutonomousVisuals ? "" : renderFeatureBanner(chapter)}`;
  }

  const takeawayHeaderHtml =
    archetype === "bold_bestseller"
      ? `<span class="insight-ribbon">Key Insight</span><p class="card-kicker">Key takeaways</p>`
      : archetype === "modern_playbook"
        ? `<span class="tactical-badge">Tactical Breakdown</span><p class="card-kicker">Key takeaways</p>`
        : `<p class="card-kicker">Key takeaways</p>`;

  const zineDivider =
    archetype === "visual_zine"
      ? `<div class="zine-accent-divider" aria-hidden="true"></div>`
      : "";

  return `<section class="chapter chapter-${archetype} ${variantClass}" id="chapter-${chapter.chapterIndex}">
    ${openerHtml}
    ${zineDivider}
    <div class="chapter-body">
      ${chapterBody}
    </div>
    ${
      hasCallouts
        ? `<div class="callout-grid">
            ${
              takeaways.length > 0
                ? `<aside class="callout-card takeaways">
                    ${takeawayHeaderHtml}
                    <ul>${takeaways.map((item) => `<li>${escapeHtml(sanitizeChapterProse(item))}</li>`).join("")}</ul>
                  </aside>`
                : ""
            }
            ${
              checklist.length > 0
                ? `<aside class="callout-card checklist-card">
                    <p class="card-kicker">Action checklist</p>
                    <ul class="checklist">${checklist
                      .map((item) => `<li><span>${escapeHtml(sanitizeChapterProse(item))}</span></li>`)
                      .join("")}</ul>
                  </aside>`
                : ""
            }
          </div>`
        : ""
    }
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

function renderTracker(chapters: RenderChapter[]): string {
  const milestones = buildTrackerMilestones(chapters);
  const rows = milestones
    .map(
      (item) => `<tr>
        <td class="tracker-day-cell">Day ${String(item.day).padStart(2, "0")}</td>
        <td class="tracker-milestone-cell">${escapeHtml(item.milestone)}</td>
        <td class="tracker-target-cell">${escapeHtml(item.target)}</td>
        <td class="tracker-done-cell" aria-label="Done checkbox"><span class="day-box" aria-hidden="true"></span></td>
      </tr>`,
    )
    .join("");

  return `<section class="tracker-page" id="tracker">
    <p class="kicker">Execution Plan</p>
    <h2>14-Day Action Tracker</h2>
    <p class="frontmatter-deck">Print this page and work down the table one day at a time. Each milestone maps directly to the systems in this issue.</p>
    <div class="tracker-grid">
      <table class="tracker-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Focus Milestone</th>
            <th>Target Metric / Notes</th>
            <th>Done</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>`;
}

function renderSources(
  input: RenderEbookInput,
  sources: { label: string; url: string }[],
  photoCredits: string[],
  year: number,
): string {
  const colophonBrand = input.authorName?.trim() || input.title;
  return `<section class="sources-page" id="sources">
    <p class="kicker">References</p>
    <h2>References &amp; Further Reading</h2>
    <p class="frontmatter-deck">Primary articles, community discussions, and market references cited across the chapters of this book.</p>
    ${
      sources.length > 0
        ? `<ol class="source-list sources">${sources
            .map(
              (source, index) => `<li>
                <span class="source-num">[${index + 1}]</span>
                <div>
                  <a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                    source.label,
                  )}</a>
                  <span class="source-url">${escapeHtml(source.url)}</span>
                </div>
              </li>`,
            )
            .join("")}</ol>`
        : `<p class="frontmatter-deck">No external references were cited in this issue.</p>`
    }
    ${
      photoCredits.length > 0
        ? `<p class="print-photo-colophon">Photography credits: ${escapeHtml(photoCredits.join(" · "))}</p>`
        : ""
    }
    <p class="print-colophon">${escapeHtml(colophonBrand)} · ${year} Edition</p>
  </section>`;
}

export function renderEbookHtml(input: RenderEbookInput): string {
  const currency = detectPreferredCurrency(
    [input.title, input.subtitle, input.niche, input.corePromise].filter(Boolean).join(" "),
  );
  const cleanStr = (v?: string | null) =>
    v ? normalizeBookCurrency(sanitizeChapterProse(v), currency) : v ?? undefined;

  const normalizedInput: RenderEbookInput = {
    ...input,
    title: cleanStr(input.title) || "Untitled Edition",
    subtitle: cleanStr(input.subtitle) || "",
    corePromise: cleanStr(input.corePromise),
  };

  const chapters = [...(input.chapters ?? [])]
    .sort((a, b) => a.chapterIndex - b.chapterIndex)
    .map((chapter) => ({
      ...chapter,
      title: cleanStr(chapter.title) || chapter.title,
      summary: cleanStr(chapter.summary) || "",
      contentMarkdown: normalizeBookCurrency(
        sanitizeChapterProse(chapter.contentMarkdown ?? ""),
        currency,
      ),
      keyTakeaways: (chapter.keyTakeaways ?? []).map(
        (t) => cleanStr(t) || t,
      ),
      actionChecklist: (chapter.actionChecklist ?? []).map(
        (a) => cleanStr(a) || a,
      ),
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

  const printScript = `<script>
function dpsPrint(){var run=function(){window.print()};
if(document.fonts&&document.fonts.ready){document.fonts.ready.then(run).catch(run)}else{run()}}
${input.autoPrint ? 'window.addEventListener("load",function(){setTimeout(dpsPrint,300)});' : ""}
</script>`;

  const css = magazineCss(
    input.theme,
    input.artDirection ?? null,
    archetype,
    input.designSpec ?? null,
  );
  const previewPrintCss = input.preview
    ? `@media print { @page { size: A4; margin: 0; } body.has-toolbar .frontmatter, body.has-toolbar .toc, body.has-toolbar .chapter, body.has-toolbar .tracker-page, body.has-toolbar .sources-page { padding: 18mm 19mm; } }`
    : "";

  const fullDocument = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(normalizedInput.title)}</title>
<style>${css}${previewPrintCss}</style>
</head>
<body class="theme-${input.theme} archetype-${archetype}${input.preview ? " has-toolbar" : ""}">
${toolbar}
<main class="book">
  ${renderCover(normalizedInput, archetype, eyebrow, chapters.length, totalWords, year)}
  ${renderFrontmatter(normalizedInput, archetype, eyebrow, chapters.length, totalWords, sources.length)}
  ${renderToc(chapters)}
  ${chapters.map((chapter) => renderChapter(chapter, citationIndexMap, archetype)).join("\n")}
  ${renderTracker(chapters)}
  ${renderSources(normalizedInput, sources, photoCredits, year)}
</main>
${printScript}
</body>
</html>`;

  return stripDisallowedSvgMarkup(fullDocument);
}
