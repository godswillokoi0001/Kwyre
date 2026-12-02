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
  if (/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(clean)) {
    return clean;
  }
  if (/^https?:\/\//i.test(clean)) return sanitizeHref(clean);
  return "";
}

const LINK_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function renderInlineMarkdown(raw: string): string {
  if (!raw) return "";
  const links: string[] = [];
  const withPlaceholders = raw.replace(LINK_PATTERN, (_match, label: string, url: string) => {
    const href = sanitizeHref(url);
    if (!href) return label;
    links.push(
      `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        label,
      )}</a>`,
    );
    return `\u0000L${links.length - 1}\u0000`;
  });

  let text = escapeHtml(withPlaceholders);
  text = text.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/\u0000L(\d+)\u0000/g, (_match, index: string) => links[Number(index)] ?? "");
  return text;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-");
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** Small, safe markdown renderer for chapter bodies (no raw HTML passthrough). */
export function markdownToHtml(markdown: string): string {
  const lines = (markdown ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let paragraph: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];
  let table: string[] = [];
  let quote: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    out.push(`<p>${renderInlineMarkdown(paragraph.join(" "))}</p>`);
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
            return `<li class="task">${checked ? "☑" : "☐"} ${renderInlineMarkdown(task[2])}</li>`;
          }
          return `<li>${renderInlineMarkdown(item)}</li>`;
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
    out.push(
      `<div class="table-wrap"><table><thead><tr>${header
        .map((cell) => `<th>${renderInlineMarkdown(cell)}</th>`)
        .join("")}</tr></thead><tbody>${body
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${renderInlineMarkdown(cell)}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody></table></div>`,
    );
  };
  const flushQuote = () => {
    if (quote.length === 0) return;
    out.push(`<blockquote>${renderInlineMarkdown(quote.join(" "))}</blockquote>`);
    quote = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushTable();
    flushQuote();
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCode = false;
      } else {
        flushAll();
        inCode = true;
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

    if (/^\s*\|.*\|\s*$/.test(line)) {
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
      out.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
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
