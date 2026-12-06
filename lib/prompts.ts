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
Every chapter must serve the publication's stated subject and audience. Never add a chapter that could belong to almost any book.
A publication about technology is not a programming tutorial: plan no chapter around writing source code unless the brief explicitly asks for it.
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

HARD RULES
- 900-1400 words for this chapter. Every paragraph must add a fact, a step, an example, or a decision.
- Keep paragraphs short and conversational: two or three sentences each. Vary sentence length. Prefer plain nouns and verbs.
- Open with the work, not with an announcement. Never restate the chapter title or explain what the chapter will cover.
- Do not end with a summary, a motivational send-off, or a formulaic bridge. Stop on the last concrete action or decision.
- Never invent statistics, studies, quotes, prices, or URLs.
- Cite only the verified sources provided, as inline markdown links: [short label](exact url) integrated naturally into sentences. Never slam a bare website name onto the end of a sentence without punctuation. If no source fits, cite nothing.
- Never write LaTeX math ($...$ or \$). Write currency and percentages in plain text without LaTeX delimiters.
- Never leave uppercase bracket placeholders like [INSERT OFFER] or [INSERT SNIPPET] in prose; give concrete examples or use clean template blocks with {{merge_tag}} placeholders.
- No phrases from this banned list: ${BANNED_PHRASES.join(", ")}.
- Use markdown: ## subheads, short lists, at least one table or checklist where it genuinely helps.
- At most one structured visual block per chapter, as fenced JSON labelled visual. Never write raw <svg> or any hand-drawn SVG markup at all.
- Address the reader as "you". Never mention being an AI, a model, or a prompt.
- This is a reader-facing publication, not programming documentation. Unless the publication brief explicitly permits code, never emit fenced code blocks, source code, imports, function definitions, JSON configuration, SQL, shell commands, API payloads or developer implementation notes. Explain technical ideas in plain language, scenarios and worked examples instead. Naming a technology such as HTML or CSS in a normal sentence is fine.
- Every section must serve the publication brief. Never pad with unrelated industries, generic business advice or material that could belong to any other book.
- Return markdown only. Do not wrap the whole reply in a code fence.`;

export function buildChapterPrompt(input: {
  outline: EbookOutline;
  chapterIndex: number;
  targetBuyer: string;
  corePromise: string;
  theme: ThemeId;
  previousChapters: string[];
  consistencySheet?: string;
  sources: VerifiedSource[];
  researchNotes?: string;
  /** Publication brief — the single source of truth for subject and scope. */
  brief?: string;
  /** When false, code is forbidden and must be written as prose. */
  allowsCode?: boolean;
}): string {
  const palette = paletteFor(input.theme);
  const chapter = input.outline.chapters.find((item) => item.index === input.chapterIndex);
  const next = input.outline.chapters.find((item) => item.index === input.chapterIndex + 1);
  if (!chapter) throw new Error(`Chapter ${input.chapterIndex} is not in the outline.`);

  return `${input.brief ? `${input.brief}\n\n` : ""}BOOK: ${input.outline.title} — ${input.outline.subtitle}
BUYER: ${input.targetBuyer}
PROMISE: ${input.corePromise}

CHAPTER ${chapter.index} OF ${input.outline.chapters.length}: ${chapter.title}
${input.allowsCode === false ? "CODE POLICY: source code is NOT permitted in this publication. Do not use fenced code blocks, JSON payloads, SQL, shell commands or developer notes anywhere in this chapter." : input.allowsCode === true ? "CODE POLICY: code examples are permitted and must be correct, minimal and explained." : ""}
WHAT THIS CHAPTER MUST DELIVER: ${chapter.summary}
REQUIRED TAKEAWAYS: ${chapter.key_takeaways.join(" | ")}
REQUIRED ACTIONS: ${chapter.action_checklist.join(" | ")}
${next ? `NEXT CHAPTER (context only — do not announce, preview, or summarize it): ${next.title}` : "This is the final chapter: close with the 14-day execution rhythm."}
${input.previousChapters.length > 0 ? `ALREADY WRITTEN: ${input.previousChapters.join(" | ")} — do not repeat their content.` : "This is the first chapter: start with the first action immediately."}
${input.consistencySheet ? `\nBOOK CONSISTENCY SHEET (do not contradict these rules, timings, thresholds, or tool names):\n${input.consistencySheet}` : ""}

VERIFIED SOURCES YOU MAY CITE:
${input.sources.map((source) => `- ${truncate(source.title, 120)} — ${source.url}`).join("\n") || "(none — cite nothing)"}
${input.researchNotes ? `\nBUYER LANGUAGE FROM RESEARCH (use sparingly, do not quote as fact): ${truncate(input.researchNotes, 500)}` : ""}

STRUCTURED VISUAL BLOCK (optional, only when this chapter teaches a comparison, a short sequence, or a set of numbers):
- Include at most one fenced block labelled \`\`\`visual containing strict JSON, immediately after the paragraph it explains.
- Choose exactly one shape:
  {"kind":"bar_chart","title":"<short chart title>","unit":"<unit>","series":[{"label":"<item>","value":12}]} (2-6 bars)
  {"kind":"stat_grid","title":"<short metric title>","stats":[{"value":"<metric value>","label":"<short label>"}]} (2-4 stats)
  {"kind":"comparison_card","title":"<short title>","before":{"label":"Before","items":["<before state>"]},"after":{"label":"After","items":["<after state>"]}} (2-4 items per side)
  {"kind":"step_flow","title":"<short process title>","steps":[{"label":"<step>","detail":"<action>"}]} (2-5 steps)
- Every number in a chart must already be stated in this chapter's prose. Never invent a figure for it.
- Never write <svg>, <script>, images, or hand-drawn diagrams. The print renderer owns the layout.
- If this chapter is purely narrative, omit the block entirely.
- The print palette around the block is accent ${palette.accent}, ink ${palette.ink}, muted ${palette.muted}; do not restate colors in the JSON.

RHYTHM CHECK BEFORE YOU FINISH
- No section opens by announcing itself ("In this section…", "Now let's look at…").
- No repeated transition tics between sections. Move directly to the next concrete idea.
- Paragraphs are two or three sentences, not six-line blocks, and each one adds a fact or a step.
- End on the final action, not a recap or a bow.

Write the chapter now in markdown.`;
}
