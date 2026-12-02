import type { ResearchIdea } from "@/lib/types";
import { truncate } from "@/lib/text";

export const TITLE_FORMULAS = [
  "Category-of-One Bestseller",
  "Value-Equation Killer",
  "Pattern-Interrupt / Contrarian Hook",
  "Ultra-Specific Odd-Number Playbook",
  "Zero-Pain Transformation",
] as const;

export type TitleFormula = (typeof TITLE_FORMULAS)[number];

export interface TitleScores {
  curiosity: number;
  buyDesire: number;
  specificity: number;
}

export interface TitleCandidate {
  title: string;
  subtitle: string;
  formula: TitleFormula;
  scores: TitleScores;
  rationale: string;
}

const CLICHE_PATTERNS = [
  /\bultimate guide\b/i,
  /\bcomplete guide to\b/i,
  /\bcomprehensive guide to\b/i,
  /\bpractical step[- ]by[- ]step system\b/i,
  /\bcomprehensive handbook\b/i,
  /\beverything you need to know\b/i,
  /\bunlock your potential\b/i,
  /\bmastering\b/i,
  /\bthe power of\b/i,
  /\bsecret(s)? of\b/i,
  /\bhow to succeed\b/i,
  /\bin today's (?:fast-paced|ever-changing) world\b/i,
];

const GENERIC_GUIDE_TITLE =
  /^(?:the\s+)?(?:ultimate|complete|comprehensive|definitive)\s+guide(?:\s+to\s+.+)?$/i;

export function isClicheTitle(title: string): boolean {
  const normalized = title.trim();
  return (
    GENERIC_GUIDE_TITLE.test(normalized) ||
    CLICHE_PATTERNS.some((pattern) => pattern.test(normalized))
  );
}

export function buildTitlePrompt(input: {
  idea: ResearchIdea;
  sharper: boolean;
  previousTitles: string[];
}): string {
  const { idea, sharper, previousTitles } = input;
  const buyerQuote = idea.real_buyer_quotes[0]?.quote;
  return `PRODUCT ANGLE: ${idea.topic}
TARGET BUYER: ${idea.target_buyer}
CORE PAIN: ${idea.core_pain}
CORE PROMISE: ${idea.core_promise}
BEFORE: ${idea.before_state}
AFTER: ${idea.after_state}
${buyerQuote ? `VERIFIED BUYER PAIN QUOTE: ${buyerQuote}` : ""}

Create exactly five ebook title-and-subtitle pairs, one using each specified formula:
1. ${TITLE_FORMULAS[0]} — 2–4 punchy iconic words; pair with a razor-sharp outcome subtitle.
2. ${TITLE_FORMULAS[1]} — specific outcome + a supported fast timeframe + without the hated sacrifice. Do not invent a timeframe.
3. ${TITLE_FORMULAS[2]} — challenge broken default advice and name a fresh mechanism grounded in the angle.
4. ${TITLE_FORMULAS[3]} — an odd number + a concrete deliverable the buyer can finish fast. Use a number only if supported by the angle.
5. ${TITLE_FORMULAS[4]} — echo the verified buyer quote's exact pain and flip it into immediate relief. Never fabricate a quote.

${sharper ? "REGENERATE SHARPER: " : ""}Make every title concrete, benefit-led, easy to understand at a glance, and compelling to the named buyer. Anchor specificity in the supplied angle; do not invent facts, numbers, guarantees, or timeframes. Avoid hype and generic promises. Never use these clichés: "The Ultimate Guide", "Mastering X", "A Practical Step-by-Step System", "Unlock Your Potential", or "Comprehensive Handbook".
${previousTitles.length ? `Do not repeat or closely paraphrase these earlier titles:\n${previousTitles.map((title) => `- ${title}`).join("\n")}` : ""}

Return valid JSON only, in this shape:
{
  "candidates": [
    {
      "title": "Short, distinctive title, at most 90 characters",
      "subtitle": "Specific outcome promise, at most 150 characters",
      "formula": "one exact formula from the fixed list above",
      "scores": { "curiosity": 1, "buyDesire": 1, "specificity": 1 },
      "rationale": "One concise sentence explaining why this title fits the buyer and angle"
    }
  ]
}

Score curiosity, buy desire, and specificity independently as whole numbers from 1 to 100. Give each candidate a different formula; do not make five minor rewrites of one title.`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > limit) return null;
  return normalized;
}

function score(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100
    ? value
    : null;
}

function titleKey(title: string): string {
  return title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function normalizeTitleCandidates(
  raw: unknown,
  previousTitles: string[] = [],
): TitleCandidate[] {
  const record = isRecord(raw) ? raw : null;
  const candidates = record && Array.isArray(record.candidates) ? record.candidates : null;
  if (!candidates || candidates.length !== TITLE_FORMULAS.length) {
    throw new Error("The title lab must return exactly five candidates. Regenerate to try again.");
  }

  const usedFormulas = new Set<string>();
  const usedTitles = new Set<string>();
  const usedSubtitles = new Set<string>();
  const previous = new Set(previousTitles.map(titleKey));

  return candidates.map((entry) => {
    if (!isRecord(entry)) throw new Error("A title candidate was malformed. Regenerate to try again.");
    const title = boundedText(entry.title, 90);
    const subtitle = boundedText(entry.subtitle, 150);
    const formula = entry.formula;
    const scores = isRecord(entry.scores) ? entry.scores : null;
    const rationale = boundedText(entry.rationale, 240);
    if (
      !title ||
      !subtitle ||
      title.length < 6 ||
      isClicheTitle(title) ||
      isClicheTitle(subtitle) ||
      previous.has(titleKey(title)) ||
      !TITLE_FORMULAS.includes(formula as TitleFormula) ||
      usedFormulas.has(formula as string) ||
      usedTitles.has(titleKey(title)) ||
      usedSubtitles.has(titleKey(subtitle)) ||
      !scores ||
      !rationale
    ) {
      throw new Error("A title candidate was generic, duplicated, or incomplete. Regenerate to try again.");
    }
    const curiosity = score(scores.curiosity);
    const buyDesire = score(scores.buyDesire);
    const specificity = score(scores.specificity);
    if (curiosity === null || buyDesire === null || specificity === null) {
      throw new Error("Title scores must be whole numbers from 1 to 100. Regenerate to try again.");
    }

    usedFormulas.add(formula as string);
    usedTitles.add(titleKey(title));
    usedSubtitles.add(titleKey(subtitle));
    return {
      title: truncate(title, 90),
      subtitle: truncate(subtitle, 150),
      formula: formula as TitleFormula,
      scores: { curiosity, buyDesire, specificity },
      rationale: truncate(rationale, 240),
    };
  });
}

export function validateSelectedTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = value.trim();
  if (title.length < 3 || title.length > 120 || isClicheTitle(title)) return null;
  return title;
}

export function validateSelectedSubtitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const subtitle = value.trim();
  if (subtitle.length < 5 || subtitle.length > 180 || isClicheTitle(subtitle)) return null;
  return subtitle;
}
