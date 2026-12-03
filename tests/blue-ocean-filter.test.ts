import { describe, expect, it } from "vitest";
import {
  auditCandidates,
  BLUE_OCEAN_MIN_SCORE,
  isMarketplaceProductUrl,
  isRelevantMarketplaceProduct,
  validateSynthesis,
  type AuditedCandidate,
  type TrendScan,
} from "@/lib/search/trendPipeline";

const recentDate = new Date(Date.now() - 4 * 86_400_000).toISOString();

describe("Blue-Ocean marketplace noise filter & >= 89 scoring", () => {
  it("accepts only real product pages on Etsy and Gumroad and rejects help/blog/forum noise", () => {
    // Etsy valid vs noise
    expect(isMarketplaceProductUrl("https://www.etsy.com/listing/184290123/creator-chargeback-playbook")?.label).toBe("Etsy");
    expect(isMarketplaceProductUrl("https://help.etsy.com/hc/en-us/articles/115015672628")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://www.etsy.com/seller-handbook/article/2244")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://www.etsy.com/forums")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://community.etsy.com/t5/All-About-Etsy/bd-p/all")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://www.etsy.com/careers")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://www.etsy.com/c/craft-supplies-and-tools")).toBeUndefined();

    // Gumroad valid vs noise
    expect(isMarketplaceProductUrl("https://operatorpress.gumroad.com/l/retainer-playbook")?.label).toBe("Gumroad");
    expect(isMarketplaceProductUrl("https://gumroad.com/l/chargeback-shield")?.label).toBe("Gumroad");
    expect(isMarketplaceProductUrl("https://help.gumroad.com/article/123-getting-paid")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://gumroad.com/blog/how-to-sell")).toBeUndefined();
    expect(isMarketplaceProductUrl("https://gumroad.com/discover?category=business")).toBeUndefined();
  });

  it("rejects off-topic marketplace items that do not match the candidate keywords", () => {
    expect(
      isRelevantMarketplaceProduct(
        "Handmade ceramic mug gift for grandma",
        "https://www.etsy.com/listing/999/ceramic-mug",
        "Independent clinic patient no-show administrative recovery",
      ),
    ).toBe(false);

    expect(
      isRelevantMarketplaceProduct(
        "Physical Therapy Clinic No-Show Policy Playbook & Scripts",
        "https://www.etsy.com/listing/888/clinic-no-show-playbook",
        "Independent clinic patient no-show administrative recovery",
      ),
    ).toBe(true);
  });

  it("honestly reaches >= 89 when verified demand is high and marketplace noise is filtered out", async () => {
    const scan: TrendScan = {
      seed: "physical therapy clinic no-show prevention",
      auto_discovered: false,
      scanned_at: new Date().toISOString(),
      window_days: 90,
      queries: [],
      providers_used: ["reddit", "tavily"],
      errors: [],
      clusters: [
        {
          id: "clinic-noshow",
          micro_problem: "Physical therapy clinic patient no-show fee compliance",
          demand_score: 94,
          evidence: [
            {
              title: "No-show patients are wrecking our clinic schedule",
              url: "https://www.reddit.com/r/physicaltherapy/comments/1/noshow/",
              quote: "We are losing thousands every month to late cancellations and patients disputing no-show fees.",
              source: "Reddit · r/physicaltherapy",
              publishedAt: recentDate,
              engagement: 38,
            },
            {
              title: "How to prevent patient no-shows cleanly",
              url: "https://clinicops.example.com/no-show-policy-guide",
              quote: "Clinic owners struggle with compliance scripts when enforcing cancellation fees.",
              source: "tavily",
              publishedAt: recentDate,
              engagement: 0,
            },
            {
              title: "PT clinic owners ask for no-show scripts",
              url: "https://practice.example.org/pt-scheduling-issues",
              quote: "Frustrated clinic directors are looking for proven intake scripts and compliance checklists.",
              source: "exa",
              publishedAt: recentDate,
              engagement: 0,
            },
          ],
        },
        {
          id: "crowded-templates",
          micro_problem: "Budget planner printable notebook templates",
          demand_score: 88,
          evidence: [
            {
              title: "Budget spreadsheet help",
              url: "https://www.reddit.com/r/personalfinance/comments/2/budget/",
              quote: "I need a simple budget planner template.",
              source: "Reddit · r/personalfinance",
              publishedAt: recentDate,
              engagement: 10,
            },
          ],
        },
      ],
    };

    const jsonResponse = (payload: unknown) =>
      new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });

    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "https://api.tavily.com/search") {
        const body = JSON.parse(String(init?.body ?? "{}")) as { query?: string };
        const q = body.query ?? "";
        if (q.includes("no-show")) {
          // Return noisy help/blog/forum URLs that MUST be filtered out so they don't fake-saturate
          return jsonResponse({
            results: [
              { title: "Etsy Seller Handbook Pricing", url: "https://www.etsy.com/seller-handbook/article/10", content: "Guide" },
              { title: "Help Etsy Fees", url: "https://help.etsy.com/hc/en-us/articles/999", content: "Help" },
              { title: "Gumroad Blog Tips", url: "https://gumroad.com/blog/tips", content: "Blog" },
              { title: "Off-topic crochet pattern", url: "https://www.etsy.com/listing/111/crochet-pattern", content: "Yarn" },
            ],
          });
        }
        // Return 6 real matching competitor product listings for the crowded niche
        return jsonResponse({
          results: Array.from({ length: 6 }, (_, i) => ({
            title: `Budget Planner Printable Ebook & Workbook #${i + 1}`,
            url: q.includes("gumroad.com")
              ? `https://creator${i}.gumroad.com/l/budget-planner-${i}`
              : `https://www.etsy.com/listing/500${i}/budget-planner-ebook`,
            content: "Printable budget planner ebook",
          })),
        });
      }
      return jsonResponse({ hits: [], data: { children: [] } });
    }) as unknown as typeof fetch;

    const audited = await auditCandidates(scan, { tavily: "tvly-key" }, fetchImpl);
    const blueOcean = audited.find((item) => item.id === "clinic-noshow");
    const crowded = audited.find((item) => item.id === "crowded-templates");

    expect(blueOcean).toBeDefined();
    expect(blueOcean?.products).toHaveLength(0);
    expect(blueOcean?.competition_score).toBeLessThanOrEqual(15);
    expect(blueOcean?.blue_ocean_score ?? 0).toBeGreaterThanOrEqual(BLUE_OCEAN_MIN_SCORE);

    expect(crowded).toBeDefined();
    expect(crowded?.products.length).toBeGreaterThanOrEqual(5);
    expect(crowded?.saturated).toBe(true);
    expect(crowded?.blue_ocean_score ?? 100).toBeLessThan(BLUE_OCEAN_MIN_SCORE);
  });

  it("rejects SaaS app / real-time monitor / dashboard pitches during synthesis validation", () => {
    const candidates: AuditedCandidate[] = [
      {
        id: "c1",
        micro_problem: "Clinic no-show fee compliance scripts",
        demand_score: 92,
        competition_score: 8,
        blue_ocean_score: 94,
        saturated: false,
        marketplace_coverage: 4,
        products: [],
        competitor_queries: [],
        marketplace_providers_used: ["tavily"],
        audit_errors: [],
        evidence: [
          {
            title: "Clinic no-show thread",
            url: "https://www.reddit.com/r/clinic/comments/1/noshow/",
            quote: "No-shows cost us every week.",
            source: "Reddit · r/clinic",
            publishedAt: recentDate,
            engagement: 20,
          },
        ],
      },
      {
        id: "c2",
        micro_problem: "Clinic intake deposit policies",
        demand_score: 90,
        competition_score: 12,
        blue_ocean_score: 90,
        saturated: false,
        marketplace_coverage: 4,
        products: [],
        competitor_queries: [],
        marketplace_providers_used: ["tavily"],
        audit_errors: [],
        evidence: [
          {
            title: "Intake deposit policy thread",
            url: "https://www.reddit.com/r/clinic/comments/2/deposit/",
            quote: "Clients push back on card-on-file policies.",
            source: "Reddit · r/clinic",
            publishedAt: recentDate,
            engagement: 15,
          },
        ],
      },
    ];

    const saasOutput = {
      ideas: [
        {
          candidate_id: "c1",
          topic: "Automated Clinic No-Show SaaS App & Real-Time Monitor",
          starter_title: "NoShowGuard Automated Dashboard",
          starter_subtitle: "A real-time monitoring dashboard for clinics.",
          market_gap: "Manual scripts fail.",
          target_buyer: "PT clinic owners.",
          core_promise: "Eliminate manual follow-ups via an automated alert bot.",
          before_state: "Manual calls.",
          after_state: "Automated software tracking.",
        },
        {
          candidate_id: "c2",
          topic: "Patient Intake Deposit Scripts & Policy Playbook",
          starter_title: "The Zero-Friction Clinic Deposit Playbook",
          starter_subtitle: "Word-for-word intake scripts that stop patient pushback.",
          market_gap: "Existing policies trigger disputes.",
          target_buyer: "Independent PT clinic owners.",
          core_promise: "Implement airtight deposit policies using proven script templates.",
          before_state: "Uncollected no-show losses.",
          after_state: "Protected schedule revenue.",
        },
      ],
    };

    expect(validateSynthesis(saasOutput, candidates)).toEqual([]);
  });
});
