import type { PublicationBrief } from "./publicationBrief";

/**
 * Topic-drift detection.
 *
 * A chapter can be grammatical, well structured and still be about a different
 * book. This module measures how the chapter actually relates to the
 * publication brief using countable signals, and reports every number it used.
 * It deliberately does not produce a confidence figure it cannot justify.
 *
 * Signals:
 * - subject density: mentions of concrete subject/outcome words per 100 words.
 * - section coverage: how many planned sections are recognisably addressed.
 * - off-domain vocabulary: another industry's lexicon dominates the chapter.
 * - generic filler: advice that could belong to any book.
 *
 * Different vocabulary is *not* drift. A chapter that names a planned section
 * and discusses the promised outcome scores as aligned even when it never
 * repeats the title verbatim.
 */

export type DriftVerdict = "aligned" | "thin" | "drift";

export interface DriftEvidence {
  chapterWords: number;
  subjectMentions: number;
  /** Mentions per 100 words. */
  subjectDensity: number;
  sectionMatches: string[];
  sectionCoverage: number;
  offDomainTerms: string[];
  offDomainRatio: number;
  genericFillerSentences: number;
}

export interface ChapterDriftAssessment {
  chapterIndex: number;
  title: string;
  verdict: DriftVerdict;
  /** 0-1. Derived entirely from the evidence below. */
  score: number;
  evidence: DriftEvidence;
  reasons: string[];
  /** True when regenerating once is likely to help. */
  shouldRegenerate: boolean;
}

export interface ChapterLike {
  chapterIndex: number;
  title: string;
  summary?: string | null;
  contentMarkdown?: string | null;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "our", "how",
  "why", "what", "when", "where", "who", "which", "about", "into", "before",
  "after", "first", "next", "then", "than", "more", "less", "every", "each",
  "chapter", "section", "step", "steps", "part", "using", "use", "used", "make",
  "makes", "made", "will", "have", "has", "are", "was", "were", "can", "not",
  "one", "two", "three", "get", "gets", "set", "sets", "start", "starts",
  "build", "builds", "their", "there", "they", "them", "its", "but", "also",
  "just", "only", "very", "much", "many", "some", "any", "all", "out", "who",
  "book", "guide", "reader", "readers", "people", "work", "working", "need",
  "needs", "want", "wants", "like", "time", "times", "thing", "things",
]);

/** Vocabulary groups used to notice a chapter drifting into another industry. */
const DOMAIN_LEXICON: Record<string, string[]> = {
  finance: ["invoice", "invoices", "pricing", "revenue", "profit", "margin", "cashflow", "tax", "ledger", "retainer", "billing", "refund", "payroll"],
  fitness: ["workout", "workouts", "gym", "reps", "kettlebell", "cardio", "squat", "protein", "hypertrophy", "athlete", "running", "mobility"],
  wellness: ["sleep", "insomnia", "circadian", "melatonin", "breathing", "meditation", "stress", "cortisol", "rest", "nap", "mindfulness"],
  food: ["recipe", "recipes", "sourdough", "dough", "ferment", "oven", "baking", "kitchen", "ingredient", "ingredients", "flour"],
  marketing: ["funnel", "funnels", "conversion", "audience", "newsletter", "campaign", "traffic", "lead", "leads", "offer", "launch", "copywriting"],
  software: ["server", "servers", "database", "api", "terminal", "compiler", "repository", "deploy", "framework", "runtime", "endpoint"],
  accessibility: ["accessibility", "screenreader", "screen", "reader", "contrast", "wcag", "alt", "braille", "keyboard", "focus", "aria"],
  realestate: ["mortgage", "tenant", "landlord", "property", "rental", "listing", "escrow", "appraisal"],
  travel: ["flight", "flights", "hostel", "itinerary", "passport", "visa", "tourism", "backpacking"],
};

const GENERIC_FILLER: RegExp[] = [
  /\bin today's (?:fast[- ]paced|competitive|digital) world\b/i,
  /\bit is (?:important|essential|crucial) to (?:remember|note|understand)\b/i,
  /\btake (?:massive |consistent |decisive )?action\b/i,
  /\bstay (?:consistent|focused|motivated)\b/i,
  /\beveryone is different\b/i,
  /\bresults may vary\b/i,
  /\bthe key is to (?:be|stay) (?:consistent|patient)\b/i,
  /\bunlock your (?:full )?potential\b/i,
  /\bgame[- ]changer\b/i,
  /\blevel up\b/i,
];

function words(text: string): string[] {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function contentWords(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of words(text)) {
    if (word.length < 4) continue;
    if (STOP_WORDS.has(word)) continue;
    if (/^\d+$/.test(word)) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    out.push(word);
  }
  return out;
}

function countOccurrences(haystack: string, term: string): number {
  if (term.length < 4) return 0;
  const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi");
  return (haystack.match(pattern) ?? []).length;
}

function briefLexicon(brief: PublicationBrief): string[] {
  return contentWords(
    [brief.title, brief.subject, brief.outcome, brief.scope, ...brief.sections].join(" "),
  );
}

function briefDomains(brief: PublicationBrief): Set<string> {
  const subjectWords = new Set(
    contentWords([brief.title, brief.subject, brief.outcome, brief.scope, ...brief.sections].join(" ")),
  );
  const domains = new Set<string>();
  for (const [domain, lexicon] of Object.entries(DOMAIN_LEXICON)) {
    if (lexicon.some((term) => subjectWords.has(term))) domains.add(domain);
  }
  return domains;
}

/**
 * Assesses one chapter against the brief. `chapter.summary` and the chapter
 * title are treated as intent; only the body counts as coverage.
 */
export function assessChapterDrift(
  chapter: ChapterLike,
  brief: PublicationBrief,
): ChapterDriftAssessment {
  const body = (chapter.contentMarkdown ?? "").replace(/```[\s\S]*?```/g, " ");
  const bodyWords = words(body);
  const chapterWordCount = bodyWords.length;
  const bodyLower = body.toLowerCase();
  const lexicon = briefLexicon(brief);

  let subjectMentions = 0;
  for (const term of lexicon) subjectMentions += countOccurrences(bodyLower, term);
  const subjectDensity =
    chapterWordCount === 0 ? 0 : (subjectMentions / chapterWordCount) * 100;

  const sectionMatches: string[] = [];
  for (const section of brief.sections) {
    const label = section.replace(/^\d+\.\s*/, "");
    const keys = contentWords(label);
    if (keys.length === 0) continue;
    const hits = keys.filter((key) => countOccurrences(bodyLower, key) > 0).length;
    if (hits / keys.length >= 0.34) sectionMatches.push(label);
  }
  const sectionCoverage =
    brief.sections.length === 0 ? 0 : sectionMatches.length / brief.sections.length;

  const ownDomains = briefDomains(brief);
  const offDomain = new Set<string>();
  let offDomainHits = 0;
  const bodyWordSet = new Set(bodyWords);
  for (const [domain, terms] of Object.entries(DOMAIN_LEXICON)) {
    if (ownDomains.has(domain)) continue;
    const present = terms.filter((term) => bodyWordSet.has(term));
    if (present.length >= 3) {
      present.forEach((term) => offDomain.add(term));
      offDomainHits += present.length;
    }
  }
  // One off-domain term per twenty words already reads as a different field.
  const offDomainRatio =
    chapterWordCount === 0
      ? 0
      : Math.min(1, offDomainHits / Math.max(3, chapterWordCount / 20));

  const sentences = body.split(/(?<=[.!?])\s+/);
  const genericFillerSentences = sentences.filter((sentence) =>
    GENERIC_FILLER.some((pattern) => pattern.test(sentence)),
  ).length;

  const densityScore = Math.min(1, subjectDensity / 1.5);
  const fillerPenalty = Math.min(0.2, genericFillerSentences * 0.04);
  const rawScore =
    0.55 * densityScore + 0.3 * sectionCoverage + 0.15 * (1 - Math.min(1, offDomainRatio)) - fillerPenalty;
  const score = Math.max(0, Math.min(1, Math.round(rawScore * 100) / 100));

  const reasons: string[] = [
    `${subjectMentions} subject/outcome mention(s) across ${chapterWordCount} words (${subjectDensity.toFixed(2)} per 100 words).`,
    brief.sections.length === 0
      ? "No planned sections to compare against."
      : `${sectionMatches.length}/${brief.sections.length} planned section(s) addressed.`,
  ];
  if (offDomain.size > 0) {
    reasons.push(
      `Vocabulary from another field dominates: ${[...offDomain].slice(0, 6).join(", ")}.`,
    );
  }
  if (genericFillerSentences > 0) {
    reasons.push(`${genericFillerSentences} generic filler sentence(s) that fit any book.`);
  }

  let verdict: DriftVerdict = "aligned";
  if (
    chapterWordCount > 50 &&
    ((subjectMentions === 0 && sectionCoverage < 0.2) || offDomainRatio >= 0.6)
  ) {
    verdict = "drift";
    reasons.push("The chapter does not address this publication's subject or planned sections.");
  } else if (
    chapterWordCount > 50 &&
    (score < 0.35 ||
      subjectDensity < 0.4 ||
      (genericFillerSentences >= 2 && sectionCoverage < 0.34))
  ) {
    verdict = "thin";
    reasons.push("The subject is only mentioned in passing rather than developed.");
  }

  return {
    chapterIndex: chapter.chapterIndex,
    title: chapter.title,
    verdict,
    score,
    evidence: {
      chapterWords: chapterWordCount,
      subjectMentions,
      subjectDensity: Math.round(subjectDensity * 100) / 100,
      sectionMatches,
      sectionCoverage: Math.round(sectionCoverage * 100) / 100,
      offDomainTerms: [...offDomain],
      offDomainRatio: Math.round(offDomainRatio * 100) / 100,
      genericFillerSentences,
    },
    reasons,
    shouldRegenerate: verdict === "drift",
  };
}

export interface PublicationDriftReport {
  assessments: ChapterDriftAssessment[];
  drifted: ChapterDriftAssessment[];
  thin: ChapterDriftAssessment[];
  aligned: number;
}

export function assessPublicationDrift(
  chapters: ChapterLike[],
  brief: PublicationBrief,
): PublicationDriftReport {
  const assessments = [...chapters]
    .sort((a, b) => a.chapterIndex - b.chapterIndex)
    .map((chapter) => assessChapterDrift(chapter, brief));
  return {
    assessments,
    drifted: assessments.filter((entry) => entry.verdict === "drift"),
    thin: assessments.filter((entry) => entry.verdict === "thin"),
    aligned: assessments.filter((entry) => entry.verdict === "aligned").length,
  };
}

/**
 * Instruction for the single allowed regeneration attempt. It names the
 * missing subject and planned sections instead of asking for a vague rewrite.
 */
export function driftRepairInstruction(
  assessment: ChapterDriftAssessment,
  brief: PublicationBrief,
): string {
  const sections = assessment.evidence.sectionMatches.length > 0
    ? brief.sections.filter((section) => !assessment.evidence.sectionMatches.includes(section.replace(/^\d+\.\s*/, "")))
    : brief.sections;
  return [
    "This chapter drifted away from the publication brief and will be rewritten once.",
    `Publication subject: ${brief.subject}.`,
    `Promised outcome: ${brief.outcome}.`,
    `Audience: ${brief.audience}.`,
    sections.length > 0
      ? `It must substantively cover these planned sections: ${sections.join("; ")}.`
      : "It must substantively address the publication subject in every section.",
    "Keep every example inside this publication's field. Do not add generic productivity advice or another industry's material.",
    "Do not pad with filler sentences; use concrete scenarios, numbers and steps.",
  ].join("\n");
}
