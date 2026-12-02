import type { EbookChapter } from "@/lib/types";
import type { VisualBlock } from "@/lib/pdf/visualBlocks";
import { truncate } from "@/lib/text";

export type VisualBlockType = VisualBlock["kind"];

export const VISUAL_BLOCK_TYPES: { id: VisualBlockType; label: string }[] = [
  { id: "bar_chart", label: "Bar Chart" },
  { id: "stat_grid", label: "Stat Grid" },
  { id: "comparison_card", label: "Before vs. After" },
  { id: "step_flow", label: "Step Flow" },
];

export function isVisualBlockType(value: unknown): value is VisualBlockType {
  return (
    typeof value === "string" &&
    VISUAL_BLOCK_TYPES.some((type) => type.id === value)
  );
}

export function visualBlockLabel(kind: VisualBlockType | null | undefined): string {
  return VISUAL_BLOCK_TYPES.find((type) => type.id === kind)?.label ?? "No chart";
}

interface ChapterMaterial {
  chapterIndex?: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  actionChecklist: string[];
}

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return truncate(value.replace(/\s+/g, " ").trim(), max);
}

function pointsOf(chapter: ChapterMaterial): string[] {
  const bullets = [...chapter.keyTakeaways, ...chapter.actionChecklist]
    .map((item) => clean(item, 120))
    .filter(Boolean);
  if (bullets.length >= 2) return bullets;

  const sentences = `${chapter.summary} ${chapter.contentMarkdown}`
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`]/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((item) => clean(item, 120))
    .filter((item) => item.length >= 16);
  return [...bullets, ...sentences];
}

interface NumericPoint {
  label: string;
  value: number;
  display: string;
}

/**
 * Pulls number-bearing statements out of the chapter prose. A chart is only
 * built when at least two real numbers exist; nothing here invents data.
 */
function numericPointsOf(chapter: ChapterMaterial): NumericPoint[] {
  const source = `${chapter.summary}\n${chapter.contentMarkdown}\n${chapter.keyTakeaways.join(
    "\n",
  )}`;
  const pattern =
    /([A-Za-z][A-Za-z0-9'’&()/-]*(?:\s+[A-Za-z0-9'’&()/-]+){0,4})\s*(?::|—|–|-|=|\s)\s*\$?(\d{1,7}(?:[.,]\d{1,2})?)\s*(%|percent|days?|weeks?|hours?|months?|years?|k)?/g;
  const seen = new Set<string>();
  const out: NumericPoint[] = [];
  for (const match of source.matchAll(pattern)) {
    const label = clean(match[1], 34);
    const raw = match[2].replace(/,/g, "");
    const value = Number(raw);
    if (!label || label.length < 3) continue;
    if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const unit = (match[3] ?? "").toLowerCase();
    const suffix =
      unit === "%" || unit === "percent" ? "%" : unit === "k" ? "k" : unit ? ` ${unit}` : "";
    out.push({ label, value: Math.round(value * 100) / 100, display: `${raw}${suffix}` });
    if (out.length >= 6) break;
  }
  return out;
}

function stepFlowOf(chapter: ChapterMaterial): VisualBlock | null {
  const points = pointsOf(chapter).slice(0, 5);
  if (points.length < 2) return null;
  return {
    kind: "step_flow",
    title: clean(chapter.title, 120) || "Step by step",
    steps: points.map((point) => ({
      label: truncate(point, 60),
      detail: point.length > 60 ? truncate(point, 120) : "",
    })),
  };
}

function barChartOf(chapter: ChapterMaterial): VisualBlock | null {
  const points = numericPointsOf(chapter).slice(0, 5);
  if (points.length < 2) return null;
  const percentOnly = points.every((point) => point.display.endsWith("%"));
  return {
    kind: "bar_chart",
    title: clean(chapter.title, 120) || "By the numbers",
    unit: percentOnly ? "%" : "",
    series: percentOnly
      ? points.map((point) => ({ label: point.label, value: point.value }))
      : points.map((point) => ({ label: point.label, value: point.value })),
  };
}

function statGridOf(chapter: ChapterMaterial): VisualBlock | null {
  const points = numericPointsOf(chapter).slice(0, 4);
  if (points.length < 2) return null;
  return {
    kind: "stat_grid",
    title: clean(chapter.title, 120) || "Key numbers",
    stats: points.map((point) => ({ value: truncate(point.display, 24), label: point.label })),
  };
}

function comparisonCardOf(chapter: ChapterMaterial): VisualBlock | null {
  const points = pointsOf(chapter).slice(0, 8);
  if (points.length < 4) return null;
  const half = Math.ceil(points.length / 2);
  return {
    kind: "comparison_card",
    title: truncate(`${clean(chapter.title, 90) || "The shift"} — before vs. after`, 120),
    before: {
      label: "Before",
      items: points.slice(0, half).slice(0, 4).map((point) => truncate(point, 90)),
    },
    after: {
      label: "After",
      items: points.slice(half).slice(0, 4).map((point) => truncate(point, 90)),
    },
  };
}

/**
 * Regenerates one chapter's chart from its own takeaways, checklist, and prose.
 * If the requested type has no real data (a bar chart with no numbers), it
 * falls back to a step flow and says so instead of drawing invented figures.
 */
export function buildChapterVisualBlock(
  chapter: EbookChapter | ChapterMaterial,
  requested: VisualBlockType,
): { block: VisualBlock; note?: string } | null {
  const material: ChapterMaterial = {
    title: chapter.title,
    summary: chapter.summary,
    contentMarkdown: chapter.contentMarkdown,
    keyTakeaways: chapter.keyTakeaways,
    actionChecklist: chapter.actionChecklist,
  };

  const candidate =
    requested === "bar_chart"
      ? barChartOf(material)
      : requested === "stat_grid"
        ? statGridOf(material)
        : requested === "comparison_card"
          ? comparisonCardOf(material)
          : stepFlowOf(material);
  if (candidate) return { block: candidate };

  if (requested !== "step_flow") {
    const fallback = stepFlowOf(material);
    if (fallback) {
      return {
        block: fallback,
        note: `${visualBlockLabel(requested)} needs at least two real data points in this chapter, so a step flow was used instead.`,
      };
    }
  }
  return null;
}
