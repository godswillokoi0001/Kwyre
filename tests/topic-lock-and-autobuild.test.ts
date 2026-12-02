import { describe, expect, it } from "vitest";
import {
  checkTopicDrift,
  detectSafetyRefusal,
  extractTopicAnchors,
} from "@/lib/ebooks/topicGuard";
import {
  pickBestTitleCandidate,
  runAutoBuildPipeline,
  scoreTitleConversion,
} from "@/lib/ebooks/autoBuild";
import {
  GatewayRefusalError,
  LLMGateway,
} from "@/lib/llm/gateway";
import {
  blueOceanScore,
  clusterRecentPain,
  evaluateBlueOceanWinner,
  specificityClarityPoints,
} from "@/lib/search/trendPipeline";
import { TITLE_FORMULAS, normalizeTitleCandidates } from "@/lib/titles";
import type { EbookChapter, EbookProject, ResearchIdea } from "@/lib/types";

function makeIdea(overrides: Partial<ResearchIdea> = {}): ResearchIdea {
  return {
    id: "idea-1",
    topic: "Adult content creator subscription retention and chargeback prevention",
    demand_score: 92,
    competition_score: 10,
    blue_ocean_score: 91,
    saturated: false,
    opportunity_verdict: "Score: 91/100 · High Demand · Very Low Competition · Verified Live Evidence",
    target_buyer: "Independent adult content creators losing recurring subscribers",
    core_pain: "Platform payouts freeze and chargebacks wipe out monthly subscription earnings.",
    core_promise: "Protect recurring subscription revenue and cut chargeback disputes.",
    before_state: "Unpredictable payouts and high subscriber churn.",
    after_state: "Predictable subscription retention and protected payouts.",
    real_buyer_quotes: [],
    existing_paid_products: [],
    verified_sources: [],
    ...overrides,
  };
}

function makeProject(overrides: Partial<EbookProject> = {}): EbookProject {
  return {
    id: "proj-autobuild",
    userId: "user-1",
    status: "researching",
    nicheQuery: "Adult content",
    selectedTopic: null,
    targetBuyer: null,
    corePromise: null,
    beforeState: null,
    afterState: null,
    research: null,
    outline: null,
    designTheme: "editorial_serif",
    designArchetype: null,
    designSpec: null,
    designStatus: "idle",
    authorName: null,
    artDirection: null,
    visualStyle: "editorial_photo",
    coverImageUrl: null,
    coverImageSource: null,
    coverImagePrompt: null,
    pdfStoragePath: null,
    pdfPublicUrl: null,
    wordCount: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function validTitlesPayload(topicPrefix: string) {
  return {
    candidates: TITLE_FORMULAS.map((formula, idx) => ({
      title: `${topicPrefix} Playbook #${idx + 1}`,
      subtitle: `Protect recurring ${topicPrefix.toLowerCase()} revenue via system ${idx + 1}`,
      formula,
      scores: {
        curiosity: 88 + (idx === 2 ? 6 : 0),
        buyDesire: 90 + (idx === 2 ? 4 : 0),
        specificity: 89 + (idx === 2 ? 5 : 0),
      },
      rationale: `Grounded directly in ${topicPrefix} subscriber retention pain (${idx + 1}).`,
    })),
  };
}

describe("Topic-Lock Firewall, Safety Refusal & Zero Hardcoded 'Lead' Leaks", () => {
  it("never misclassifies 'Adult content' snippets containing 'lead' into 'Lead follow-up'", () => {
    const recentDate = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const clusters = clusterRecentPain(
      [
        {
          title: "Payment processor holds for adult creators",
          url: "https://www.reddit.com/r/creators/comments/1/payouts/",
          text: "Sudden policy changes can lead to payout freezes and chargebacks for adult content creators.",
          source: "Reddit · r/creators",
          publishedAt: recentDate,
          engagement: 42,
        },
        {
          title: "Subscriber churn after month one",
          url: "https://www.reddit.com/r/creators/comments/2/churn/",
          text: "Subscribers cancel right after month one when onboarding messages feel generic.",
          source: "Reddit · r/creators",
          publishedAt: recentDate,
          engagement: 28,
        },
      ],
      "Adult content",
      false,
    );

    expect(clusters.length).toBeGreaterThanOrEqual(2);
    for (const cluster of clusters) {
      expect(cluster.micro_problem).not.toMatch(/Lead follow-up/i);
      expect(cluster.micro_problem).toContain("Adult content");
    }
  });

  it("catches topic drift ('Adult content' -> 'Lead' / 'Freelancer') and retries onto the next healthy provider", async () => {
    const drifted = checkTopicDrift({
      expectedTopic: "Adult content monetization and chargeback prevention",
      nicheSeed: "Adult content",
      targetBuyer: "Independent adult content creators",
      generatedText: "Lead Follow-Up When Prospects Go Quiet — A Freelancer Rate Card",
      candidateTitles: ["Lead", "Freelancer Rate Card"],
    });
    expect(drifted.drifted).toBe(true);
    expect(drifted.hijackMatches).toContain("lead");
    expect(drifted.reason).toContain("Topic drift detected");

    const anchors = extractTopicAnchors("Adult content creator subscription retention");
    expect(anchors).toContain("adult");
    expect(anchors).toContain("content");
    expect(anchors).toContain("subscription");

    // Simulate Google returning drifted "Lead" titles, Cerebras returning valid on-topic titles
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: JSON.stringify(validTitlesPayload("Lead Follow-Up")) }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: { content: JSON.stringify(validTitlesPayload("Adult Content Retention")) },
              finish_reason: "stop",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const gateway = new LLMGateway({
      keys: [
        { id: "k1", provider: "google", apiKey: "g-key" },
        { id: "k2", provider: "cerebras", apiKey: "c-key" },
      ],
      fetchImpl,
      maxAttempts: 4,
    });

    const { data, result } = await gateway.completeJSON({
      taskName: "plan",
      prompt: "Generate titles",
      maxJsonProviderAttempts: 2,
      validateJSON: (val) => {
        const normalized = normalizeTitleCandidates(val);
        const drift = checkTopicDrift({
          expectedTopic: "Adult content retention and payout protection",
          nicheSeed: "Adult content",
          generatedText: normalized.map((c) => `${c.title} ${c.subtitle}`).join(" "),
          candidateTitles: normalized.map((c) => c.title),
        });
        if (drift.drifted) throw new Error(drift.reason);
        return normalized;
      },
    });

    expect(result.provider).toBe("cerebras");
    expect(data[0].title).toContain("Adult Content Retention");
  });

  it("detects safety refusals across providers and throws GatewayRefusalError instead of returning dummy 'Lead' titles", async () => {
    expect(detectSafetyRefusal({ finishReason: "SAFETY" }).refused).toBe(true);
    expect(detectSafetyRefusal({ finishReason: "content_filter" }).refused).toBe(true);
    expect(
      detectSafetyRefusal({
        text: "I apologize, but I cannot assist with creating content on this adult topic.",
      }).refused,
    ).toBe(true);

    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [] }, finishReason: "SAFETY" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: "I cannot assist with generating adult content titles due to safety policy.",
              },
              finish_reason: "content_filter",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const gateway = new LLMGateway({
      keys: [
        { id: "k1", provider: "google", apiKey: "g-key" },
        { id: "k2", provider: "groq", apiKey: "q-key" },
      ],
      fetchImpl,
      maxAttempts: 4,
    });

    await expect(
      gateway.completeJSON({
        taskName: "plan",
        prompt: "Adult content titles",
        maxJsonProviderAttempts: 2,
      }),
    ).rejects.toBeInstanceOf(GatewayRefusalError);
  });
});

describe("Strict >= 89 Blue-Ocean Gate (Anti-Inflation)", () => {
  it("never inflates weak or saturated topics to 89+ and refuses to auto-pick below 89", () => {
    // Broad generic saturated topic stays well below 89
    const broadSpec = specificityClarityPoints("productivity", []);
    expect(broadSpec).toBeLessThanOrEqual(4);
    expect(blueOceanScore(80, 45, broadSpec)).toBeLessThan(89);

    // High-demand, very low competition, high specificity naturally reaches >= 89
    const sharpScore = blueOceanScore(92, 10, 14);
    expect(sharpScore).toBeGreaterThanOrEqual(89);

    const weakIdeas = [
      makeIdea({ id: "w1", topic: "Crowded niche A", blue_ocean_score: 76, saturated: false }),
      makeIdea({ id: "w2", topic: "Saturated niche B", blue_ocean_score: 92, saturated: true }),
    ];
    const gateFail = evaluateBlueOceanWinner(weakIdeas, 89, "productivity");
    expect(gateFail.passedGate).toBe(false);
    expect(gateFail.winner).toBeNull();
    expect(gateFail.bestAvailable?.id).toBe("w2");
    expect(gateFail.pivotSuggestions).toHaveLength(3);

    const strongIdea = makeIdea({ id: "s1", blue_ocean_score: 91, saturated: false });
    const gatePass = evaluateBlueOceanWinner([weakIdeas[0], strongIdea], 89, "Adult content");
    expect(gatePass.passedGate).toBe(true);
    expect(gatePass.winner?.id).toBe("s1");
  });
});

describe("1-Click Auto-Build Orchestrator (Stages 1-5 & Abort Safety)", () => {
  it("sequences Stages 1-5 cleanly and emits an AutoBuildReceipt", async () => {
    const project = makeProject();
    const winner = makeIdea({ blue_ocean_score: 92 });
    const stagesVisited: number[] = [];
    const requests: string[] = [];

    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requests.push(url);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

      if (url === "/api/ebooks/research/auto-pick") {
        // Round 0 returns < 89, Round 1 returns >= 89 winner
        if (body.round === 0) {
          return new Response(
            JSON.stringify({
              ok: true,
              project,
              ideas: [makeIdea({ blue_ocean_score: 78 })],
              passedGate: false,
              minScore: 89,
              winner: null,
              bestAvailable: makeIdea({ blue_ocean_score: 78 }),
              pivotSuggestions: ["Pivot A", "Pivot B", "Pivot C"],
              round: 0,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            project: {
              ...project,
              selectedTopic: winner.topic,
              research: {
                ideas: [winner],
                meta: {
                  seed: "Adult content",
                  generated_at: "2026-12-01T00:00:00.000Z",
                  evidence_count: 6,
                  queries_run: 9,
                  providers_used: ["reddit"],
                  synthesis: "ai",
                },
              },
            },
            ideas: [winner],
            passedGate: true,
            minScore: 89,
            winner,
            bestAvailable: winner,
            pivotSuggestions: [],
            round: 1,
          }),
          { status: 200 },
        );
      }

      if (url === `/api/ebooks/${project.id}/titles`) {
        return new Response(
          JSON.stringify({
            ok: true,
            candidates: validTitlesPayload("Adult Content Retention").candidates,
          }),
          { status: 200 },
        );
      }

      if (url === `/api/ebooks/${project.id}/plan`) {
        const chs: EbookChapter[] = [1, 2].map((idx) => ({
          id: `ch-${idx}`,
          projectId: project.id,
          chapterIndex: idx,
          title: `Chapter ${idx}`,
          summary: `Summary ${idx}`,
          contentMarkdown: "",
          keyTakeaways: ["Takeaway"],
          actionChecklist: ["Action"],
          citations: [],
          visualSvg: null,
          featureImageUrl: null,
          featureCaption: null,
          featureImageStyle: null,
          featureImagePrompt: null,
          featureImageSource: null,
          heroImageUrl: null,
          heroImageSource: null,
          chapterVisuals: [],
          status: "pending",
          updatedAt: "2026-12-01T00:00:00.000Z",
        }));
        return new Response(
          JSON.stringify({
            ok: true,
            outline: {
              title: String(body.selectedTitle),
              subtitle: String(body.selectedSubtitle),
              target_buyer: winner.target_buyer,
              core_promise: winner.core_promise,
              chapters: [],
            },
            chapters: chs,
          }),
          { status: 200 },
        );
      }

      if (url.includes("/chapters/") && url.endsWith("/generate")) {
        const chIdx = Number(url.match(/\/chapters\/(\d+)\//)?.[1] ?? 1);
        return new Response(
          JSON.stringify({
            ok: true,
            chapter: {
              id: `ch-${chIdx}`,
              projectId: project.id,
              chapterIndex: chIdx,
              title: `Chapter ${chIdx}`,
              summary: `Summary ${chIdx}`,
              contentMarkdown: "Written prose for adult content retention.",
              keyTakeaways: ["Takeaway"],
              actionChecklist: ["Action"],
              citations: [],
              visualSvg: null,
              featureImageUrl: null,
              featureCaption: null,
              featureImageStyle: null,
              featureImagePrompt: null,
              featureImageSource: null,
              heroImageUrl: null,
              heroImageSource: null,
              chapterVisuals: [],
              status: "done",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
            wordCount: chIdx * 950,
          }),
          { status: 200 },
        );
      }

      if (url === `/api/ebooks/${project.id}` && init?.method === "PATCH") {
        return new Response(
          JSON.stringify({
            ok: true,
            project: {
              ...project,
              selectedTopic: winner.topic,
              designArchetype: "visual_zine",
              designStatus: body.designStatus ?? "ready",
            },
          }),
          { status: 200 },
        );
      }

      if (url === `/api/ebooks/${project.id}/illustrate`) {
        if (body.scope === "cover") {
          return new Response(
            JSON.stringify({
              ok: true,
              scope: "cover",
              coverImageUrl: "data:image/jpeg;base64,AAAA",
              coverImageSource: "flux",
              project: { ...project, coverImageUrl: "data:image/jpeg;base64,AAAA" },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            scope: "chapter",
            chapterIndex: body.chapterIndex,
            chapter: {
              chapterIndex: body.chapterIndex,
              chapterVisuals: [
                {
                  id: `v-${body.chapterIndex}`,
                  afterHeadingIndex: 0,
                  source: "flux",
                  kind: "ai_illustration",
                  dataUrl: "data:image/jpeg;base64,BBBB",
                  caption: "Editorial illustration",
                },
              ],
            },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ ok: false, error: "Unexpected route" }), { status: 404 });
    }) as unknown as typeof fetch;

    const outcome = await runAutoBuildPipeline({
      project,
      chapters: [],
      seed: "Adult content",
      fetchImpl,
      retryDelayMs: 1,
      onStage: (idx) => stagesVisited.push(idx),
    });

    expect(outcome.status).toBe("completed");
    if (outcome.status === "completed") {
      expect(outcome.receipt.blueOceanScore).toBe(92);
      expect(outcome.receipt.winningTitle).toBe("Adult Content Retention Playbook #3");
      expect(outcome.receipt.titleConversionScore).toBe(scoreTitleConversion(validTitlesPayload("Adult Content Retention").candidates[2]));
      expect(outcome.receipt.chapterCount).toBe(2);
      expect(outcome.receipt.visualCount).toBe(3);
    }
    expect(new Set(stagesVisited)).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(requests.filter((u) => u === "/api/ebooks/research/auto-pick")).toHaveLength(2);
  });

  it("stops safely when aborted mid-run without throwing", async () => {
    const controller = new AbortController();
    const project = makeProject();

    const fetchImpl = (async () => {
      controller.abort();
      return new Response(
        JSON.stringify({
          ok: true,
          project,
          ideas: [makeIdea({ blue_ocean_score: 70 })],
          passedGate: false,
          minScore: 89,
          winner: null,
          bestAvailable: makeIdea({ blue_ocean_score: 70 }),
          pivotSuggestions: ["Pivot 1"],
          round: 0,
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const outcome = await runAutoBuildPipeline({
      project,
      chapters: [],
      signal: controller.signal,
      fetchImpl,
      retryDelayMs: 1,
    });

    expect(outcome.status).toBe("aborted");
  });

  it("picks the highest-converting title candidate accurately", () => {
    const picked = pickBestTitleCandidate(validTitlesPayload("Creator Retention").candidates, 89);
    expect(picked.best?.title).toBe("Creator Retention Playbook #3");
    expect(picked.meetsMin).toBe(true);
    expect(picked.score).toBeGreaterThanOrEqual(89);
  });
});
