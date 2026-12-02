import { truncate } from "@/lib/text";

export interface ConsistencyChapter {
  chapterIndex: number;
  title: string;
  contentMarkdown: string;
}

export interface TrackerSourceChapter {
  chapterIndex: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  actionChecklist: string[];
}

export interface TrackerMilestone {
  day: number;
  milestone: string;
  target: string;
}

const FENCED_ANY = /```[\s\S]*?```/g;

type PlaceholderReplacement = string | ((match: string, inner: string) => string);

const PLACEHOLDER_MAP: [RegExp, PlaceholderReplacement][] = [
  [/\[INSERT\s+SNIPPET\]/gi, "*relevant snippet*"],
  [/\[INSERT\s+OFFER\]/gi, "*your specific offer*"],
  [/\[INSERT\s+LINK\]/gi, "*your link*"],
  [/\[INSERT\s+URL\]/gi, "*your link*"],
  [/\[INSERT\s+NAME\]/gi, "*recipient name*"],
  [/\[INSERT\s+COMPANY\]/gi, "*company name*"],
  [/\[YOUR\s+NAME\]/gi, "*your name*"],
  [/\[YOUR\s+OFFER\]/gi, "*your offer*"],
  [/\[INSERT\s+([^\]]+)\]/gi, (_m: string, inner: string) => `*${inner.trim().toLowerCase()}*`],
  [/\[ADD\s+([^\]]+)\]/gi, (_m: string, inner: string) => `*${inner.trim().toLowerCase()}*`],
  [/\[YOUR\s+([^\]]+)\]/gi, (_m: string, inner: string) => `*your ${inner.trim().toLowerCase()}*`],
  [/<INSERT\s+([^>]+)>/gi, (_m: string, inner: string) => `*${inner.trim().toLowerCase()}*`],
];

const NON_STOP_REPEATS_KEEP = new Set(["had", "that", "can", "will"]);

function sanitizeProseSegment(text: string): string {
  let out = text;

  // 1. Unescape escaped dollar signs: \$250 -> $250, \$3,200 -> $3,200
  out = out.replace(/\\\$/g, "$");

  // 2. Unescape common LaTeX punctuation/symbols
  out = out
    .replace(/\\%/g, "%")
    .replace(/\\times\b/g, "×")
    .replace(/\\div\b/g, "÷")
    .replace(/\\approx\b/g, "≈")
    .replace(/\\le\b/g, "≤")
    .replace(/\\ge\b/g, "≥")
    .replace(/\\(?:rightarrow|to)\b/g, "→");

  // 3. Strip stray inline LaTeX math delimiters:
  //    - \( ... \) and \[ ... \]
  out = out.replace(/\\\(([^)\n]{1,60})\\\)/g, "$1");
  out = out.replace(/\\\[([^\]\n]{1,80})\\\]/g, "$1");
  //    - $$...$$ display math wrappers
  out = out.replace(/\$\$([^$\n]{1,80})\$\$/g, "$1");
  //    - $2=$ -> 2 =, $2 = 2$ -> 2 = 2
  out = out.replace(/\$(\d[\d.,]*\s*=)\$/g, (_m, inner: string) =>
    inner.replace(/(\d)=$/, "$1 ="),
  );
  out = out.replace(
    /\$(\d[\d.,]*\s*[=<>+\-×÷*/]\s*[A-Za-z0-9.,%]+)\$/g,
    "$1",
  );
  //    - $A/B$, $CTR$, $x$, $n = 5$, $a + b$ (starts with a letter or contains / or = or ^ or _)
  out = out.replace(/\$([A-Za-z][A-Za-z0-9/+*\-_=<>\s.]{0,36})\$(?!\d)/g, "$1");
  out = out.replace(/\$(\d[\d.,]*%)\$/g, "$1");

  // 4. Clean leaked uppercase prompt placeholders ([INSERT SNIPPET], [INSERT OFFER], etc.)
  for (const [pattern, replacement] of PLACEHOLDER_MAP) {
    out =
      typeof replacement === "string"
        ? out.replace(pattern, replacement)
        : out.replace(pattern, replacement);
  }

  // 5. Fix doubled-word glitches: "SaaS SaaS-tools" -> "SaaS-tools", "the the" -> "the"
  out = out.replace(/\b([A-Za-z0-9]{2,})\s+\1-([A-Za-z0-9-]+)/gi, "$1-$2");
  out = out.replace(/\b([A-Za-z]{2,})\s+\1\b/gi, (match, word: string) => {
    if (NON_STOP_REPEATS_KEEP.has(word.toLowerCase())) return match;
    return word;
  });

  // 6. Remove malformed single braces in prose while keeping intentional {{merge_tags}}
  const mergeTags: string[] = [];
  out = out.replace(/\{\{([A-Za-z0-9_ .-]{1,40})\}\}/g, (match) => {
    mergeTags.push(match);
    return `\u0000MT${mergeTags.length - 1}\u0000`;
  });
  // Only strip stray braces on non-JSON prose lines
  out = out
    .split("\n")
    .map((line) => {
      if (/^\s*[{}\[\]]/.test(line) || /"(?:kind|type)"\s*:/.test(line)) return line;
      return line.replace(/[{}]/g, "");
    })
    .join("\n");
  out = out.replace(/\u0000MT(\d+)\u0000/g, (_m, idx: string) => mergeTags[Number(idx)] ?? "");

  // 7. Tidy multiple spaces created by cleanup without disturbing newlines/tables
  out = out.replace(/([^\S\r\n]{2,})/g, " ");

  return out;
}

/**
 * Deterministically cleans escaped dollar signs, stray LaTeX delimiters,
 * doubled words, stray braces, and leaked prompt placeholders in prose while
 * leaving fenced code/visual JSON blocks intact.
 */
export function sanitizeChapterProse(markdown: string): string {
  const input = markdown ?? "";
  if (!input.trim()) return "";

  const parts: string[] = [];
  let lastIndex = 0;
  for (const match of input.matchAll(FENCED_ANY)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push(sanitizeProseSegment(input.slice(lastIndex, start)));
    }
    parts.push(match[0]);
    lastIndex = start + match[0].length;
  }
  if (lastIndex < input.length) {
    parts.push(sanitizeProseSegment(input.slice(lastIndex)));
  }

  return parts
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Builds a compact Book Consistency Sheet from Chapters 1-4 (and any earlier
 * written chapters) so later chapters never contradict earlier scoring rules,
 * timing cadences, price thresholds, or core tool names.
 */
export function buildBookConsistencySheet(chapters: ConsistencyChapter[]): string {
  const early = [...chapters]
    .filter((ch) => ch.contentMarkdown.trim().length > 0)
    .sort((a, b) => a.chapterIndex - b.chapterIndex)
    .slice(0, 4);
  if (early.length === 0) return "";

  const combined = early.map((ch) => ch.contentMarkdown).join("\n");

  const rules: string[] = [];
  for (const match of combined.matchAll(
    /([^.\n]{8,110}\b(?:score|points?|tier|threshold|cadence|every\s+\d+|within\s+\d+\s+(?:hours?|days?|weeks?)|rule|minimum|maximum)\b[^.\n]{0,90}\.)/gi,
  )) {
    const line = match[1].replace(/[#>*_`]/g, "").replace(/\s+/g, " ").trim();
    if (line.length >= 20 && !rules.some((r) => r.toLowerCase() === line.toLowerCase())) {
      rules.push(truncate(line, 130));
    }
    if (rules.length >= 5) break;
  }

  const tools = new Set<string>();
  for (const match of combined.matchAll(
    /\*\*([A-Z][A-Za-z0-9.+-]{2,24}(?:\s+[A-Z][A-Za-z0-9.+-]{2,18})?)\*\*/g,
  )) {
    const candidate = match[1].trim();
    if (candidate.length >= 3 && candidate.length <= 32) tools.add(candidate);
    if (tools.size >= 8) break;
  }

  const sections: string[] = [];
  if (rules.length > 0) {
    sections.push(`Canonical rules & timings from Chapters 1–4:\n- ${rules.join("\n- ")}`);
  }
  if (tools.size > 0) {
    sections.push(`Canonical terms/tools already introduced: ${[...tools].join(", ")}`);
  }
  return truncate(sections.join("\n"), 750);
}

const DEFAULT_DAY_STEPS: { milestone: string; target: string }[] = [
  { milestone: "Audit current baseline & define one target outcome", target: "Baseline logged" },
  { milestone: "Set up your core workspace and tracking sheet", target: "1 workspace ready" },
  { milestone: "Draft your primary offer or core workflow", target: "Draft completed" },
  { milestone: "Prepare 3 real-world templates or outreach scripts", target: "3 templates ready" },
  { milestone: "Verify pricing, margin floor, and delivery scope", target: "Floor locked" },
  { milestone: "Launch first controlled outreach or test batch", target: "First 5 sent" },
  { milestone: "Review Day 1–6 metrics and fix the top bottleneck", target: "1 bottleneck fixed" },
  { milestone: "Refine messaging from real feedback and objections", target: "Copy updated" },
  { milestone: "Run second outreach/execution wave with tighter filter", target: "10 qualified touches" },
  { milestone: "Follow up on open threads within 48 hours", target: "100% follow-up" },
  { milestone: "Document repeatable steps into a standard checklist", target: "SOP saved" },
  { milestone: "Test one higher-leverage channel or bundle option", target: "1 experiment live" },
  { milestone: "Audit conversion rate and prune low-yield steps", target: "Waste cut" },
  { milestone: "Lock your weekly recurring cadence for the next 30 days", target: "30-day schedule set" },
];

/**
 * Populates a 14-row structured execution table from the book's actual
 * checklists and chapter action items rather than empty dashed lines.
 */
export function buildTrackerMilestones(chapters: TrackerSourceChapter[]): TrackerMilestone[] {
  const ordered = [...chapters].sort((a, b) => a.chapterIndex - b.chapterIndex);

  // 1. Prefer explicit "Day 1".."Day 14" lines if present in the chapters (especially the final chapter).
  const byDay = new Map<number, TrackerMilestone>();
  for (const chapter of [...ordered].reverse()) {
    const lines = `${chapter.contentMarkdown}\n${chapter.actionChecklist.join("\n")}`.split(/\r?\n/);
    for (const raw of lines) {
      const match = raw.match(/^\s*(?:[-*+]|\d+[.)]|\|)?\s*\*{0,2}Day\s*(\d{1,2})\*{0,2}\s*[:\-–|]\s*(.+)$/i);
      if (!match) continue;
      const day = Number(match[1]);
      if (day < 1 || day > 14 || byDay.has(day)) continue;
      const body = match[2].replace(/\|/g, " — ").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
      if (body.length >= 8) {
        byDay.set(day, {
          day,
          milestone: truncate(body, 96),
          target: `Ch. ${String(chapter.chapterIndex).padStart(2, "0")}`,
        });
      }
    }
  }

  // 2. Collect concrete checklist steps from every chapter as fallback pool.
  const pool: { milestone: string; target: string }[] = [];
  for (const chapter of ordered) {
    for (const step of chapter.actionChecklist ?? []) {
      const clean = step.replace(/\s+/g, " ").trim();
      if (clean.length >= 8) {
        pool.push({
          milestone: truncate(clean, 96),
          target: `Ch. ${String(chapter.chapterIndex).padStart(2, "0")} · ${truncate(chapter.title, 26)}`,
        });
      }
    }
  }
  if (pool.length < 14) {
    for (const chapter of ordered) {
      for (const takeaway of chapter.keyTakeaways ?? []) {
        const clean = takeaway.replace(/\s+/g, " ").trim();
        if (clean.length >= 8) {
          pool.push({
            milestone: truncate(`Apply: ${clean}`, 96),
            target: `Ch. ${String(chapter.chapterIndex).padStart(2, "0")}`,
          });
        }
      }
    }
  }

  return Array.from({ length: 14 }, (_, idx) => {
    const day = idx + 1;
    const explicit = byDay.get(day);
    if (explicit) return explicit;
    const fromBook = pool[idx];
    if (fromBook) return { day, ...fromBook };
    const fallback = DEFAULT_DAY_STEPS[idx];
    return { day, ...fallback };
  });
}
