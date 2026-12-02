import { stripUnknownLinks } from "@/lib/citations";
import { BANNED_PHRASES } from "@/lib/prompts";
import { canonicalizeUrl } from "@/lib/search/webSearch";
import { truncate } from "@/lib/text";
import type { Citation, CreatorVoiceProfile, VerifiedSource } from "@/lib/types";

export const VOICE_SYSTEM = `You analyse creator voice from real writing samples.
You describe only patterns that are visible in the samples: sentence length, rhythm, vocabulary, repeated hooks, and how the creator frames their audience.
You never invent follower counts, revenue, brand deals, or personal facts that are not in the samples.
You never output links, handles that were not supplied, or performance statistics.
Output valid JSON only. No markdown fences, no commentary.`;

export interface VoiceInput {
  handle: string;
  name: string;
  niche: string;
  audienceNotes: string;
  samples: string[];
}

export function buildVoiceExtractionPrompt(input: VoiceInput): string {
  const samples = input.samples
    .slice(0, 8)
    .map((sample, index) => `--- SAMPLE ${index + 1} ---\n${truncate(sample, 2_000)}`)
    .join("\n\n");

  return `CREATOR HANDLE: ${input.handle || "(not supplied)"}
CREATOR NAME: ${input.name || "(not supplied)"}
NICHE: ${input.niche || "(not supplied)"}
AUDIENCE NOTES FROM THE CREATOR: ${input.audienceNotes || "(none)"}

REAL WRITING SAMPLES (the only allowed evidence):
${samples}

Describe this creator's voice as JSON:
{
  "tone_traits": ["3-6 adjectives backed by the samples"],
  "cadence": "one or two sentences about sentence length, rhythm, and pacing",
  "vocabulary": ["6-12 words or short phrases the creator actually repeats"],
  "signature_phrases": ["up to 8 verbatim recurring phrases from the samples"],
  "hooks": ["up to 6 recurring hook patterns, described generically"],
  "audience_framing": "one or two sentences on how they address and frame their audience",
  "do_not_use": ["3-6 words or habits this creator never uses"]
}

Rules:
- signature_phrases must be copied from the samples, never invented.
- Do not mention follower counts, views, revenue, or growth numbers.
- Do not include any URLs, @handles, or hashtags.
- Never use these words in the description: ${BANNED_PHRASES.slice(0, 6).join(", ")}.`;
}

const URL_PATTERN = /https?:\/\/[^\s<>()"']+/gi;
const BRACKET_PLACEHOLDER = /\[(?:insert|your|add|link|url|handle|name)[^\]]*\]/gi;
const CURLY_PLACEHOLDER = /\{\{[^}]*\}\}/g;
const ANGLE_PLACEHOLDER = /<(?:insert|your)[^>]*>/gi;
const TODO_PLACEHOLDER = /\b(?:TBD|TODO|XXX+|lorem ipsum)\b/gi;
const FOLLOWER_CLAIM =
  /\b\d[\d.,]*\s*(?:k|m|million|thousand|billion)?\+?\s*(?:followers|subscribers|views|likes|downloads|students|customers)\b/gi;

/** Removes invented links, handles, and placeholder tokens from voice copy. */
export function sanitizeVoiceText(value: unknown, max = 320): string {
  if (typeof value !== "string") return "";
  const clean = value
    .replace(URL_PATTERN, "")
    .replace(BRACKET_PLACEHOLDER, "")
    .replace(CURLY_PLACEHOLDER, "")
    .replace(ANGLE_PLACEHOLDER, "")
    .replace(TODO_PLACEHOLDER, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return truncate(clean, max);
}

/** Strips fabricated audience metrics so a profile can never claim them. */
export function stripFollowerClaims(value: string): string {
  return (value ?? "")
    .replace(FOLLOWER_CLAIM, "a creator audience")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function voiceList(value: unknown, limit: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const clean = stripFollowerClaims(sanitizeVoiceText(item, maxLength));
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

export function normalizeVoiceProfile(
  raw: unknown,
  input: VoiceInput,
  meta: { provider?: string | null; model?: string | null; projectId: string; now?: string } = {
    projectId: "",
  },
): CreatorVoiceProfile {
  const record = (raw ?? {}) as Record<string, unknown>;
  const now = meta.now ?? new Date().toISOString();
  const handle = sanitizeVoiceText(record.handle ?? input.handle, 80).replace(/^@+/, "");

  return {
    id: "",
    projectId: meta.projectId,
    handle: handle ? `@${handle}` : "",
    name: sanitizeVoiceText(record.name ?? input.name, 80),
    niche: sanitizeVoiceText(record.niche ?? input.niche, 160),
    audienceNotes: sanitizeVoiceText(record.audience_notes ?? input.audienceNotes, 400),
    toneTraits: voiceList(record.tone_traits, 6, 60),
    cadence: stripFollowerClaims(sanitizeVoiceText(record.cadence, 320)),
    vocabulary: voiceList(record.vocabulary, 12, 60),
    signaturePhrases: voiceList(record.signature_phrases, 8, 140),
    hooks: voiceList(record.hooks, 6, 180),
    audienceFraming: stripFollowerClaims(sanitizeVoiceText(record.audience_framing, 400)),
    doNotUse: voiceList(record.do_not_use, 6, 60),
    adaptedChapters: [],
    sampleCount: input.samples.length,
    provider: meta.provider ?? null,
    model: meta.model ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildChapterVoicePrompt(input: {
  profile: CreatorVoiceProfile;
  bookTitle: string;
  chapterTitle: string;
  chapterIndex: number;
  chapterCount: number;
  markdown: string;
  citations: Citation[];
  sources: VerifiedSource[];
}): string {
  const { profile } = input;
  return `VOICE PROFILE (apply this voice to the chapter; it is the only style evidence):
handle: ${profile.handle || "(none)"}
tone: ${profile.toneTraits.join(", ") || "(not described)"}
cadence: ${profile.cadence || "(not described)"}
vocabulary: ${profile.vocabulary.join(", ") || "(not described)"}
recurring phrases: ${profile.signaturePhrases.join(" | ") || "(none)"}
hooks: ${profile.hooks.join(" | ") || "(none)"}
audience framing: ${profile.audienceFraming || "(not described)"}
never use: ${profile.doNotUse.join(", ") || "(none)"}

BOOK: ${input.bookTitle}
CHAPTER ${input.chapterIndex} OF ${input.chapterCount}: ${input.chapterTitle}

VERIFIED FACTS AND LINKS THAT MUST SURVIVE THE REWRITE (never remove, never alter):
${input.sources.map((source) => `- ${source.title} — ${source.url}`).join("\n") || "(none)"}
${input.citations.length > 0 ? input.citations.map((citation) => `- MUST KEEP LINK: [${citation.label}](${citation.url})`).join("\n") : ""}

ORIGINAL CHAPTER (rewrite in the creator's voice):
${truncate(input.markdown, 12_000)}

HARD RULES
- Keep every fact, number, source link, heading, table, checklist, and step. Change voice only.
- Preserve every inline markdown link exactly. Never add a new link, source, statistic, or quote.
- Keep the same section order and the same actionable structure. Do not add an introduction or a recap.
- Do not add creator catchphrases as claims about the creator's results or audience size.
- Never use these phrases: ${BANNED_PHRASES.join(", ")}.
- Return markdown only, no code fences, no commentary.`;
}

const BARE_URL = /(?<![(<\[])\bhttps?:\/\/[^\s<>)\]]+/gi;

/** Strips placeholder tokens from an adapted chapter. */
export function stripPlaceholders(markdown: string): string {
  return (markdown ?? "")
    .replace(BRACKET_PLACEHOLDER, "")
    .replace(CURLY_PLACEHOLDER, "")
    .replace(ANGLE_PLACEHOLDER, "")
    .replace(TODO_PLACEHOLDER, "")
    .replace(/\[(?:source|link|insert url)\]\([^)]*\)/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Keeps only verified bare URLs, leaving markdown links to the citation pass. */
export function stripBareUnknownUrls(markdown: string, sources: VerifiedSource[]): string {
  const allowed = new Set(sources.map((source) => canonicalizeUrl(source.url)));
  return (markdown ?? "").replace(BARE_URL, (url) => {
    return allowed.has(canonicalizeUrl(url)) ? url : "";
  });
}

/**
 * Restores any verified citation the rewrite dropped. Voice adaptation must
 * never quietly delete the evidence a reader relies on.
 */
export function ensureCitations(
  markdown: string,
  citations: Citation[],
): { markdown: string; restored: Citation[] } {
  const missing = citations.filter((citation) => !markdown.includes(citation.url));
  if (missing.length === 0) return { markdown, restored: [] };
  const block = `\n\n## Sources\n${missing
    .map((citation) => `- [${citation.label}](${citation.url})`)
    .join("\n")}`;
  return { markdown: `${markdown.trimEnd()}${block}\n`, restored: missing };
}

export interface AdaptedChapter {
  markdown: string;
  citations: Citation[];
  restoredCitations: number;
}

/** Full sanitization pipeline for one adapted chapter. */
export function sanitizeAdaptedChapter(
  rawMarkdown: string,
  sources: VerifiedSource[],
  originalCitations: Citation[],
): AdaptedChapter {
  const cleaned = stripPlaceholders(
    (rawMarkdown ?? "")
      .trim()
      .replace(/^```(?:markdown|md)?\s*/i, "")
      .replace(/\s*```$/i, ""),
  );
  const withoutUnknown = stripUnknownLinks(cleaned, sources);
  const withoutBare = stripBareUnknownUrls(withoutUnknown, sources);
  const { markdown, restored } = ensureCitations(withoutBare, originalCitations);
  return {
    markdown,
    citations: originalCitations,
    restoredCitations: restored.length,
  };
}
