/**
 * Image relevance workflow.
 *
 * Selecting an image is not the same as selecting a *relevant* image. Stock
 * provider ranking is keyword-based, so a query like "editorial detail" happily
 * returns a coffee cup for a chapter about accessibility. This module keeps the
 * image decision anchored to the publication's actual subject:
 *
 * 1. Context: subject, niche, audience, chapter title, section heading, section
 *    excerpt and the image's purpose are collected into one context object.
 * 2. Query validation: model-generated stock queries are rejected when empty,
 *    generic, over-broad, unrelated to the context or a repeat.
 * 3. Refinement: a rejected query is rebuilt from concrete subject keywords
 *    before any provider call, so we do not spend quota on a bad query.
 * 4. Metadata verification: returned tags/alt text are compared with the
 *    context and refused when they only describe generic objects.
 * 5. Optional vision verification: when the host supplies a vision-capable
 *    verifier it is used; otherwise the result is explicitly labelled as a
 *    metadata-level check, never as proof of visual relevance.
 * 6. Typographic fallback: when nothing passes, the caller renders a designed
 *    typographic block instead of an unrelated photograph.
 */

export type ImagePurpose = "cover" | "chapter_wide" | "chapter_split" | "illustration";

export interface ImageRelevanceContext {
  /** The publication's actual subject (not the general niche). */
  subject: string;
  niche?: string;
  audience?: string;
  chapterTitle?: string;
  heading?: string;
  excerpt?: string;
  purpose: ImagePurpose;
}

/** Objects that appear in almost every stock library and prove nothing. */
export const GENERIC_STOCK_TERMS = new Set([
  "desk", "desks", "laptop", "laptops", "computer", "coffee", "cup", "cups", "mug",
  "notebook", "notebooks", "journal", "stationery", "pen", "pens", "pencil",
  "table", "tables", "chair", "plant", "plants", "interior", "room", "office",
  "workspace", "workspaces", "books", "book", "paper", "papers", "ceramic",
  "decorative", "still", "life", "staged", "minimalist", "modern", "clean",
  "quiet", "business", "professional", "creative", "success", "growth",
  "teamwork", "meeting", "people", "person", "man", "woman", "hand", "hands",
  "technology", "digital", "concept", "abstract", "background", "detail",
  "editorial", "lifestyle", "light", "daylight", "warm", "calm", "beautiful",
]);

/** Structural words that describe a document, not a photographic subject. */
const WEAK_TERMS = new Set([
  "general", "overview", "introduction", "guide", "idea", "ideas", "summary",
  "conclusion", "context", "book", "publication", "content", "topic", "subject",
  "thing", "things", "lesson", "lessons", "note", "notes", "part", "final",
]);

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "our", "how",
  "why", "what", "when", "where", "who", "which", "about", "into", "before",
  "after", "first", "next", "then", "than", "more", "less", "every", "each",
  "chapter", "section", "step", "steps", "part", "using", "use", "used", "make",
  "makes", "made", "will", "have", "has", "are", "was", "were", "can", "not",
  "one", "two", "three", "get", "gets", "set", "sets", "start", "starts",
  "build", "builds", "their", "there", "they", "them", "its", "it's", "but",
  "also", "just", "only", "very", "much", "many", "some", "any", "all", "out",
]);

/** Words that signal a concrete photographic subject in a query. */
const DOMAIN_ANCHORS = new Set([
  "accessibility", "screenreader", "braille", "contrast", "typography", "typeface",
  "invoice", "pricing", "ledger", "payroll", "tax", "cashflow", "retainer",
  "retention", "churn", "funnel", "offer", "checkout", "conversion", "onboarding",
  "sleep", "insomnia", "circadian", "melatonin", "breathing", "meditation",
  "posture", "ergonomic", "mobility", "strength", "running", "recovery",
  "sourdough", "fermentation", "kitchen", "recipe", "harvest", "garden",
  "server", "database", "api", "terminal", "compiler", "network", "security",
  "camera", "microphone", "podcast", "studio", "editing", "recording",
  "shipping", "warehouse", "inventory", "supplier", "logistics", "packaging",
  "classroom", "curriculum", "student", "teacher", "lesson", "assessment",
  "therapy", "clinic", "patient", "diagnosis", "nutrition", "protein",
]);

export interface StockQueryVerdict {
  accepted: boolean;
  query: string;
  /** 0-1, derived from countable signals (never an invented confidence). */
  score: number;
  terms: string[];
  genericTerms: string[];
  matchedContext: string[];
  problems: string[];
}

export interface ImageMetadataCandidate {
  tags?: string | null;
  alt?: string | null;
  description?: string | null;
}

export interface MetadataRelevance {
  relevant: boolean;
  matchedContext: string[];
  genericOnly: boolean;
  reason: string;
}

function normalize(text: string): string {
  return (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Concrete, lower-cased keywords from a piece of text. */
export function keywordsOf(text: string, limit = 60): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const token of normalize(text).split(/[\s-]+/)) {
    if (token.length < 3) continue;
    if (STOP_WORDS.has(token)) continue;
    if (/^\d+$/.test(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    words.push(token);
    if (words.length >= limit) break;
  }
  return words;
}

/** Subject-bearing keywords only (generic objects excluded). */
export function subjectKeywords(context: ImageRelevanceContext): string[] {
  const subjectText = [
    context.subject,
    context.niche,
    context.chapterTitle,
    context.heading,
    context.excerpt,
  ]
    .filter(Boolean)
    .join(" ");
  return keywordsOf(subjectText).filter(
    (word) => !GENERIC_STOCK_TERMS.has(word) && !WEAK_TERMS.has(word),
  );
}

export function buildImageContext(input: {
  subject: string;
  niche?: string | null;
  audience?: string | null;
  chapterTitle?: string | null;
  heading?: string | null;
  excerpt?: string | null;
  purpose: ImagePurpose;
}): ImageRelevanceContext {
  return {
    subject: (input.subject ?? "").trim(),
    niche: input.niche?.trim() || undefined,
    audience: input.audience?.trim() || undefined,
    chapterTitle: input.chapterTitle?.trim() || undefined,
    heading: input.heading?.trim() || undefined,
    excerpt: input.excerpt?.trim() || undefined,
    purpose: input.purpose,
  };
}

function sharedTerms(terms: string[], pool: Set<string>): string[] {
  const matched: string[] = [];
  for (const term of terms) {
    if (GENERIC_STOCK_TERMS.has(term)) continue;
    // Prefix matching accepts plural/inflected forms: "invoice" ~ "invoices".
    for (const candidate of pool) {
      if (candidate.length < 4) continue;
      if (candidate === term || candidate.startsWith(term) || term.startsWith(candidate)) {
        matched.push(term);
        break;
      }
    }
  }
  return matched;
}

/**
 * Validates a stock query against the image context.
 *
 * Rejection reasons are concrete, so an operator can see *why* an image was
 * skipped instead of guessing. A query is only accepted when it carries at
 * least one concrete link to the context; being "editorial" or "minimalist" is
 * not a subject.
 */
export function evaluateStockQuery(
  query: string,
  context: ImageRelevanceContext,
  options: { usedQueries?: Iterable<string> } = {},
): StockQueryVerdict {
  const clean = (query ?? "").replace(/\s+/g, " ").trim();
  const terms = keywordsOf(clean);
  const genericTerms = terms.filter((term) => GENERIC_STOCK_TERMS.has(term));
  const concrete = terms.filter(
    (term) =>
      !GENERIC_STOCK_TERMS.has(term) && !STOP_WORDS.has(term) && !WEAK_TERMS.has(term),
  );
  const weakOnly =
    terms.length > 0 &&
    terms.every(
      (term) => GENERIC_STOCK_TERMS.has(term) || STOP_WORDS.has(term) || WEAK_TERMS.has(term),
    );
  const contextPool = new Set(subjectKeywords(context));
  const matchedContext = sharedTerms(concrete, contextPool);
  const problems: string[] = [];

  if (!clean) problems.push("The stock query is empty.");
  if (terms.length > 0 && terms.length < 2) problems.push("The stock query is a single word.");
  if (terms.length > 8) problems.push("The stock query is too broad to describe one subject.");
  if (concrete.length === 0 && terms.length > 0) {
    problems.push(
      weakOnly
        ? "The stock query contains only structural or generic words, with no photographic subject."
        : "The stock query describes only generic objects (desk, laptop, coffee, office).",
    );
  }
  if (concrete.length > 0 && matchedContext.length === 0) {
    const hasAnchor = concrete.some((term) => DOMAIN_ANCHORS.has(term));
    if (!hasAnchor) {
      problems.push(
        "The stock query shares no subject term with the publication or section context.",
      );
    }
  }
  if (options.usedQueries) {
    const used = new Set(
      [...options.usedQueries].map((item) => normalize(item)).filter(Boolean),
    );
    if (used.has(normalize(clean))) {
      problems.push("This stock query was already used in the publication.");
    }
  }

  const genericRatio = terms.length === 0 ? 1 : genericTerms.length / terms.length;
  const specificity = terms.length === 0 ? 0 : concrete.length / terms.length;
  const overlapRatio =
    contextPool.size === 0 ? 0 : Math.min(1, matchedContext.length / Math.max(1, concrete.length));
  const anchorBonus = concrete.some((term) => DOMAIN_ANCHORS.has(term)) ? 0.1 : 0;
  const score = Math.max(
    0,
    Math.min(1, 0.45 * overlapRatio + 0.3 * (1 - genericRatio) + 0.25 * specificity + anchorBonus),
  );

  return {
    accepted: problems.length === 0,
    query: clean,
    score: Math.round(score * 100) / 100,
    terms,
    genericTerms,
    matchedContext,
    problems,
  };
}

/**
 * Rebuilds a rejected query from the section's own subject words. Returns null
 * when the section genuinely offers no concrete subject, which tells the
 * caller to use a typographic layout instead of an unrelated photograph.
 */
export function refineStockQuery(
  rawQuery: string,
  context: ImageRelevanceContext,
  attempt = 0,
): { query: string | null; verdict: StockQueryVerdict | null; reason: string } {
  const original = evaluateStockQuery(rawQuery, context);
  if (original.accepted) return { query: original.query, verdict: original, reason: "" };

  const subject = subjectKeywords(context);
  const anchors = subject.filter((word) => DOMAIN_ANCHORS.has(word));
  const ordered = [...anchors, ...subject.filter((word) => !anchors.includes(word))];
  const width = attempt === 0 ? 3 : 2;
  const chosen = ordered.slice(0, width);

  if (chosen.length === 0) {
    return {
      query: null,
      verdict: original,
      reason:
        "No concrete subject term exists in this section, so an image would only repeat generic stock photography.",
    };
  }

  const refined = chosen.join(" ");
  const verdict = evaluateStockQuery(refined, context);
  if (!verdict.accepted) {
    return {
      query: null,
      verdict,
      reason: verdict.problems.join(" ") || original.problems.join(" "),
    };
  }
  return { query: refined, verdict, reason: original.problems.join(" ") };
}

/**
 * Checks provider metadata (Pixabay tags, Unsplash alt text) against the
 * context. This is a metadata-level signal: it proves the asset is *described*
 * as relevant, not that the pixels are. The caller must not present it as a
 * visual guarantee.
 */
export function assessImageMetadata(
  candidate: ImageMetadataCandidate,
  context: ImageRelevanceContext,
): MetadataRelevance {
  const descriptor = normalize(
    [candidate.tags, candidate.alt, candidate.description].filter(Boolean).join(" "),
  );
  const words = new Set(keywordsOf(descriptor, 120));
  const contextPool = new Set(subjectKeywords(context));
  const matchedContext = [...contextPool].filter((term) => {
    if (term.length < 4) return false;
    if (words.has(term)) return true;
    for (const word of words) {
      if (word.startsWith(term) || term.startsWith(word)) return true;
    }
    return false;
  });
  const genericOnly =
    words.size > 0 &&
    [...words].every((word) => GENERIC_STOCK_TERMS.has(word) || STOP_WORDS.has(word));

  if (genericOnly) {
    return {
      relevant: false,
      matchedContext,
      genericOnly: true,
      reason: "The provider describes this asset only with generic objects.",
    };
  }
  if (matchedContext.length === 0) {
    return {
      relevant: false,
      matchedContext,
      genericOnly: false,
      reason: "The provider's description shares no subject term with this section.",
    };
  }
  return {
    relevant: true,
    matchedContext,
    genericOnly: false,
    reason: `Provider metadata mentions ${matchedContext.slice(0, 3).join(", ")}.`,
  };
}

/** A vision verifier is optional; when absent we never claim visual proof. */
export type ImageVerifier = (input: {
  dataUrl: string;
  query: string;
  context: ImageRelevanceContext;
}) => Promise<{ relevant: boolean; confidence: number; reason: string } | null>;

export interface ImageAcceptance {
  accepted: boolean;
  check: "vision" | "metadata";
  reason: string;
  /** Always false when no vision verifier ran. */
  visuallyVerified: boolean;
}

/**
 * Final acceptance check for a downloaded image. Vision wins when available;
 * otherwise the result is explicitly labelled `metadata` and
 * `visuallyVerified: false`.
 */
export async function acceptImage(input: {
  dataUrl: string;
  query: string;
  context: ImageRelevanceContext;
  metadata?: ImageMetadataCandidate;
  verifier?: ImageVerifier | null;
}): Promise<ImageAcceptance> {
  if (input.verifier) {
    try {
      const verdict = await input.verifier({
        dataUrl: input.dataUrl,
        query: input.query,
        context: input.context,
      });
      if (verdict) {
        return {
          accepted: verdict.relevant,
          check: "vision",
          reason: verdict.reason,
          visuallyVerified: true,
        };
      }
    } catch {
      // A verifier failure must not silently approve the image.
    }
  }

  if (!input.metadata) {
    return {
      accepted: true,
      check: "metadata",
      reason:
        "The query passed subject validation, but no provider metadata or vision check was available. Relevance is not visually verified.",
      visuallyVerified: false,
    };
  }

  const metadata = assessImageMetadata(input.metadata, input.context);
  return {
    accepted: metadata.relevant,
    check: "metadata",
    reason: metadata.reason,
    visuallyVerified: false,
  };
}

/** Query used for a deliberate typographic fallback (no stock photography). */
export function typographicFallbackReason(context: ImageRelevanceContext, reason: string): string {
  const subject = context.heading || context.chapterTitle || context.subject;
  return `Typographic layout used for "${subject}": ${reason}`;
}
