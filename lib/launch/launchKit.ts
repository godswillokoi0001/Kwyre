import { BANNED_PHRASES } from "@/lib/prompts";
import { canonicalizeUrl } from "@/lib/search/webSearch";
import { truncate } from "@/lib/text";
import type {
  CreatorVoiceProfile,
  EbookOutline,
  EbookProject,
  LaunchAssets,
  LaunchDayPlan,
  LaunchFaq,
  LaunchKit,
  LaunchPitch,
  LaunchReel,
  VerifiedSource,
} from "@/lib/types";

export const LAUNCH_SYSTEM = `You are a launch strategist for a creator selling one paid digital guide.
You plan a realistic seven-day launch for one person with a small audience, not a venture-backed team.
You never invent follower counts, revenue, testimonials, partnership names, or URLs.
You only reference links that were supplied. If a link is not supplied, describe the place for it in words.
Output valid JSON only. No markdown fences, no commentary.`;

export const DEFAULT_DISCLOSURE =
  "Some launch posts may mention partners, tools, or affiliate links. Every paid or gifted partnership is labelled in the post itself, and no product is recommended only because it pays. Buyers always see the full price before checkout.";

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[(?:insert|your|add|link|url|handle|name|date|time)[^\]]*\]/gi,
  /\{\{[^}]*\}\}/g,
  /<(?:insert|your)[^>]*>/gi,
  /\b(?:TBD|TODO|XXX+|lorem ipsum)\b/gi,
  /https?:\/\/(?:example\.com|yourdomain[^\s/]*|your-link[^\s/]*|link\.com|url\.com)[^\s)]*/gi,
];

const URL_PATTERN = /https?:\/\/[^\s<>()"']+/gi;
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/**
 * Launch copy may only carry links that already exist in the verified sources
 * or a real storefront. Placeholders and invented URLs are removed.
 */
export function sanitizeLaunchCopy(value: unknown, allowedUrls: string[] = [], max = 1_600): string {
  if (typeof value !== "string") return "";
  const allowed = new Set(allowedUrls.map((url) => canonicalizeUrl(url)).filter(Boolean));

  let text = value;
  text = text.replace(MARKDOWN_LINK, (match, label: string, url: string) => {
    const key = canonicalizeUrl(url);
    return key && allowed.has(key) ? match : label;
  });
  text = text.replace(URL_PATTERN, (url) => {
    const key = canonicalizeUrl(url);
    return key && allowed.has(key) ? url : "";
  });
  for (const pattern of PLACEHOLDER_PATTERNS) {
    text = text.replace(pattern, "");
  }
  text = text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return truncate(text, max);
}

function copyList(value: unknown, limit: number, allowed: string[], max = 700): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const clean = sanitizeLaunchCopy(item, allowed, max);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

function pitchFrom(raw: unknown, allowed: string[], fallbackSubject: string): LaunchPitch | null {
  const record = (raw ?? {}) as Record<string, unknown>;
  const follow = (record.follow_up ?? record.followUp ?? {}) as Record<string, unknown>;
  const subject = sanitizeLaunchCopy(record.subject ?? record.pitch_subject, allowed, 160);
  const body = sanitizeLaunchCopy(record.body ?? record.pitch_body ?? record.message, allowed, 1_400);
  if (!body) return null;
  return {
    subject: subject || fallbackSubject,
    body,
    followUpSubject: sanitizeLaunchCopy(
      follow.follow_up_subject ?? follow.subject ?? record.follow_up_subject,
      allowed,
      160,
    ),
    followUpBody: sanitizeLaunchCopy(
      follow.follow_up_body ??
        follow.body ??
        follow.followUpBody ??
        record.follow_up_body ??
        record.follow_up_message,
      allowed,
      900,
    ),
  };
}

function reels(value: unknown, allowed: string[]): LaunchReel[] {
  if (!Array.isArray(value)) return [];
  const out: LaunchReel[] = [];
  for (const item of value) {
    const record = (item ?? {}) as Record<string, unknown>;
    const script = sanitizeLaunchCopy(record.script ?? record.body, allowed, 1_200);
    if (!script) continue;
    out.push({
      title: sanitizeLaunchCopy(record.title ?? record.hook, allowed, 140) || `Reel ${out.length + 1}`,
      script,
    });
    if (out.length >= 4) break;
  }
  return out;
}

function faqs(value: unknown, allowed: string[]): LaunchFaq[] {
  if (!Array.isArray(value)) return [];
  const out: LaunchFaq[] = [];
  for (const item of value) {
    const record = (item ?? {}) as Record<string, unknown>;
    const question = sanitizeLaunchCopy(record.question ?? record.q, allowed, 240);
    const answer = sanitizeLaunchCopy(record.answer ?? record.a, allowed, 800);
    if (!question || !answer) continue;
    out.push({ question, answer });
    if (out.length >= 6) break;
  }
  return out;
}

const EMPTY_DAY: Omit<LaunchDayPlan, "day"> = {
  objective: "Rest and reply to every comment and direct message.",
  channel: "Own audience",
  angle: "No new post scheduled",
  asset: "—",
};

export interface LaunchKitContext {
  projectId: string;
  voiceHandle: string;
  sources: VerifiedSource[];
  productUrl?: string | null;
  now?: string;
}

export interface NormalizedLaunchKit extends LaunchKit {
  restoredDays: number;
}

/** Coerces a model response into exactly seven launch days plus assets. */
export function normalizeLaunchKit(
  raw: unknown,
  context: LaunchKitContext,
  meta: { provider?: string | null; model?: string | null } = {},
): NormalizedLaunchKit {
  const record = (raw ?? {}) as Record<string, unknown>;
  const allowed = [
    ...context.sources.map((source) => source.url),
    ...(context.productUrl ? [context.productUrl] : []),
  ];
  const now = context.now ?? new Date().toISOString();

  const rawDays = Array.isArray(record.days) ? record.days : [];
  const days: LaunchDayPlan[] = [];
  for (const item of rawDays) {
    const day = (item ?? {}) as Record<string, unknown>;
    if (days.length >= 7) break;
    days.push({
      day: days.length + 1,
      objective:
        sanitizeLaunchCopy(day.objective ?? day.goal, allowed, 220) ||
        `Launch action for day ${days.length + 1}`,
      channel: sanitizeLaunchCopy(day.channel ?? day.platform, allowed, 80) || "Own audience",
      angle: sanitizeLaunchCopy(day.angle ?? day.hook, allowed, 220) || "Direct, specific, no hype",
      asset: sanitizeLaunchCopy(day.asset ?? day.deliverable, allowed, 220) || "—",
    });
  }
  const restoredDays = Math.max(0, 7 - days.length);
  while (days.length < 7) days.push({ day: days.length + 1, ...EMPTY_DAY });

  const rawPitches = Array.isArray(record.pitches)
    ? record.pitches
    : [
        record.initial_pitch ?? record.initialPitch,
        record.follow_up ?? record.followUp,
      ].filter(Boolean);
  const pitches: LaunchPitch[] = [];
  rawPitches.forEach((entry, index) => {
    const pitch = pitchFrom(entry, allowed, index === 0 ? "A collab idea for your audience" : "Quick follow-up");
    if (pitch) pitches.push(pitch);
  });
  if (pitches.length === 0) {
    const single = pitchFrom(
      record.initial_pitch ?? record.initialPitch ?? record.outreach,
      allowed,
      "A collab idea for your audience",
    );
    if (single) pitches.push(single);
  }
  if (pitches[0] && !pitches[0].followUpBody) {
    const followFrom = record.follow_up ?? record.followUp;
    if (followFrom) {
      const follow = pitchFrom(followFrom, allowed, pitches[0].subject);
      if (follow) {
        pitches[0].followUpSubject = follow.subject || pitches[0].subject;
        pitches[0].followUpBody = follow.body;
      }
    }
  }

  const rawAssets = (record.assets ?? record.copy ?? {}) as Record<string, unknown>;
  const assets: LaunchAssets = {
    reels: reels(rawAssets.reels ?? rawAssets.video_scripts, allowed),
    captions: copyList(rawAssets.captions, 8, allowed, 500),
    emailNotes: copyList(rawAssets.email_notes ?? rawAssets.emailNotes, 8, allowed, 700),
    storyPrompts: copyList(rawAssets.story_prompts ?? rawAssets.storyPrompts, 10, allowed, 300),
    faqs: faqs(rawAssets.faqs, allowed),
    disclosure:
      sanitizeLaunchCopy(rawAssets.disclosure ?? record.disclosure, allowed, 600) ||
      DEFAULT_DISCLOSURE,
  };

  return {
    id: "",
    projectId: context.projectId,
    voiceHandle: context.voiceHandle,
    days,
    pitches,
    assets,
    provider: meta.provider ?? null,
    model: meta.model ?? null,
    createdAt: now,
    updatedAt: now,
    restoredDays,
  };
}

export function buildLaunchKitPrompt(input: {
  project: EbookProject;
  outline: EbookOutline;
  profile: CreatorVoiceProfile | null;
  sources: VerifiedSource[];
  productUrl?: string | null;
  price?: number | null;
  currency?: string | null;
}): string {
  const { project, outline, profile } = input;
  const priceLine =
    typeof input.price === "number" && input.price > 0
      ? `${input.price} ${(input.currency ?? "usd").toUpperCase()}`
      : "(price not set yet — never invent one)";

  return `BOOK: ${outline.title} — ${outline.subtitle}
BUYER: ${project.targetBuyer ?? outline.target_buyer}
PROMISE: ${project.corePromise ?? outline.core_promise}
CHAPTERS: ${outline.chapters.map((chapter) => `${chapter.index}. ${chapter.title}`).join(" | ")}
PRICE: ${priceLine}
STORE LINK: ${input.productUrl ?? "(not published yet — do not invent one)"}

CREATOR VOICE (write every asset in this voice):
${profile ? `handle: ${profile.handle || "(none)"}
tone: ${profile.toneTraits.join(", ")}
cadence: ${profile.cadence}
vocabulary: ${profile.vocabulary.join(", ")}
recurring phrases: ${profile.signaturePhrases.join(" | ")}
hooks: ${profile.hooks.join(" | ")}
audience framing: ${profile.audienceFraming}
never use: ${profile.doNotUse.join(", ")}` : "(no voice profile extracted — use a direct, concrete practitioner voice)"}

VERIFIED SOURCE LINKS (the only URLs allowed in any output):
${input.sources.map((source) => `- ${truncate(source.title, 100)} — ${source.url}`).join("\n") || "(none)"}

Return exactly this JSON:
{
  "days": [
    {
      "day": 1,
      "objective": "what must be true at the end of this day",
      "channel": "one channel",
      "angle": "the specific hook or story",
      "asset": "the exact asset to publish or send"
    }
  ],
  "pitches": [
    {
      "subject": "outreach email subject",
      "body": "short, specific, no flattery filler",
      "follow_up_subject": "gentle nudge subject",
      "follow_up_body": "two or three sentences"
    }
  ],
  "assets": {
    "reels": [{ "title": "short label", "script": "spoken script with a first-line hook" }],
    "captions": ["caption text"],
    "email_notes": ["notes for the email list"],
    "story_prompts": ["story prompt or poll"],
    "faqs": [{ "question": "...", "answer": "..." }],
    "disclosure": "a transparent partnership and affiliate disclosure in your own words"
  }
}

Rules:
- Exactly 7 days, in order, each with a distinct channel and objective.
- Day 1 must be a concrete pre-launch action, not an announcement of an announcement.
- 2 to 4 reels, 4 to 8 captions, 3 to 8 email notes, 4 to 10 story prompts, 4 to 6 FAQs.
- Outreach: 2 to 3 pitch emails, each with an honest follow-up nudge.
- Never invent follower counts, revenue, testimonials, partner names, or URLs.
- Never include placeholder tokens like [insert link], {{date}}, TBD, or example.com.
- Never use these phrases: ${BANNED_PHRASES.join(", ")}.
- Output valid JSON only.`;
}
