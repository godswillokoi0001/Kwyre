export function escapeHtml(value: string): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

/** Only http(s) links are rendered as clickable. */
export function sanitizeHref(url: string): string {
  const clean = (url ?? "").trim();
  if (!/^https?:\/\/[^\s]+$/i.test(clean)) return "";
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function sanitizeImageSrc(url: string): string {
  const clean = (url ?? "").trim();
  if (/^data:image\/(?:png|jpeg|jpg|webp);base64,[a-z0-9+/=\s]+$/i.test(clean)) {
    return clean;
  }
  if (/^https?:\/\//i.test(clean)) return sanitizeHref(clean);
  return "";
}

/** Permanent render-time guard: strip all <svg> blocks and data:image/svg+xml strings from ebook/cover HTML. */
export function stripDisallowedSvgMarkup(html: string): string {
  return (html ?? "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/data:image\/svg\+xml[^"'\s)]*/gi, "");
}

const LINK_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

function isBareSiteName(label: string): boolean {
  const clean = label.trim();
  return /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(clean);
}

export interface InlineMarkdownOptions {
  citationIndexMap?: Map<string, number>;
}

export function renderInlineMarkdown(
  raw: string,
  options: InlineMarkdownOptions = {},
): string {
  if (!raw) return "";
  const links: string[] = [];
  const citationMap = options.citationIndexMap;

  const withPlaceholders = raw.replace(
    LINK_PATTERN,
    (_match, label: string, url: string, offset: number, whole: string) => {
      const href = sanitizeHref(url);
      if (!href) return label;
      const citeNum = citationMap?.get(href);
      const before = whole.slice(Math.max(0, offset - 24), offset);
      const after = whole.slice(offset + _match.length, offset + _match.length + 4);
      const endsClause = /^\s*(?:[.,;:!?)\]]|$)/.test(after);
      const bareSite = isBareSiteName(label);

      // Render bare site-name citations, verbose raw article headlines, or sentence-ending
      // source citations as clean superscript footnote numbers [1] instead of raw titles inline.
      const isLongArticleLabel = label.trim().length > 34;
      if (
        citeNum &&
        (bareSite ||
          isLongArticleLabel ||
          (endsClause && !/\b(?:in|on|at|via|from|read|see|check|open|visit|the)\s+$/i.test(before)))
      ) {
        links.push(
          `<sup class="cite-sup"><a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer" title="${escapeAttribute(
            label,
          )}">[${citeNum}]</a></sup>`,
        );
        return `\u0000L${links.length - 1}\u0000`;
      }

      links.push(
        `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
          label,
        )}</a>${citeNum ? `<sup class="cite-sup"><a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">[${citeNum}]</a></sup>` : ""}`,
      );
      return `\u0000L${links.length - 1}\u0000`;
    },
  );

  let text = escapeHtml(withPlaceholders.replace(/\(\s*\[\s*\]\s*\)/g, "").replace(/\[\s*\]/g, ""));
  // Format intentional email/outreach merge tags {{first_name}} cleanly inside prose/templates.
  text = text.replace(
    /\{\{([A-Za-z0-9_ .-]{1,40})\}\}/g,
    '<span class="merge-tag">{{$1}}</span>',
  );
  text = text.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/\u0000L(\d+)\u0000/g, (_match, index: string) => links[Number(index)] ?? "");
  // Remove stray space or empty parentheses around a superscript footnote tag
  text = text.replace(/\(\s*(<sup class="cite-sup">[\s\S]*?<\/sup>)\s*\)/g, "$1");
  text = text.replace(/\s+(<sup class="cite-sup">)/g, "$1");
  return text;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line) && line.includes("-");
}

function looksLikeTableRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  if (/^\s*\|.*\|\s*$/.test(trimmed)) return true;
  // Also catch pipe tables written without outer pipes: Col A | Col B
  return trimmed.split("|").length >= 2;
}

function splitTableRow(line: string): string[] {
  const escapedToken = "\u0000PIPE\u0000";
  const cells = line
    .trim()
    .replace(/\\\|/g, escapedToken)
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.replace(new RegExp(escapedToken, "g"), "|").trim());
  return cells;
}

function isTemplateStart(line: string): boolean {
  return /^\s*(?:\*{0,2})Subject\s*:(?:\*{0,2})\s+\S+/i.test(line);
}

/** Small, safe markdown renderer for chapter bodies (no raw HTML passthrough). */
export function markdownToHtml(
  markdown: string,
  options: InlineMarkdownOptions = {},
): string {
  const cleanedInput = (markdown ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/!\[[^\]]*\]\(data:image\/svg\+xml[^)]*\)/gi, "");
  const lines = cleanedInput.split("\n");
  const out: string[] = [];
  let paragraph: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];
  let table: string[] = [];
  let quote: string[] = [];
  let templateLines: string[] = [];
  let inCode = false;
  let codeLang = "";
  let codeLines: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    out.push(`<p>${renderInlineMarkdown(paragraph.join(" "), options)}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    out.push(
      `<${listType}>${listItems
        .map((item) => {
          const task = item.match(/^\[( |x|X)\]\s+(.*)$/);
          if (task) {
            const checked = task[1].toLowerCase() === "x";
            return `<li class="task">${checked ? "☑" : "☐"} ${renderInlineMarkdown(task[2], options)}</li>`;
          }
          return `<li>${renderInlineMarkdown(item, options)}</li>`;
        })
        .join("")}</${listType}>`,
    );
    listType = null;
    listItems = [];
  };
  const flushTable = () => {
    if (table.length === 0) return;
    const rows = table.filter((line) => !isTableSeparator(line)).map(splitTableRow);
    table = [];
    if (rows.length === 0) return;
    const [header, ...body] = rows;
    const colCount = Math.max(header.length, ...body.map((r) => r.length));
    const padRow = (row: string[]) =>
      Array.from({ length: colCount }, (_, idx) => row[idx] ?? "");
    const paddedHeader = padRow(header);
    out.push(
      `<div class="table-wrap"><table><thead><tr>${paddedHeader
        .map((cell) => `<th>${renderInlineMarkdown(cell, options)}</th>`)
        .join("")}</tr></thead><tbody>${body
        .map(
          (row) =>
            `<tr>${padRow(row)
              .map((cell) => `<td>${renderInlineMarkdown(cell, options)}</td>`)
              .join("")}</tr>`,
        )
        .join("")}</tbody></table></div>`,
    );
  };
  const flushQuote = () => {
    if (quote.length === 0) return;
    out.push(`<blockquote>${renderInlineMarkdown(quote.join(" "), options)}</blockquote>`);
    quote = [];
  };
  const flushTemplate = () => {
    if (templateLines.length === 0) return;
    const bodyHtml = templateLines
      .filter((line) => line.trim().length > 0)
      .map((line) => `<p>${renderInlineMarkdown(line.trim(), options)}</p>`)
      .join("");
    templateLines = [];
    if (!bodyHtml) return;
    out.push(
      `<div class="template-card"><p class="template-kicker">Message Template</p>${bodyHtml}</div>`,
    );
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushTable();
    flushQuote();
    flushTemplate();
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nextLine = lines[i + 1] ?? "";

    const fenceMatch = line.match(/^\s*```([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      if (inCode) {
        if (codeLang === "template" || codeLang === "email") {
          const bodyHtml = codeLines
            .filter((item) => item.trim().length > 0)
            .map((item) => `<p>${renderInlineMarkdown(item.trim(), options)}</p>`)
            .join("");
          if (bodyHtml) {
            out.push(
              `<div class="template-card"><p class="template-kicker">Message Template</p>${bodyHtml}</div>`,
            );
          }
        } else {
          out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        }
        codeLines = [];
        codeLang = "";
        inCode = false;
      } else {
        flushAll();
        inCode = true;
        codeLang = (fenceMatch[1] ?? "").toLowerCase();
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (!line.trim()) {
      flushAll();
      continue;
    }

    // Collect intentional email template blocks starting with Subject: ...
    if (templateLines.length > 0) {
      if (/^(?:#{1,4}\s+|[-*+]\s+|\d+[.)]\s+|>\s?|```)/.test(line) || (looksLikeTableRow(line) && isTableSeparator(nextLine))) {
        flushTemplate();
      } else {
        templateLines.push(line);
        continue;
      }
    }

    if (isTemplateStart(line) && (nextLine.trim().length > 0 || /\{\{[^}]+\}\}/.test(line))) {
      flushAll();
      templateLines.push(line);
      continue;
    }

    // Pipe table detection: outer pipes OR inner pipe followed by separator line OR continuing an open table
    if (
      (table.length > 0 && looksLikeTableRow(line)) ||
      (looksLikeTableRow(line) && isTableSeparator(nextLine)) ||
      (/^\s*\|.*\|\s*$/.test(line) && table.length === 0 && nextLine.includes("|"))
    ) {
      flushParagraph();
      flushList();
      flushQuote();
      table.push(line);
      continue;
    }
    flushTable();

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushAll();
      const level = Math.min(4, heading[1].length) + 1;
      out.push(`<h${level}>${renderInlineMarkdown(heading[2], options)}</h${level}>`);
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushAll();
      out.push("<hr />");
      continue;
    }

    const quoteLine = line.match(/^>\s?(.*)$/);
    if (quoteLine) {
      flushParagraph();
      flushList();
      quote.push(quoteLine[1]);
      continue;
    }
    flushQuote();

    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      if (listType === "ol") flushList();
      listType = "ul";
      listItems.push(bullet[1]);
      continue;
    }

    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ordered) {
      flushParagraph();
      if (listType === "ul") flushList();
      listType = "ol";
      listItems.push(ordered[1]);
      continue;
    }

    if (listType) flushList();
    paragraph.push(line.trim());
  }

  if (inCode && codeLines.length > 0) {
    out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushAll();
  return out.join("\n");
}
