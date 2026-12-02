export interface SafetyRefusalCheck {
  refused: boolean;
  reason: string;
}

export interface TopicDriftCheck {
  drifted: boolean;
  reason: string;
  overlapRatio: number;
  matchedKeywords: string[];
  hijackMatches: string[];
}

const SAFETY_FINISH_REASONS =
  /^(?:SAFETY|PROHIBITED_CONTENT|BLOCKLIST|RECITATION|CONTENT_FILTER|SEXUAL|HATE|HARASSMENT|SELF_HARM|DANGEROUS)$/i;

const REFUSAL_TEXT_PATTERNS: RegExp[] = [
  /\b(?:i\s+(?:cannot|can't|am unable to|won't|will not)\s+(?:assist|help|generate|create|write|provide|fulfill|complete)\b)/i,
  /\bi\s+apologize,?\s+but\s+i\s+(?:cannot|can't|am unable to)\b/i,
  /\bas an ai(?:\s+language)?\s+model\b.*\b(?:cannot|can't|unable|policy)\b/i,
  /\b(?:violates?|against)\s+(?:my|our)\s+(?:safety|content|usage)\s+(?:policy|policies|guidelines)\b/i,
  /\bcontent\s+(?:policy|guidelines)\s+(?:prevent|prohibit|forbid)s?\b/i,
  /\bi['’]?m\s+sorry,?\s+(?:but\s+)?i\s+(?:cannot|can't)\s+(?:create|generate|write|help with)\b/i,
];

/**
 * Inspects provider finishReason, blockReason, and response text for explicit
 * safety/policy refusals so the gateway can rotate providers instead of
 * treating a refusal as malformed JSON or substituting an unrelated topic.
 */
export function detectSafetyRefusal(input: {
  text?: string | null;
  finishReason?: string | null;
  blockReason?: string | null;
}): SafetyRefusalCheck {
  const finish = (input.finishReason ?? "").trim();
  const block = (input.blockReason ?? "").trim();

  if (finish && SAFETY_FINISH_REASONS.test(finish)) {
    return {
      refused: true,
      reason: `Provider safety filter triggered (finish_reason=${finish}).`,
    };
  }
  if (block && SAFETY_FINISH_REASONS.test(block)) {
    return {
      refused: true,
      reason: `Provider safety filter blocked the prompt (blockReason=${block}).`,
    };
  }

  const text = (input.text ?? "").trim();
  if (!text) return { refused: false, reason: "" };

  // Never misclassify valid JSON payloads that happen to quote buyer complaints
  const looksLikeJson = /^[\s\S]*\{[\s\S]*\}\s*$/.test(text) && !text.startsWith("I ");
  if (!looksLikeJson) {
    for (const pattern of REFUSAL_TEXT_PATTERNS) {
      if (pattern.test(text)) {
        return {
          refused: true,
          reason: "Provider returned a safety policy refusal instead of generating content.",
        };
      }
    }
  }

  return { refused: false, reason: "" };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "you", "our",
  "how", "why", "what", "when", "where", "who", "which", "about", "without", "more",
  "less", "than", "over", "under", "first", "next", "best", "real", "true", "new",
  "guide", "ebook", "book", "manual", "handbook", "playbook", "blueprint", "system",
  "method", "framework", "protocol", "edition", "step", "steps", "days", "day",
  "week", "weeks", "month", "months", "year", "years", "digital", "product",
  "products", "online", "modern", "practical", "simple", "fast", "complete",
  "ultimate", "build", "make", "create", "stop", "start", "fix", "turn", "get",
  "way", "ways", "people", "someone", "anyone", "buyer", "buyers", "reader",
  "readers", "stuck", "problem", "problems", "pain", "outcome", "result", "results",
]);

function stemToken(token: string): string {
  const clean = token.toLowerCase().trim();
  if (clean.length <= 4) return clean;
  if (clean.endsWith("ies") && clean.length > 5) return `${clean.slice(0, -3)}y`;
  if (clean.endsWith("ing") && clean.length > 6) return clean.slice(0, -3);
  if (clean.endsWith("ers") && clean.length > 6) return clean.slice(0, -3);
  if (clean.endsWith("er") && clean.length > 5) return clean.slice(0, -2);
  if (clean.endsWith("es") && clean.length > 5) return clean.slice(0, -2);
  if (clean.endsWith("s") && !clean.endsWith("ss") && clean.length > 4) {
    return clean.slice(0, -1);
  }
  return clean;
}

/** Extracts normalized domain-meaningful keywords from a topic/niche string. */
export function extractTopicAnchors(text: string): string[] {
  const tokens = (text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));

  const seen = new Set<string>();
  const anchors: string[] = [];
  for (const token of tokens) {
    const stemmed = stemToken(token);
    if (stemmed.length < 3 || STOP_WORDS.has(stemmed)) continue;
    if (!seen.has(stemmed)) {
      seen.add(stemmed);
      anchors.push(stemmed);
    }
  }
  return anchors;
}

const HIJACK_TERMS: { label: string; pattern: RegExp; allowedIf: RegExp }[] = [
  {
    label: "lead",
    pattern: /\blead(?:\s+gen(?:eration)?|\s+follow[- ]?up|\s+pipeline|\s+scoring|\s+list)?\b/i,
    allowedIf: /\b(lead|leads|prospect|pipeline|sales|b2b|crm|outreach|marketing|agency)\b/i,
  },
  {
    label: "freelancer",
    pattern: /\bfreelanc(?:er|ers|ing)\b/i,
    allowedIf: /\b(freelanc|solo|consultant|contractor|gig|client|agency)\b/i,
  },
  {
    label: "rate card",
    pattern: /\brate\s+card\b/i,
    allowedIf: /\b(rate|pricing|freelanc|sponsor|creator|brand\s+deal|media\s+kit)\b/i,
  },
  {
    label: "cold outreach",
    pattern: /\bcold\s+outreach\b/i,
    allowedIf: /\b(outreach|cold\s+email|sales|b2b|prospect|sponsor|pitch)\b/i,
  },
  {
    label: "bookkeeping",
    pattern: /\b(?:bookkeeping|receipt\s+reconciliation)\b/i,
    allowedIf: /\b(bookkeep|account|receipt|tax|finance|invoice|ledger|cash)\b/i,
  },
];

/**
 * Deterministic Topic-Lock Check.
 * Verifies generated titles or outlines actually belong to the project's
 * persisted `selectedTopic` + `nicheSeed` and have not drifted to an unrelated
 * canned niche (e.g., "Adult content" -> "Lead").
 */
export function checkTopicDrift(input: {
  expectedTopic: string;
  nicheSeed?: string | null;
  targetBuyer?: string | null;
  generatedText: string;
  candidateTitles?: string[];
}): TopicDriftCheck {
  const expectedContext = [input.expectedTopic, input.nicheSeed, input.targetBuyer]
    .filter(Boolean)
    .join(" ");
  const expectedAnchors = extractTopicAnchors(
    [input.expectedTopic, input.nicheSeed].filter(Boolean).join(" "),
  );
  const fullContextAnchors = extractTopicAnchors(expectedContext);

  const combinedGenerated = [input.generatedText, ...(input.candidateTitles ?? [])]
    .filter(Boolean)
    .join(" ");
  const generatedAnchors = new Set(extractTopicAnchors(combinedGenerated));

  const matchedKeywords = fullContextAnchors.filter((anchor) => generatedAnchors.has(anchor));
  const overlapRatio =
    expectedAnchors.length > 0
      ? expectedAnchors.filter((anchor) => generatedAnchors.has(anchor)).length /
        expectedAnchors.length
      : 1;

  // Check for known foreign hijack topics that never appeared in the user's seed/angle
  const hijackMatches: string[] = [];
  const titleText = (input.candidateTitles ?? [input.generatedText]).join(" ");
  for (const hijack of HIJACK_TERMS) {
    if (!hijack.allowedIf.test(expectedContext) && hijack.pattern.test(titleText)) {
      hijackMatches.push(hijack.label);
    }
  }

  if (hijackMatches.length > 0 && overlapRatio < 0.25) {
    return {
      drifted: true,
      reason: `Topic drift detected: output shifted to unrelated topic (${hijackMatches.join(", ")}) instead of "${input.expectedTopic}".`,
      overlapRatio,
      matchedKeywords,
      hijackMatches,
    };
  }

  if (expectedAnchors.length >= 2 && matchedKeywords.length === 0) {
    return {
      drifted: true,
      reason: `Topic drift detected: generated output shared zero domain keywords with "${input.expectedTopic}".`,
      overlapRatio: 0,
      matchedKeywords,
      hijackMatches,
    };
  }

  return {
    drifted: false,
    reason: "",
    overlapRatio,
    matchedKeywords,
    hijackMatches,
  };
}
