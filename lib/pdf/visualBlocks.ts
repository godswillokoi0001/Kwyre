/**
 * Structured, print-perfect visual blocks. A chapter may carry at most one
 * block, expressed as fenced or unfenced JSON inside the markdown. Normalizes
 * common LLM schema variants and strictly strips malformed JSON so raw braces
 * or "kind" keys never leak into the PDF.
 */

export interface BarChartBlock {
  kind: "bar_chart";
  title: string;
  unit: string;
  series: { label: string; value: number }[];
}

export interface StatGridBlock {
  kind: "stat_grid";
  title: string;
  stats: { value: string; label: string }[];
}

export interface ComparisonCardBlock {
  kind: "comparison_card";
  title: string;
  before: { label: string; items: string[] };
  after: { label: string; items: string[] };
}

export interface StepFlowBlock {
  kind: "step_flow";
  title: string;
  steps: { label: string; detail?: string }[];
}

export type VisualBlock =
  | BarChartBlock
  | StatGridBlock
  | ComparisonCardBlock
  | StepFlowBlock;

export const MAX_VISUAL_BLOCKS_PER_CHAPTER = 2;

function clean(value: unknown, max: number): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  const text = value.replace(/\\\$/g, "$").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const sliced = text.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const wordSafe = lastSpace >= Math.floor(max * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${wordSafe.trimEnd()}…`;
}

function escape(value: string): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "string") {
    const cleaned = value.replace(/[$,%\s,]/g, "");
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num < 0 || num > 1_000_000_000) return null;
    return Math.round(num * 100) / 100;
  }
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 1_000_000_000) return null;
  return Math.round(num * 100) / 100;
}

function list(value: unknown, min: number, max: number): unknown[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length < min) return null;
  return value.slice(0, max);
}

function normalizeKind(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const k = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (k === "comparison" || k === "compare" || k === "before_after") return "comparison_card";
  if (k === "stats" || k === "kpi_grid" || k === "metrics") return "stat_grid";
  if (k === "bar" || k === "bars" || k === "chart") return "bar_chart";
  if (k === "steps" || k === "flow" || k === "process") return "step_flow";
  return k;
}

function normalizeComparisonSide(
  raw: unknown,
  fallbackLabel: string,
): { label: string; items: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const side = raw as Record<string, unknown>;
  const rawItems = list(side.items ?? side.points ?? side.bullets, 2, 6);
  if (!rawItems) return null;
  const items = rawItems
    .map((entry) =>
      typeof entry === "string"
        ? clean(entry, 110)
        : entry && typeof entry === "object"
          ? clean(
              (entry as Record<string, unknown>).text ??
                (entry as Record<string, unknown>).label,
              110,
            )
          : "",
    )
    .filter(Boolean);
  if (items.length < 2) return null;
  return {
    label: clean(side.label ?? side.title, 36) || fallbackLabel,
    items,
  };
}

/** Strict validation with normalization of common LLM schema variants. */
export function validateVisualBlock(raw: unknown): VisualBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const current = (record.visual ?? record.block ?? record) as Record<string, unknown>;
  const kind = normalizeKind(current.kind ?? current.type ?? record.kind ?? record.type);
  const title = clean(current.title ?? record.title ?? current.heading ?? current.name, 120);
  if (!kind || !title) return null;

  if (kind === "bar_chart") {
    const rows = list(
      current.series ??
        current.items ??
        current.bars ??
        current.data ??
        record.series ??
        record.items ??
        record.bars ??
        record.data,
      2,
      6,
    );
    if (!rows) return null;
    const series: { label: string; value: number }[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const label = clean(item.label ?? item.name ?? item.category ?? item.title, 48);
      const value = finiteNumber(item.value ?? item.count ?? item.score ?? item.amount);
      if (!label || value === null) return null;
      series.push({ label, value });
    }
    return { kind: "bar_chart", title, unit: clean(current.unit ?? record.unit, 12), series };
  }

  if (kind === "stat_grid") {
    const rows = list(
      current.stats ?? current.items ?? current.metrics ?? record.stats ?? record.items,
      2,
      6,
    );
    if (!rows) return null;
    const stats: { value: string; label: string }[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const value = clean(item.value ?? item.number ?? item.stat ?? item.metric, 28);
      const label = clean(item.label ?? item.note ?? item.title ?? item.description, 160);
      if (!value || !label) return null;
      stats.push({ value, label });
    }
    return { kind: "stat_grid", title, stats };
  }

  if (kind === "comparison_card") {
    const directBefore = normalizeComparisonSide(
      current.before ?? current.left ?? record.before ?? record.left,
      clean(current.left_title ?? record.left_title, 36) || "Before",
    );
    const directAfter = normalizeComparisonSide(
      current.after ?? current.right ?? record.after ?? record.right,
      clean(current.right_title ?? record.right_title, 36) || "After",
    );
    if (directBefore && directAfter) {
      return {
        kind: "comparison_card",
        title,
        before: directBefore,
        after: directAfter,
      };
    }

    const rows = list(current.rows ?? record.rows, 2, 6);
    if (rows) {
      const leftTitle =
        clean(current.left_title ?? record.left_title ?? current.before_label, 36) || "Before";
      const rightTitle =
        clean(current.right_title ?? record.right_title ?? current.after_label, 36) || "After";
      const beforeItems: string[] = [];
      const afterItems: string[] = [];
      for (const row of rows) {
        if (Array.isArray(row) && row.length >= 2) {
          const l = clean(row[0], 110);
          const r = clean(row[1], 110);
          if (l && r) {
            beforeItems.push(l);
            afterItems.push(r);
          }
        } else if (row && typeof row === "object") {
          const r = row as Record<string, unknown>;
          const prefix = clean(r.label ?? r.metric ?? r.topic, 32);
          const leftVal = clean(r.left ?? r.before ?? r.old ?? r.a, 96);
          const rightVal = clean(r.right ?? r.after ?? r.new ?? r.b, 96);
          if (leftVal && rightVal) {
            beforeItems.push(prefix ? `${prefix}: ${leftVal}` : leftVal);
            afterItems.push(prefix ? `${prefix}: ${rightVal}` : rightVal);
          }
        }
      }
      if (beforeItems.length >= 2 && afterItems.length >= 2) {
        return {
          kind: "comparison_card",
          title,
          before: { label: leftTitle, items: beforeItems },
          after: { label: rightTitle, items: afterItems },
        };
      }
    }
    return null;
  }

  if (kind === "step_flow") {
    const rows = list(current.steps ?? current.items ?? record.steps ?? record.items, 2, 6);
    if (!rows) return null;
    const steps: { label: string; detail: string }[] = [];
    for (const row of rows) {
      if (typeof row === "string") {
        const label = clean(row, 120);
        if (label) steps.push({ label, detail: "" });
        continue;
      }
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const label = clean(item.label ?? item.title ?? item.step, 120);
      if (!label) return null;
      steps.push({ label, detail: clean(item.detail ?? item.description ?? item.note, 360) });
    }
    if (steps.length < 2) return null;
    return { kind: "step_flow", title, steps };
  }

  return null;
}

const FENCED_VISUAL =
  /```[ \t]*(?:visual|chart|diagram|data|json-visual|json)?[ \t]*\r?\n([\s\S]*?)```/gi;
const FENCED_SVG = /```[ \t]*(?:svg|html)[ \t]*\r?\n[\s\S]*?```/gi;
const INLINE_SVG = /<svg\b[\s\S]*?<\/svg\s*>/gi;
const SVG_OPEN_TAG = /<\/?svg\b[^>]*>/gi;
const SVG_SELF_CLOSING = /<svg\b[^>]*\/>/gi;

const ORPHAN_LEADIN_LINE =
  /(?:^|\n)[ \t]*(?:below is|here is|the chart below|the table below|see the visual|side-by-side look|below you(?:'ll| will) find)[^\n]{0,140}(?::|\.)?\s*$/i;

function tryParseJsonWithRepair(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^\s*(?:visual|json)\s*\r?\n/i, "")
    .trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const repaired = trimmed
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(repaired);
    } catch {
      return null;
    }
  }
}

/** Finds balanced `{ ... }` objects that look like visual blocks (contain "kind" or "type"). */
function extractUnfencedVisualBlocks(input: string): {
  text: string;
  blocks: VisualBlock[];
  hadMalformed: boolean;
} {
  const blocks: VisualBlock[] = [];
  let hadMalformed = false;
  let out = "";
  let i = 0;

  while (i < input.length) {
    const rest = input.slice(i);
    const labelMatch = rest.match(/^(?:^|\n)[ \t]*(?:visual|json)[ \t]*\r?\n(?=[ \t]*\{)/i);
    const braceStart =
      labelMatch !== null
        ? i + labelMatch[0].length
        : rest.match(/^[ \t]*\{/) && (i === 0 || input[i - 1] === "\n")
          ? i + rest.indexOf("{")
          : -1;

    if (braceStart >= 0) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      let end = -1;
      for (let j = braceStart; j < input.length; j += 1) {
        const ch = input[j];
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') inString = false;
          continue;
        }
        if (ch === '"') inString = true;
        else if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            end = j + 1;
            break;
          }
        }
      }

      if (end > braceStart) {
        const candidate = input.slice(braceStart, end);
        if (/"(?:kind|type|visual)"\s*:/.test(candidate)) {
          const parsed = tryParseJsonWithRepair(candidate);
          const valid = validateVisualBlock(parsed);
          if (valid) {
            blocks.push(valid);
          } else {
            hadMalformed = true;
            out = out.replace(ORPHAN_LEADIN_LINE, "");
          }
          i = end;
          continue;
        }
      } else if (/"(?:kind|type|visual)"\s*:/.test(input.slice(braceStart))) {
        // Truncated/unclosed JSON visual block at EOF: strip it completely.
        hadMalformed = true;
        out = out.replace(ORPHAN_LEADIN_LINE, "");
        break;
      }
    }

    out += input[i];
    i += 1;
  }

  return { text: out, blocks, hadMalformed };
}

/** Removes every raw SVG: chapters never print model-drawn vector clutter. */
export function stripInlineSvg(markdown: string): string {
  return (markdown ?? "")
    .replace(INLINE_SVG, "")
    .replace(SVG_SELF_CLOSING, "")
    .replace(SVG_OPEN_TAG, "")
    .replace(FENCED_SVG, "");
}

/**
 * Pulls validated visual blocks out of the chapter markdown and strips the
 * fences, unfenced visual JSON, malformed blocks (plus orphan lead-ins),
 * and any raw SVG. At most one block survives per chapter.
 */
export function extractVisualBlocks(markdown: string): {
  markdown: string;
  blocks: VisualBlock[];
} {
  const blocks: VisualBlock[] = [];
  const source = markdown ?? "";

  // 1. Replace fenced visual/json blocks (leave non-visual code fences untouched).
  let withoutFences = "";
  let lastIndex = 0;
  for (const match of source.matchAll(FENCED_VISUAL)) {
    const start = match.index ?? 0;
    const full = match[0];
    const body = match[1] ?? "";
    const tag = full.slice(3, full.indexOf("\n")).trim().toLowerCase();
    const looksVisual =
      tag === "visual" ||
      tag === "chart" ||
      tag === "diagram" ||
      tag === "data" ||
      tag === "json-visual" ||
      /"(?:kind|type|visual)"\s*:/.test(body);

    if (!looksVisual) {
      withoutFences += source.slice(lastIndex, start + full.length);
      lastIndex = start + full.length;
      continue;
    }

    let prefix = source.slice(lastIndex, start);
    const parsed = tryParseJsonWithRepair(body);
    const block = validateVisualBlock(parsed);
    if (block) {
      if (blocks.length < MAX_VISUAL_BLOCKS_PER_CHAPTER) blocks.push(block);
    } else {
      prefix = prefix.replace(ORPHAN_LEADIN_LINE, "");
    }
    withoutFences += prefix;
    lastIndex = start + full.length;
  }
  withoutFences += source.slice(lastIndex);

  // 2. Also strip/parse unfenced `visual\n{ ... }` or bare `{ "kind": ... }` blocks.
  const unfenced = extractUnfencedVisualBlocks(withoutFences);
  for (const block of unfenced.blocks) {
    if (blocks.length < MAX_VISUAL_BLOCKS_PER_CHAPTER) blocks.push(block);
  }

  // 3. Final safety sweep: remove any leftover orphan `visual` marker or raw visual JSON line.
  const cleaned = stripInlineSvg(unfenced.text)
    .replace(/^[ \t]*visual[ \t]*$/gim, "")
    .replace(/^[ \t]*\{[^\n]*"(?:kind|type)"\s*:[^\n]*$/gim, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { markdown: cleaned, blocks };
}

/**
 * Replaces (or adds) the single structured block at the end of the chapter.
 */
export function upsertVisualBlock(markdown: string, block: VisualBlock): string {
  const prose = extractVisualBlocks(markdown).markdown.trimEnd();
  const fence = `\`\`\`visual\n${JSON.stringify({ visual: block }, null, 2)}\n\`\`\``;
  return prose ? `${prose}\n\n${fence}\n` : `${fence}\n`;
}

/** Removes the chapter's chart/diagram fence and any raw SVG, keeping prose. */
export function removeVisualBlocks(markdown: string): string {
  return extractVisualBlocks(markdown).markdown;
}

function barChart(block: BarChartBlock): string {
  const max = Math.max(...block.series.map((item) => item.value), 1);
  const rows = block.series
    .map((item) => {
      const width = Math.max(4, Math.round((item.value / max) * 100));
      const value = `${item.value}${block.unit ? escape(block.unit) : ""}`;
      return `<div class="vb-row">
        <span class="vb-label">${escape(item.label)}</span>
        <span class="vb-track"><span class="vb-fill" style="width:${width}%"></span></span>
        <span class="vb-value">${escape(value)}</span>
      </div>`;
    })
    .join("");
  return `<div class="vb-body vb-chart">${rows}</div>`;
}

function statGrid(block: StatGridBlock): string {
  return `<div class="vb-body vb-stats">${block.stats
    .map(
      (item) => `<div class="vb-stat">
        <span class="vb-stat-value">${escape(item.value)}</span>
        <span class="vb-stat-label">${escape(item.label)}</span>
      </div>`,
    )
    .join("")}</div>`;
}

function comparisonCard(block: ComparisonCardBlock): string {
  const column = (side: { label: string; items: string[] }, variant: string) =>
    `<div class="vb-col vb-col-${variant}">
      <p class="vb-col-label">${escape(side.label)}</p>
      <ul>${side.items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>
    </div>`;
  return `<div class="vb-body vb-compare">
    ${column(block.before, "before")}
    ${column(block.after, "after")}
  </div>`;
}

function stepFlow(block: StepFlowBlock): string {
  return `<ol class="vb-body vb-flow">${block.steps
    .map(
      (step, index) => `<li>
        <span class="vb-step-num">${String(index + 1).padStart(2, "0")}</span>
        <span class="vb-step-copy">
          <strong>${escape(step.label)}</strong>
          ${step.detail ? `<span>${escape(step.detail)}</span>` : ""}
        </span>
      </li>`,
    )
    .join("")}</ol>`;
}

export function renderVisualBlock(block: VisualBlock): string {
  const body =
    block.kind === "bar_chart"
      ? barChart(block)
      : block.kind === "stat_grid"
        ? statGrid(block)
        : block.kind === "comparison_card"
          ? comparisonCard(block)
          : stepFlow(block);
  return `<figure class="vb vb-${block.kind}">
    <figcaption class="vb-title">${escape(block.title)}</figcaption>
    ${body}
  </figure>`;
}

/** Print-perfect HTML/CSS visuals; one block per chapter by default. */
export function renderVisualBlocks(blocks: VisualBlock[], max = MAX_VISUAL_BLOCKS_PER_CHAPTER): string {
  return blocks
    .slice(0, Math.max(0, max))
    .map((block) => renderVisualBlock(block))
    .join("\n");
}
