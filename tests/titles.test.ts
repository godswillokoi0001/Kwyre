import { describe, expect, it } from "vitest";
import {
  buildTitlePrompt,
  isClicheTitle,
  normalizeTitleCandidates,
  TITLE_FORMULAS,
  validateSelectedSubtitle,
  validateSelectedTitle,
} from "@/lib/titles";
import { parseJsonLoose } from "@/lib/llm/normalize";
import type { ResearchIdea } from "@/lib/types";

const idea: ResearchIdea = {
  id: "idea-1",
  topic: "Pricing digital downloads for first-time Etsy sellers",
  demand_score: 78,
  competition_score: 42,
  opportunity_verdict: "Buyers need a practical pricing system.",
  target_buyer: "First-time Etsy sellers with a small digital product catalog",
  core_pain: "They do not know how to price their downloads.",
  core_promise: "Set a defensible price for every listing.",
  before_state: "Guessing at prices",
  after_state: "Using consistent price points",
  real_buyer_quotes: [],
  existing_paid_products: [],
  verified_sources: [],
};

function candidates() {
  return {
    candidates: TITLE_FORMULAS.map((formula, index) => ({
      title: [
        "Price Your First Etsy Downloads",
        "Why Lower Prices Can Cost Etsy Sellers",
        "The 7-Listing Price Check",
        "From Guesswork to Confident Pricing",
        "A Pricing System for New Etsy Sellers",
      ][index],
      subtitle: [
        "Set prices that protect your first Etsy shop's margin.",
        "Price new listings without racing to the bottom.",
        "Replace competitor copying with a cost-first method.",
        "Finish a 7-check price sheet for your first downloads.",
        "Stop guessing at prices and publish with confidence.",
      ][index],
      formula,
      scores: { curiosity: 70 + index, buyDesire: 75, specificity: 80 },
      rationale: "It connects a concrete buyer problem to a clear result.",
    })),
  };
}

describe("Title Lab helpers", () => {
  it("repairs reasoning wrappers, fences, curly delimiters, embedded quotes, and trailing commas", () => {
    let response = JSON.stringify(candidates())
      .replace('"candidates":', "“candidates”:")
      .replace(/"title":/g, "‘title’:")
      .replace("clear result.", 'the "clear" result.')
      .replace(/\]\}$/, ",],}");
    response = `<think>internal reasoning</think>\nThe result:\n\`\`\`json\n${response}\n\`\`\`\nDone.`;

    const parsed = parseJsonLoose<unknown>(response);
    const normalized = normalizeTitleCandidates(parsed);

    expect(normalized).toHaveLength(5);
    expect(normalized[0].rationale).toContain('"clear"');
  });

  it("requests five formula-distinct candidates and sharper regeneration avoids old titles", () => {
    const prompt = buildTitlePrompt({
      idea,
      sharper: true,
      previousTitles: ["An earlier title"],
    });
    expect(prompt).toContain("exactly five ebook title-and-subtitle pairs");
    expect(prompt).toContain("REGENERATE SHARPER");
    expect(prompt).toContain("An earlier title");
    expect(TITLE_FORMULAS.every((formula) => prompt.includes(formula))).toBe(true);
  });

  it("normalizes five distinct, complete title candidates", () => {
    expect(normalizeTitleCandidates(candidates())).toHaveLength(5);
  });

  it("rejects clichés, repeated formulas, and invalid score values", () => {
    const generic = candidates();
    generic.candidates[0].title = "The Ultimate Guide";
    expect(() => normalizeTitleCandidates(generic)).toThrow(/generic/);

    const genericSubtitle = candidates();
    genericSubtitle.candidates[0].subtitle = "A Practical Step-by-Step System";
    expect(() => normalizeTitleCandidates(genericSubtitle)).toThrow(/generic/);

    const duplicateFormula = candidates();
    duplicateFormula.candidates[1].formula = duplicateFormula.candidates[0].formula;
    expect(() => normalizeTitleCandidates(duplicateFormula)).toThrow(/generic/);

    const repeatedTitle = candidates();
    repeatedTitle.candidates[1].title = repeatedTitle.candidates[0].title.toLowerCase();
    expect(() => normalizeTitleCandidates(repeatedTitle)).toThrow(/generic/);
    expect(() => normalizeTitleCandidates(candidates(), ["Price Your First Etsy Downloads"])).toThrow(
      /generic/,
    );

    const invalidScore = candidates();
    invalidScore.candidates[0].scores.curiosity = 101;
    expect(() => normalizeTitleCandidates(invalidScore)).toThrow(/whole numbers/);
  });

  it("filters cliché titles and validates custom title length", () => {
    expect(isClicheTitle("The Ultimate Guide to Etsy")).toBe(true);
    expect(isClicheTitle("Pricing Digital Downloads for Etsy Sellers")).toBe(false);
    expect(validateSelectedTitle("The Complete Guide to Etsy")).toBeNull();
    expect(validateSelectedTitle("Price Etsy Downloads")).toBe("Price Etsy Downloads");
    expect(validateSelectedSubtitle("A Practical Step-by-Step System")).toBeNull();
    expect(validateSelectedSubtitle("Set prices with a repeatable method")).toBe(
      "Set prices with a repeatable method",
    );
  });
});
