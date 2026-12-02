import { describe, expect, it } from "vitest";
import {
  blueOceanScore,
  clusterRecentPain,
  parseGoogleNewsRss,
  validateAudits,
  validateSynthesis,
  type AuditedCandidate,
  type RecentSourceRecord,
  type TrendScan,
} from "@/lib/search/trendPipeline";

const recentDate = new Date(Date.now() - 10 * 86_400_000).toISOString();

function scanFixture(): TrendScan {
  const problems = [
    "Late-payment cash-flow gaps",
    "Receipt reconciliation workflow",
    "Quarterly tax planning",
    "Prospect follow-up process",
  ];
  return {
    seed: "small business bookkeeping",
    auto_discovered: false,
    scanned_at: new Date().toISOString(),
    queries: [],
    providers_used: ["reddit"],
    errors: [],
    clusters: problems.map((problem, index) => ({
      id: `candidate-${index + 1}`,
      micro_problem: problem,
      demand_score: 90 - index,
      evidence: [{
        title: `Thread headline ${index + 1}: r/smallbusiness`,
        url: `https://www.reddit.com/r/smallbusiness/comments/thread${index + 1}/`,
        quote: `I am struggling with a distinct real problem number ${index + 1}.`,
        source: "Reddit · r/smallbusiness",
        publishedAt: recentDate,
        engagement: 12,
      }],
    })),
  };
}

function auditFixture(scan: TrendScan): AuditedCandidate[] {
  return scan.clusters.map((cluster, index) => ({
    ...cluster,
    competition_score: 10,
    blue_ocean_score: blueOceanScore(cluster.demand_score, 10),
    saturated: false,
    marketplace_coverage: 4,
    marketplace_providers_used: ["duckduckgo"],
    products: [{
      title: `Relevant product ${index + 1}`,
      price_hint: "Listing surfaced in live search.",
      platform: "Etsy",
      url: `https://www.etsy.com/listing/${index + 1}/product`,
    }],
    competitor_queries: [
      `site:etsy.com ${cluster.micro_problem}`,
      `site:gumroad.com ${cluster.micro_problem}`,
      `site:amazon.com ${cluster.micro_problem}`,
      `site:whop.com ${cluster.micro_problem}`,
    ],
    audit_errors: [],
  }));
}

function angleOutput(candidates: AuditedCandidate[]) {
  return {
    ideas: candidates.map((candidate, index) => ({
      candidate_id: candidate.id,
      topic: `Specific angle ${index + 1}`,
      starter_title: `A distinct title ${index + 1}`,
      starter_subtitle: `A specific outcome for buyer ${index + 1}.`,
      market_gap: `Distinct marketplace gap ${index + 1}`,
      target_buyer: `A distinct buyer facing problem ${index + 1}.`,
      core_promise: `A distinct measurable outcome ${index + 1}.`,
      before_state: `Before state ${index + 1}.`,
      after_state: `After state ${index + 1}.`,
    })),
  };
}

describe("recent trend research safeguards", () => {
  it("extracts dated Google News items from live RSS", () => {
    const records = parseGoogleNewsRss(
      `<rss><channel><item><title><![CDATA[Small firms report invoice delays]]></title><link>https://www.bbc.com/news/business/123</link><description><![CDATA[Owners describe late payments and cash-flow strain.]]></description><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`,
    );

    expect(records).toHaveLength(1);
    expect(records[0].title).toBe("Small firms report invoice delays");
    expect(records[0].text).toContain("late payments");
  });

  it("derives candidate labels from dated post content, never the raw post headline", () => {
    const records: RecentSourceRecord[] = [
      {
        title: "a one man business. Bookkeeping is my weakness... : r/smallbusiness",
        url: "https://www.reddit.com/r/smallbusiness/comments/abc/bookkeeping/",
        text: "I cannot reconcile receipts after switching accounting tools.",
        source: "Reddit · r/smallbusiness",
        publishedAt: recentDate,
        engagement: 20,
      },
      {
        title: "Businesses change receipt reconciliation workflows",
        url: "https://www.bbc.com/news/business/123",
        text: "New receipt capture and reconciliation tools are changing bookkeeping.",
        source: "Google News",
        publishedAt: recentDate,
        engagement: 0,
      },
    ];

    const clusters = clusterRecentPain(records, "small business bookkeeping", false);

    expect(clusters).toHaveLength(1);
    expect(clusters[0].micro_problem).not.toContain(records[0].title);
    expect(clusters[0].evidence[0].quote).toBe(records[0].text);
    expect(clusters[0].evidence).toHaveLength(2);
  });

  it("discards pain evidence outside the 90-day window", () => {
    const records: RecentSourceRecord[] = [{
      title: "Old discussion",
      url: "https://www.reddit.com/r/smallbusiness/comments/old/thread/",
      text: "I am struggling with this workflow.",
      source: "Reddit · r/smallbusiness",
      publishedAt: new Date(Date.now() - 100 * 86_400_000).toISOString(),
      engagement: 100,
    }];

    expect(clusterRecentPain(records, "bookkeeping", false)).toEqual([]);
  });

  it("scores high-demand, low-competition candidates above saturated candidates", () => {
    expect(blueOceanScore(90, 20)).toBeGreaterThan(blueOceanScore(90, 80));
  });

  it("rejects raw forum headlines and repeated buyer quotes during synthesis validation", () => {
    const scan = scanFixture();
    const candidates = auditFixture(scan);
    const rawHeadlineOutput = angleOutput(candidates);
    rawHeadlineOutput.ideas[0].topic = scan.clusters[0].evidence[0].title;
    expect(validateSynthesis(rawHeadlineOutput, candidates)).toEqual([]);

    const duplicateQuoteCandidates = auditFixture(scan);
    duplicateQuoteCandidates[1].evidence[0].quote = duplicateQuoteCandidates[0].evidence[0].quote;
    expect(validateSynthesis(angleOutput(duplicateQuoteCandidates), duplicateQuoteCandidates)).toEqual([]);

    const genericTitleOutput = angleOutput(candidates);
    genericTitleOutput.ideas[0].starter_title = "The Ultimate Guide";
    expect(validateSynthesis(genericTitleOutput, candidates)).toEqual([]);
  });

  it("deduplicates competitor URLs across angle audits", () => {
    const scan = scanFixture();
    const audits = auditFixture(scan);
    audits[1].products[0].url = audits[0].products[0].url;

    const validated = validateAudits(scan, audits);
    const productUrls = validated?.flatMap((candidate) => candidate.products.map((item) => item.url)) ?? [];

    expect(validated).not.toBeNull();
    expect(new Set(productUrls).size).toBe(productUrls.length);
  });
});
