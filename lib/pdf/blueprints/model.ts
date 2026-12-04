import type { ArtPalette } from "@/lib/types";
import { cut, clean, publicCopy } from "./shared";
import type { BlueprintBook, BlueprintFonts, BlueprintOutcome, BlueprintTocEntry } from "./types";

export interface BookChapterSource {
  chapterIndex: number;
  title: string;
  summary: string;
  readMinutes: number;
}

export interface BookModelInput {
  title: string;
  subtitle: string;
  authorName?: string | null;
  eyebrow: string;
  niche: string;
  targetBuyer: string;
  corePromise: string;
  year: number;
  totalWords: number;
  coverImageUrl: string;
  palette: ArtPalette;
  fonts: BlueprintFonts;
  chapters: BookChapterSource[];
}

function chapterTitleList(chapters: BlueprintTocEntry[], limit: number): string {
  return chapters
    .slice(0, limit)
    .map((chapter) => `“${cut(chapter.title, 62)}”`)
    .join(", ");
}

/**
 * Page-two front matter is written from this book's real chapters: a two
 * paragraph editor's note plus three reader outcomes. Nothing is hardcoded.
 */
export function buildEditorNote(input: BookModelInput): string[] {
  const chapters = input.chapters;
  const first = chapters[0];
  const last = chapters[chapters.length - 1];
  const middle = chapters[Math.min(1, Math.max(0, chapters.length - 1))];
  const audience = cut(publicCopy(input.targetBuyer || input.niche || input.title), 84);
  const promise = cut(publicCopy(input.corePromise || input.subtitle), 108);

  const opening = first
    ? `This edition was written for ${audience || "operators who need the work finished"}. It opens on ${cut(
        first.title,
        76,
      )}${middle && middle !== first ? `, moves into ${cut(middle.title, 68)}` : ""}${
        last && last !== first ? `, and closes on ${cut(last.title, 68)}` : ""
      }.`
    : `This edition was written for ${audience || "operators who need the work finished"}.`;

  const wordCount = input.totalWords > 0 ? `, ${input.totalWords.toLocaleString("en-US")} words` : "";
  const second = `Read it in order. Each chapter isolates a single mechanism and ends with the checklists that make it real${
    promise ? `, all pointed at one outcome: ${promise}` : ""
  }. ${chapters.length} chapter${chapters.length === 1 ? "" : "s"}${wordCount}.`;

  return [opening, second];
}

export function buildOutcomes(input: BookModelInput): BlueprintOutcome[] {
  const chapters = input.chapters;
  const picks: BlueprintTocEntry[] = [];
  const push = (chapter?: BlueprintTocEntry) => {
    if (!chapter) return;
    if (picks.some((item) => item.chapterIndex === chapter.chapterIndex)) return;
    picks.push(chapter);
  };

  push(chapters[0]);
  push(chapters[Math.floor((chapters.length - 1) / 2)]);
  push(chapters[chapters.length - 1]);
  for (const chapter of chapters) {
    if (picks.length >= 3) break;
    push(chapter);
  }

  const outcomes = picks.map((chapter) => ({
    label: cut(chapter.title.replace(/^chapter\s+\d+\s*[:.\-–]?\s*/i, ""), 44),
    detail: cut(publicCopy(chapter.summary), 126),
  }));

  const fallbackDetail = cut(publicCopy(input.corePromise || input.subtitle || input.title), 126);
  const fallbackLabels = [
    cut(publicCopy(input.niche || input.title), 44),
    cut(publicCopy(input.subtitle || input.corePromise), 44),
    "Put the work into practice",
  ];

  for (const label of fallbackLabels) {
    if (outcomes.length >= 3) break;
    outcomes.push({ label, detail: fallbackDetail });
  }

  return outcomes.slice(0, 3).map((outcome) => ({
    label: outcome.label || cut(input.title, 44),
    detail: outcome.detail || fallbackDetail,
  }));
}

export function buildBookModel(input: BookModelInput): BlueprintBook {
  const chapters: BlueprintTocEntry[] = input.chapters
    .map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: cut(clean(chapter.title) || "Untitled chapter", 96),
      summary: cut(publicCopy(chapter.summary), 150),
      readMinutes: Math.max(1, Math.round(chapter.readMinutes)),
    }))
    .sort((a, b) => a.chapterIndex - b.chapterIndex);

  const base: BookModelInput = {
    ...input,
    title: clean(input.title) || "Untitled Edition",
    subtitle: clean(input.subtitle),
    eyebrow: cut(publicCopy(input.eyebrow), 52) || "EDITION",
    niche: clean(input.niche),
    targetBuyer: clean(input.targetBuyer),
    corePromise: clean(input.corePromise),
    chapters,
  };

  return {
    title: base.title,
    subtitle: base.subtitle,
    authorName: clean(base.authorName ?? ""),
    eyebrow: base.eyebrow,
    niche: base.niche,
    targetBuyer: base.targetBuyer,
    corePromise: base.corePromise,
    year: base.year,
    chapterCount: Math.max(chapters.length, 0),
    totalWords: Math.max(0, Math.round(base.totalWords)),
    coverImageUrl: base.coverImageUrl,
    palette: base.palette,
    fonts: base.fonts,
    chapters,
    editorNote: buildEditorNote(base),
    outcomes: buildOutcomes(base),
    thesis: cut(
      publicCopy(base.corePromise || base.subtitle || chapters[0]?.summary || base.title),
      190,
    ),
  };
}

export { chapterTitleList };
