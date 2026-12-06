import { describe, expect, it } from "vitest";
import {
  assessChapterDrift,
  assessPublicationDrift,
  driftRepairInstruction,
} from "@/lib/ebooks/topicDrift";
import { buildPublicationBrief } from "@/lib/ebooks/publicationBrief";

const BRIEF = buildPublicationBrief({
  title: "The Cash Flow Ledger",
  subtitle: "A measured system for independent operators",
  niche: "freelance cash flow",
  selectedTopic: "freelance cash flow and late-paying clients",
  targetBuyer: "Freelancers with late-paying clients",
  corePromise: "Collect invoices without chasing and keep a thirty-day cash buffer.",
  outline: {
    title: "The Cash Flow Ledger",
    subtitle: "A measured system for independent operators",
    target_buyer: "Freelancers with late-paying clients",
    core_promise: "Collect invoices without chasing",
    chapters: [
      { index: 1, title: "Set the thirty-day buffer", summary: "Separate buffer cash from operating cash before pricing." },
      { index: 2, title: "Invoice on delivery", summary: "Remove the reason to chase payments." },
      { index: 3, title: "Price the gap", summary: "Turn the buffer into a pricing decision." },
    ],
  } as never,
});

describe("topic drift detection", () => {
  it("accepts a chapter that develops the brief in its own words", () => {
    const markdown = [
      "## The buffer account",
      "",
      "Open a second account before you change a single invoice. Move ten percent of every invoice into it on the day the cash lands, and treat that balance as operating runway rather than profit.",
      "",
      "## Invoice on delivery",
      "",
      "The reason clients pay late is usually that nobody asked for money at the moment of delivery. Send the invoice with the files, with payment terms printed on the invoice itself.",
      "",
      "## Pricing the gap",
      "",
      "Once you know your cash buffer covers thirty days, you can price the outcome instead of the hour. A retainer that arrives on the first of the month is worth more than a larger invoice that arrives in ninety days.",
    ].join("\n");
    const assessment = assessChapterDrift(
      { chapterIndex: 1, title: "Set the thirty-day buffer", contentMarkdown: markdown },
      BRIEF,
    );
    expect(assessment.verdict).toBe("aligned");
    expect(assessment.evidence.subjectMentions).toBeGreaterThan(0);
    expect(assessment.shouldRegenerate).toBe(false);
    expect(assessment.reasons.length).toBeGreaterThan(1);
  });

  it("flags a chapter that is really about another industry", () => {
    const markdown = [
      "## Warm up before lifting",
      "",
      "Begin each workout with five minutes of mobility work, then move into your heavy squat sets. Track reps and add protein to your recovery window so hypertrophy keeps progressing week after week.",
      "",
      "## Cardio and athlete recovery",
      "",
      "Kettlebell circuits raise your heart rate without wrecking the joints. Keep cardio sessions short, use a training log, and let the athlete sleep nine hours.",
    ].join("\n");
    const assessment = assessChapterDrift(
      { chapterIndex: 2, title: "Invoice on delivery", contentMarkdown: markdown },
      BRIEF,
    );
    expect(assessment.verdict).toBe("drift");
    expect(assessment.shouldRegenerate).toBe(true);
    expect(assessment.evidence.offDomainTerms).toEqual(
      expect.arrayContaining(["workout", "reps", "protein"]),
    );
    expect(assessment.reasons.join(" ")).toMatch(/another field|does not address/i);
  });

  it("flags a chapter that only mentions the subject superficially", () => {
    const markdown = [
      "## Cash flow matters",
      "",
      "In today's fast-paced world it is important to remember that cash flow matters for freelancers. Everyone is different, and results may vary. Stay consistent, take action and unlock your full potential.",
      "",
      "The key is to be consistent. Many people struggle with cash flow, but with the right mindset you can level up and become a game changer in your market.",
    ].join("\n");
    const assessment = assessChapterDrift(
      { chapterIndex: 3, title: "Price the gap", contentMarkdown: markdown },
      BRIEF,
    );
    expect(["thin", "drift"]).toContain(assessment.verdict);
    expect(assessment.evidence.genericFillerSentences).toBeGreaterThan(0);
    expect(assessment.reasons.join(" ")).toMatch(/generic filler|in passing/i);
  });

  it("does not punish different vocabulary when the planned sections are covered", () => {
    const markdown = [
      "## Separate the safety net",
      "",
      "The first account pays rent and software. The second one holds enough to cover a month without new work, funded by a ten percent sweep whenever a client pays.",
      "",
      "## Bill at handover",
      "",
      "Put the payment request in the same message as the delivered files. Attach terms to the invoice and let the reminder run automatically.",
      "",
      "## Charge for the outcome",
      "",
      "With a month of runway you can quote a fixed monthly engagement rather than an hourly rate, so the retainer arrives predictably.",
    ].join("\n");
    const assessment = assessChapterDrift(
      { chapterIndex: 1, title: "Set the thirty-day buffer", contentMarkdown: markdown },
      BRIEF,
    );
    expect(assessment.verdict).toBe("aligned");
    expect(assessment.evidence.sectionCoverage).toBeGreaterThan(0);
  });

  it("reports the whole publication and gives a concrete regeneration instruction", () => {
    const report = assessPublicationDrift(
      [
        {
          chapterIndex: 1,
          title: "Set the thirty-day buffer",
          contentMarkdown: "Open a second account and sweep ten percent of every invoice into it so the cash buffer covers a month of runway without new client work.",
        },
        {
          chapterIndex: 2,
          title: "Invoice on delivery",
          contentMarkdown: [
            "## Warm up before lifting",
            "",
            "Begin each workout with five minutes of mobility drills, then move into the heavy squat sets. Track reps in a training log and add protein to the recovery window so hypertrophy keeps progressing week after week.",
            "",
            "## Cardio and athlete recovery",
            "",
            "Kettlebell circuits raise the heart rate without wrecking the joints. Keep cardio sessions short, log every set, and let the athlete sleep nine hours before the next training day at the gym.",
          ].join("\n"),
        },
      ],
      BRIEF,
    );
    expect(report.assessments).toHaveLength(2);
    expect(report.drifted.map((entry) => entry.chapterIndex)).toEqual([2]);
    expect(report.aligned).toBeGreaterThanOrEqual(0);

    const instruction = driftRepairInstruction(report.drifted[0], BRIEF);
    expect(instruction).toContain(BRIEF.subject);
    expect(instruction).toContain(BRIEF.outcome);
    expect(instruction).toMatch(/planned sections|substantively/i);
  });
});
