import { describe, expect, it } from "vitest";
import {
  blueOceanScore,
  clusterRecentPain,
  parseGoogleNewsRss,
  recentQueries,
  scanAcceptance,
  scanRecentPain,
  validateAudits,
  validateSynthesis,
  validateTrendScan,
  type AuditedCandidate,
  type RecentSourceRecord,
  type TrendScan,
} from "@/lib/search/trendPipeline";
import {
  cascadeSearch,
  exaRequest,
  splitSiteOperators,
  tavilyRequest,
} from "@/lib/search/webSearch";

const recentDate = new Date(Date.now() - 10 * 86_400_000).toISOString();

function scanFixture(clusterCount = 4): TrendScan {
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
    clusters: problems.slice(0, clusterCount).map((problem, index) => ({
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

describe("search-provider recency parameters", () => {
  it("sends Tavily time_range for general topics and days only for news", () => {
    const general = tavilyRequest("freelance cash flow", "key", 8, { timeRange: "year" });
    expect(general.topic).toBe("general");
    expect(general.time_range).toBe("year");
    expect(general.days).toBeUndefined();
    expect(general.filter_by_published_date).toBe(false);

    expect(tavilyRequest("freelance cash flow", "key", 8).time_range).toBe("month");

    const news = tavilyRequest("freelance cash flow", "key", 8, { topic: "news", days: 30 });
    expect(news.days).toBe(30);
    expect(news.time_range).toBeUndefined();
    expect(news.filter_by_published_date).toBe(false);
  });

  it("moves site: operators out of Exa queries into includeDomains", () => {
    expect(splitSiteOperators("site:etsy.com late payment templates")).toEqual({
      query: "late payment templates",
      domains: ["etsy.com"],
    });
    const body = exaRequest("site:etsy.com site:gumroad.com late payments", 5);
    expect(body.includeDomains).toEqual(["etsy.com", "gumroad.com"]);
    expect(String(body.query)).not.toContain("site:");
  });

  it("retries Exa without startPublishedDate when fewer than six results return", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "https://api.exa.ai/search") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        bodies.push(body);
        return new Response(
          JSON.stringify({
            results: [
              {
                title: "Thread one",
                url: "https://www.reddit.com/r/freelance/comments/one/",
                text: "Late payments keep wrecking my cash flow.",
                publishedDate: recentDate,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    await cascadeSearch(
      'late payments "willing to pay"',
      { exa: "key" },
      8,
      fetchImpl,
      { publishedAfter: new Date(Date.now() - 30 * 86_400_000) },
    );

    expect(bodies.length).toBe(2);
    expect(typeof bodies[0].startPublishedDate).toBe("string");
    expect(bodies[1].startPublishedDate).toBeUndefined();
  });

  it("does not stack Exa startPublishedDate with several quoted phrases", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "https://api.exa.ai/search") {
        bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            results: [
              { title: "Thread one", url: "https://www.reddit.com/r/freelance/comments/one/", text: "Late payments." },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    await cascadeSearch(
      'late payments "willing to pay" "fed up with"',
      { exa: "key" },
      8,
      fetchImpl,
      { publishedAfter: new Date(Date.now() - 30 * 86_400_000) },
    );

    expect(bodies).toHaveLength(1);
    expect(bodies[0].startPublishedDate).toBeUndefined();
  });
});

describe("blank auto-discovery", () => {
  function hnResponse(url: string, hits: { id: string; title: string; text: string; ageDays: number }[]) {
    const cutoff = Number(/created_at_i>(\d+)/.exec(url)?.[1] ?? 0);
    const now = Date.now();
    const payload = hits
      .map((hit) => ({
        objectID: hit.id,
        title: hit.title,
        story_text: hit.text,
        url: null,
        created_at_i: Math.floor((now - hit.ageDays * 86_400_000) / 1000),
        points: 25,
        num_comments: 6,
      }))
      .filter((hit) => hit.created_at_i > cutoff);
    return new Response(JSON.stringify({ hits: payload }), { status: 200 });
  }

  const painHits = [
    { id: "1", title: "Late client payments are killing me", text: "Late invoice payments keep wrecking my cash flow every quarter.", ageDays: 150 },
    { id: "2", title: "Receipt chaos", text: "I cannot reconcile receipts across two accounting tools.", ageDays: 160 },
    { id: "3", title: "Quarterly tax panic", text: "Estimated tax payments and deductions are a nightmare.", ageDays: 170 },
    { id: "4", title: "Leads go cold", text: "Lead follow-up stalls and prospects go quiet after the first call.", ageDays: 140 },
  ];

  function scanFetch(hits: typeof painHits) {
    return (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("hn.algolia.com")) return hnResponse(url, hits);
      if (url.includes("news.google.com")) return new Response("<rss><channel></channel></rss>", { status: 200 });
      if (url.includes("reddit.com")) return new Response(JSON.stringify({ data: { children: [] } }), { status: 200 });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
  }

  it("uses five distinct category-level queries when no seed is supplied", () => {
    const queries = recentQueries("");
    expect(queries).toHaveLength(5);
    expect(new Set(queries).size).toBe(5);
    expect(queries.join(" ")).toMatch(/freelancers/);
    expect(queries.join(" ")).toMatch(/meal prep/);
    expect(queries.join(" ")).toMatch(/small business/);
    expect(queries.join(" ")).toMatch(/creators/);
    expect(queries.join(" ")).toMatch(/parents/);
    expect(recentQueries("etsy sellers")[0]).toContain("etsy sellers");
  });

  it("widens once to a year when the recent window yields too few clusters", async () => {
    const scan = await scanRecentPain("", {}, scanFetch(painHits));

    expect(scan.window_days).toBe(365);
    expect(scan.auto_discovered).toBe(true);
    expect(scan.clusters.length).toBeGreaterThanOrEqual(4);
    expect(scan.providers_used).toContain("hacker-news");
    expect(
      scan.queries.every((query) => query.length > 0),
    ).toBe(true);
  });

  it("keeps the recent window when it already yields four clusters", async () => {
    const recent = painHits.map((hit) => ({ ...hit, ageDays: 12 }));
    const scan = await scanRecentPain("", {}, scanFetch(recent));

    expect(scan.window_days).toBe(90);
    expect(scan.clusters.length).toBeGreaterThanOrEqual(4);
  });

  it("accepts two or three verified clusters with a warning instead of failing", () => {
    expect(scanAcceptance(0)).toEqual({ ok: false, warning: null });
    expect(scanAcceptance(1).ok).toBe(false);

    const partial = scanAcceptance(3);
    expect(partial.ok).toBe(true);
    expect(partial.warning).toContain("3 distinct pain clusters");
    expect(scanAcceptance(4)).toEqual({ ok: true, warning: null });
  });

  it("validates a three-cluster scan, audit, and synthesis end to end", () => {
    const scan = scanFixture(3);
    expect(validateTrendScan(scan)).not.toBeNull();
    expect(validateTrendScan(scanFixture(1))).toBeNull();

    const candidates = auditFixture(scan);
    expect(validateAudits(scan, candidates)).toHaveLength(3);

    const distinct = (list: AuditedCandidate[]) => ({
      ideas: list.map((candidate, index) => ({
        candidate_id: candidate.id,
        topic: `Recovering ${["late payments", "receipt trails", "tax reserves"][index]} for ${candidate.id}`,
        starter_title: `The ${["Overdue", "Receipt", "Tax"][index]} Playbook for operators`,
        starter_subtitle: `A concrete fix for ${["cash gaps", "messy records", "irregular income"][index]} this month.`,
        market_gap: `Existing listings ignore ${["payment timing", "receipt hygiene", "quarterly reserves"][index]}.`,
        target_buyer: `A ${["freelancer", "bookkeeper", "consultant"][index]} drowning in admin.`,
        core_promise: `${["Cash arrives on schedule", "Records reconcile in minutes", "Reserves stop the panic"][index]} within one cycle.`,
        before_state: `Unclear ${["invoices", "receipts", "reserves"][index]} today.`,
        after_state: `Clear ${["invoices", "receipts", "reserves"][index]} next month.`,
      })),
    });

    expect(validateSynthesis(distinct(candidates), candidates)).toHaveLength(3);
    expect(validateSynthesis(distinct(candidates.slice(0, 1)), candidates)).toEqual([]);
  });
});
