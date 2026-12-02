import type { EbookOutline, ResearchIdea, ThemeId, VerifiedSource } from "@/lib/types";
import { truncate } from "@/lib/text";
import { paletteFor } from "@/lib/themePalettes";

export const BANNED_PHRASES = [
  "delve",
  "tapestry",
  "in today's fast-paced world",
  "unlock your potential",
  "game-changer",
  "navigate the landscape",
  "in this chapter",
  "it's important to note",
  "at the end of the day",
  "with that in mind",
  "now that you",
  "let's dive in",
  "in conclusion",
  "all in all",
  "the bottom line is",
];

export const RESEARCH_SYSTEM = `You are a ruthless market research analyst for digital products.
You receive live search evidence collected seconds ago. You must use ONLY that evidence.

HARD RULES
- Never invent a URL, quote, price, product, statistic, or platform.
- Every URL you output must be copied character-for-character from the evidence list.
- If the evidence does not support a field, return an empty string or empty array. Never fill gaps with plausible-sounding fiction.
- Quotes must be verbatim snippets from the evidence, not paraphrases.
- Score demand and competition from the amount and strength of evidence, not optimism.
- Output valid JSON only. No markdown fences, no commentary.`;

export function buildResearchPrompt(seed: string, digest: string): string {
  return `NICHE OR SEED: "${seed}"
TODAY: ${new Date().toISOString().slice(0, 10)}

LIVE EVIDENCE (the only allowed sources):
${digest || "(no evidence returned)"}

Return exactly 4 product angles as JSON:
{
  "ideas": [
    {
      "topic": "specific product angle, max 14 words",
      "demand_score": 1-100,
      "competition_score": 1-100,
      "opportunity_verdict": "one sentence naming the gap or the risk",
      "target_buyer": "one specific person with a situation, not a demographic",
      "core_pain": "the concrete problem in their own words",
      "core_promise": "the measurable outcome the product delivers",
      "before_state": "what their life looks like before",
      "after_state": "what changes after following the guide",
      "real_buyer_quotes": [
        { "quote": "verbatim snippet", "source_url": "exact URL from evidence", "platform": "Reddit" }
      ],
      "existing_paid_products": [
        { "title": "real listing title", "price_hint": "price only if shown in evidence, else 'Price not listed'", "platform": "Etsy", "url": "exact URL from evidence" }
      ],
      "verified_sources": [
        { "title": "real page title", "url": "exact URL from evidence", "summary": "one factual sentence from the snippet" }
      ]
    }
  ]
}

Rules for the angles:
- Each angle must solve a different concrete problem. No four rewrites of one idea.
- Prefer angles where people already pay for a mediocre solution.
- demand_score and competition_score must be integers.
- Include at least one real quote and one verified source per angle when the evidence allows it.
- Never use these phrases: ${BANNED_PHRASES.join(", ")}.`;
}

export const PLAN_SYSTEM = `You are an editorial director who ships actionable digital guides, not fluffy ebooks.
Every chapter must teach one concrete mechanism the reader can execute today.
No introductions about the industry, no "why this matters" padding, no motivational filler.
Output valid JSON only.`;

export function buildPlanPrompt(input: {
  idea: ResearchIdea;
  sources: VerifiedSource[];
}): string {
  const { idea, sources } = input;
  return `PRODUCT ANGLE: ${idea.topic}
TARGET BUYER: ${idea.target_buyer}
CORE PAIN: ${idea.core_pain}
CORE PROMISE: ${idea.core_promise}
BEFORE: ${idea.before_state}
AFTER: ${idea.after_state}

VERIFIED SOURCES (only these may be cited later):
${sources.map((source) => `- ${source.title} — ${source.url}`).join("\n") || "(none)"}

Design an 8-10 chapter blueprint as JSON:
{
  "title": "punchy, specific book title, no colon cliché",
  "subtitle": "the outcome plus the timeframe or mechanism",
  "target_buyer": "one sentence",
  "core_promise": "one measurable sentence",
  "chapters": [
    {
      "index": 1,
      "title": "verb-led or outcome-led chapter title",
      "summary": "what the reader can do after this chapter",
      "key_takeaways": ["2-4 concrete takeaways"],
      "action_checklist": ["3-6 executable steps"]
    }
  ],
  "bonus": "one sentence describing the printable tracker"
}

Structure requirements:
- 8 to 10 chapters. Chapter 1 starts with the first action, not background.
- Each chapter covers a distinct mechanism: setup, offer/positioning, pricing, delivery, traffic, conversion, retention, or operations.
- Chapter titles must not be generic ("Introduction", "Conclusion", "Why This Matters", "Final Thoughts").
- The final chapter must be a 14-Day Action Plan & Printable Tracker with day-by-day execution.
- key_takeaways and action_checklist must be specific to this buyer, never generic advice.`;
}

export const WRITE_SYSTEM = `You are a senior nonfiction writer producing a paid digital guide.
Voice: direct, concrete, calm. Write like a skilled practitioner explaining the work to a peer, not like a marketing brochure.
When the chapter brief explicitly asks for a visual framework, you may include exactly one inline SVG diagram inside the markdown.

HARD RULES
- 900-1400 words for this chapter. Every paragraph must add a fact, a step, an example, or a decision.
- Keep paragraphs short: usually two to four sentences. Vary sentence length. Prefer plain nouns and verbs.
- Open with the work, not with an announcement. Never restate the chapter title or explain what the chapter will cover.
- Do not end with a summary, a motivational send-off, or a formulaic bridge. Stop on the last concrete action or decision.
- Never invent statistics, studies, quotes, prices, or URLs.
- Cite only the verified sources provided, as inline markdown links: [short label](exact url). If no source fits, cite nothing.
- No phrases from this banned list: ${BANNED_PHRASES.join(", ")}.
- Use markdown: ## subheads, short lists, at least one table or checklist where it genuinely helps.
- Address the reader as "you". Never mention being an AI, a model, or a prompt.
- Return markdown only. No JSON, no code fences around the whole answer.`;

export function buildChapterPrompt(input: {
  outline: EbookOutline;
  chapterIndex: number;
  targetBuyer: string;
  corePromise: string;
  theme: ThemeId;
  previousChapters: string[];
  sources: VerifiedSource[];
  researchNotes?: string;
}): string {
  const palette = paletteFor(input.theme);
  const chapter = input.outline.chapters.find((item) => item.index === input.chapterIndex);
  const next = input.outline.chapters.find((item) => item.index === input.chapterIndex + 1);
  if (!chapter) throw new Error(`Chapter ${input.chapterIndex} is not in the outline.`);

  return `BOOK: ${input.outline.title} — ${input.outline.subtitle}
BUYER: ${input.targetBuyer}
PROMISE: ${input.corePromise}

CHAPTER ${chapter.index} OF ${input.outline.chapters.length}: ${chapter.title}
WHAT THIS CHAPTER MUST DELIVER: ${chapter.summary}
REQUIRED TAKEAWAYS: ${chapter.key_takeaways.join(" | ")}
REQUIRED ACTIONS: ${chapter.action_checklist.join(" | ")}
${next ? `NEXT CHAPTER (context only — do not announce, preview, or summarize it): ${next.title}` : "This is the final chapter: close with the 14-day execution rhythm."}
${input.previousChapters.length > 0 ? `ALREADY WRITTEN: ${input.previousChapters.join(" | ")} — do not repeat their content.` : "This is the first chapter: start with the first action immediately."}

VERIFIED SOURCES YOU MAY CITE:
${input.sources.map((source) => `- ${truncate(source.title, 120)} — ${source.url}`).join("\n") || "(none — cite nothing)"}
${input.researchNotes ? `\nBUYER LANGUAGE FROM RESEARCH (use sparingly, do not quote as fact): ${truncate(input.researchNotes, 500)}` : ""}

VISUAL FRAMEWORK (optional, only when this chapter teaches a process, comparison, decision, or repeatable framework):
- Include exactly one self-contained SVG immediately before the final bridge sentence.
- Start exactly like this: <svg viewBox="0 0 680 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="...">
- Put <title>...</title> as the first child for accessibility.
- Presentation attributes only. No <script>, <style>, href, external images, foreignObject, or event handlers.
- Use this exact palette: accent ${palette.accent}; ink ${palette.ink}; muted ${palette.muted}; soft ${palette.soft}; paper ${palette.paper}.
- Clean sans-serif labels only: font-family="Helvetica, Arial, sans-serif", font-size 12-18, at most 6 labels of 2-4 words.
- Keep every shape and label inside 0 0 680 220. Use rects, circles, paths, lines, text, and arrows made from lines/polygons.
- If this chapter is purely narrative, omit the SVG entirely.

RHYTHM CHECK BEFORE YOU FINISH
- No section opens by announcing itself ("In this section…", "Now let's look at…").
- No repeated transition tics between sections. Move directly to the next concrete idea.
- End on the final action, not a recap or a bow.

Write the chapter now in markdown.`;
}
