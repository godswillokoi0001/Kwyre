/**
 * Structured, print-perfect visual blocks. A chapter may carry at most one
 * block, expressed as fenced JSON inside the markdown. Nothing here ever asks a
 * model for freehand SVG: the HTML/CSS renderer owns the layout.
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

export const MAX_VISUAL_BLOCKS_PER_CHAPTER = 1;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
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
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 1_000_000_000) return null;
  return Math.round(num * 100) / 100;
}

function list(value: unknown, min: number, max: number): unknown[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length < min || value.length > max) return null;
  return value;
}

/** Strict validation: a malformed block is dropped, never half-rendered. */
export function validateVisualBlock(raw: unknown): VisualBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const current = (record.visual ?? record) as Record<string, unknown>;
  const kind = typeof current.kind === "string" ? current.kind : record.kind;
  const title = clean(current.title ?? record.title, 120);
  if (!title) return null;

  if (kind === "bar_chart") {
    const rows = list(current.series ?? record.series, 2, 6);
    if (!rows) return null;
    const series: { label: string; value: number }[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const label = clean(item.label, 40);
      const value = finiteNumber(item.value);
      if (!label || value === null) return null;
      series.push({ label, value });
    }
    return { kind: "bar_chart", title, unit: clean(current.unit ?? record.unit, 12), series };
  }

  if (kind === "stat_grid") {
    const rows = list(current.stats ?? record.stats, 2, 4);
    if (!rows) return null;
    const stats: { value: string; label: string }[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const value = clean(item.value, 24);
      const label = clean(item.label, 60);
      if (!value || !label) return null;
      stats.push({ value, label });
    }
    return { kind: "stat_grid", title, stats };
  }

  if (kind === "comparison_card") {
    const before = (current.before ?? record.before) as Record<string, unknown> | undefined;
    const after = (current.after ?? record.after) as Record<string, unknown> | undefined;
    const beforeItems = list(before?.items, 2, 4);
    const afterItems = list(after?.items, 2, 4);
    if (!beforeItems || !afterItems) return null;
    const items = (values: unknown[]): string[] | null => {
      const out: string[] = [];
      for (const value of values) {
        const text = clean(value, 90);
        if (!text) return null;
        out.push(text);
      }
      return out;
    };
    const beforeList = items(beforeItems);
    const afterList = items(afterItems);
    if (!beforeList || !afterList) return null;
    return {
      kind: "comparison_card",
      title,
      before: { label: clean(before?.label, 32) || "Before", items: beforeList },
      after: { label: clean(after?.label, 32) || "After", items: afterList },
    };
  }

  if (kind === "step_flow") {
    const rows = list(current.steps ?? record.steps, 2, 5);
    if (!rows) return null;
    const steps: { label: string; detail: string }[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") return null;
      const item = row as Record<string, unknown>;
      const label = clean(item.label, 60);
      if (!label) return null;
      steps.push({ label, detail: clean(item.detail, 120) });
    }
    return { kind: "step_flow", title, steps };
  }

  return null;
}

const FENCED_VISUAL = /```[ \t]*(?:visual|chart|diagram|data|json-visual)[ \t]*\r?\n([\s\S]*?)```/gi;
const FENCED_SVG = /```[ \t]*(?:svg|html)[ \t]*\r?\n[\s\S]*?```/gi;
const INLINE_SVG = /<svg\b[\s\S]*?<\/svg\s*>/gi;
const SVG_OPEN_TAG = /<\/?svg\b[^>]*>/gi;
const SVG_SELF_CLOSING = /<svg\b[^>]*\/>/gi;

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
 * fences plus any raw SVG. At most one block survives per chapter.
 */
export function extractVisualBlocks(markdown: string): {
  markdown: string;
  blocks: VisualBlock[];
} {
  const blocks: VisualBlock[] = [];
  const withoutFences = (markdown ?? "").replace(FENCED_VISUAL, (_match, body: string) => {
    if (blocks.length >= MAX_VISUAL_BLOCKS_PER_CHAPTER) return "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return "";
    }
    const block = validateVisualBlock(parsed);
    if (block) blocks.push(block);
    return "";
  });

  const cleaned = stripInlineSvg(withoutFences)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { markdown: cleaned, blocks };
}

/**
 * Replaces (or adds) the single structured block at the end of the chapter.
 * Existing fences and raw SVG are stripped first, so the chapter never carries
 * two competing visuals.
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
