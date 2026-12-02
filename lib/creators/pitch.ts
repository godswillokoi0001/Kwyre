import { sanitizeLaunchCopy } from "@/lib/launch/launchKit";
import { BANNED_PHRASES } from "@/lib/prompts";
import { truncate } from "@/lib/text";
import type {
  CreatorLead,
  CreatorPitch,
  CreatorVoiceProfile,
  EbookOutline,
  EbookProject,
} from "@/lib/types";
import { clampDm } from "./links";

export const PITCH_SYSTEM = `You write short, human partnership pitches for a creator selling one paid digital guide.
You write like a specific person who did the work, not like an agency or a growth hacker.
You never invent results, audience numbers, testimonials, links, or claims about the creator's content.
You never use flattery filler. You never pretend to have read something you were not given.
Output valid JSON only. No markdown fences, no commentary.`;

export function buildPitchPrompt(input: {
  lead: CreatorLead;
  project: EbookProject;
  outline: EbookOutline | null;
  profile: CreatorVoiceProfile | null;
  storeUrl?: string | null;
}): string {
  const { lead, project, outline } = input;
  const chapters = (outline ?? project.outline)?.chapters ?? [];

  return `CREATOR (public profile facts only):
name: ${lead.name || "(not stated)"}
handle: ${lead.handle}
platform: ${lead.platform}
niche: ${lead.niche}
bio snippet: ${truncate(lead.bioSnippet, 500) || "(no bio available)"}
followers: ${lead.followerHint ? `${lead.followerHint} (do not mention this number in the copy)` : "(unknown — never mention)"}
profile: ${lead.profileUrl}

MY PRODUCT:
title: ${outline?.title ?? project.outline?.title ?? project.selectedTopic ?? "Untitled guide"}
subtitle: ${outline?.subtitle ?? ""}
buyer: ${project.targetBuyer ?? outline?.target_buyer ?? ""}
promise: ${project.corePromise ?? outline?.core_promise ?? ""}
chapters: ${chapters.length}
store link: ${input.storeUrl ?? "(none — do not invent a link)"}

MY VOICE (match this tone, do not describe it):
${input.profile ? `tone: ${input.profile.toneTraits.join(", ")}
cadence: ${input.profile.cadence}
recurring phrases: ${input.profile.signaturePhrases.join(" | ") || "(none)"}
never use: ${input.profile.doNotUse.join(", ") || "(none)"}` : "direct, concrete, calm; short sentences"}

Write this JSON:
{
  "email_subject": "specific subject, max 9 words, no clickbait",
  "email_body": "120-170 words. One concrete observation tied to the bio, one sentence on what the guide does, one small free-value offer, one clear ask. Sign as 'Sam' only if a name is given, otherwise no signature.",
  "follow_up_subject": "short, same thread feel",
  "follow_up_body": "40-70 words, gentle, adds one new detail, easy to decline",
  "dm_message": "under 300 characters, casual, no links unless a store link is supplied"
}

HARD RULES
- Never invent a link. Only the supplied store link may appear, and only in the email body.
- Never mention follower counts, revenue, or results.
- No flattery openers ("I love your content", "Big fan", "Huge fan").
- No fake familiarity, no "I've been following you for years".
- No phrases from this list: ${BANNED_PHRASES.join(", ")}.
- No placeholder tokens: [Name], {{date}}, TBD, example.com.
- Output valid JSON only.`;
}

export interface NormalizedPitch extends CreatorPitch {
  removedLinks: number;
}

/** Sanitizes every pitch field: no unverified links, placeholders, or empty copy. */
export function normalizePitch(
  raw: unknown,
  context: {
    projectId: string;
    allowedUrls: string[];
    provider?: string | null;
    model?: string | null;
    now?: string;
  },
): NormalizedPitch {
  const record = (raw ?? {}) as Record<string, unknown>;
  const allowed = context.allowedUrls.filter(Boolean);
  const read = (key: string, max: number) =>
    sanitizeLaunchCopy(record[key as keyof typeof record], allowed, max);

  const emailBody = read("email_body", 2_400) || read("emailBody", 2_400);
  if (!emailBody) throw new Error("The pitch generator returned an empty email.");

  const subject =
    read("email_subject", 140) || read("emailSubject", 140) || "A collab idea for your audience";
  const followUpBody = read("follow_up_body", 1_200) || read("followUpBody", 1_200);
  const followUpSubject =
    read("follow_up_subject", 140) || read("followUpSubject", 140) || subject;
  const dm =
    read("dm_message", 500) || read("dmMessage", 500) || "Quick collab idea if you are open to it.";

  const countLinks = (value: string) => (value.match(/https?:\/\//g) ?? []).length;
  const removedLinks =
    countLinks(String(record.email_body ?? "")) +
    countLinks(String(record.follow_up_body ?? "")) -
    countLinks(emailBody) -
    countLinks(followUpBody);

  return {
    projectId: context.projectId,
    emailSubject: truncate(subject, 140),
    emailBody,
    followUpSubject: truncate(followUpSubject, 140),
    followUpBody,
    dmMessage: clampDm(dm, 320),
    provider: context.provider ?? "",
    model: context.model ?? "",
    generatedAt: context.now ?? new Date().toISOString(),
    removedLinks: Math.max(0, removedLinks),
  };
}
