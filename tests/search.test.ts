import { describe, expect, it } from "vitest";
import {
  canonicalizeUrl,
  isRealSourceUrl,
  parseDuckDuckGoHtml,
} from "@/lib/search/webSearch";
import { parseRedditListing } from "@/lib/search/reddit";
import {
  buildEvidenceIdeas,
  collectEvidence,
  validateResearchIdeas,
  type ResearchEvidence,
} from "@/lib/search/marketResearch";

const DDG_HTML = `<html><body>
  <div class="result">
    <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.reddit.com%2Fr%2Fsmallbusiness%2Fcomments%2Fabc%2Fcash_flow%2F">Cash flow is killing my small business</a>
    <a class="result__snippet" href="#">I cannot make payroll because clients pay invoices 60 days late.</a>
  </div>
  <div class="result">
    <a class="result__a" href="https://example.com/not-real">Placeholder result</a>
    <div class="result__snippet">This host must be rejected.</div>
  </div>
</body></html>`;

const REDDIT_JSON = {
  data: {
    children: [
      {
        data: {
          id: "abc",
          title: "Cash flow is killing my small business",
          selftext: "I cannot make payroll because clients pay invoices 60 days late.",
          permalink: "/r/smallbusiness/comments/abc/cash_flow/",
          subreddit: "smallbusiness",
          score: 84,
          num_comments: 31,
          created_utc: 1_780_000_000,
        },
      },
      {
        data: {
          id: "broken",
          title: "No permalink",
          selftext: "",
          permalink: "",
          subreddit: "smallbusiness",
          score: 1,
          num_comments: 0,
          created_utc: 0,
        },
      },
    ],
  },
};

describe("DuckDuckGo keyless parser", () => {
  it("unwraps redirect links into real destination URLs", () => {
    const results = parseDuckDuckGoHtml(DDG_HTML);
    expect(results).toHaveLength(1);
    expect(results[0].url).toBe(
      "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
    );
    expect(results[0].title).toContain("Cash flow");
    expect(results[0].snippet).toContain("payroll");
    expect(results.every((result) => isRealSourceUrl(result.url))).toBe(true);
  });

  it("returns nothing when DuckDuckGo serves an anti-bot challenge", () => {
    expect(parseDuckDuckGoHtml('<div class="anomaly-modal">verify</div>')).toEqual([]);
  });
});

describe("Reddit JSON parser", () => {
  it("builds real reddit.com permalinks and drops malformed rows", () => {
    const posts = parseRedditListing(REDDIT_JSON);
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(
      "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
    );
    expect(posts[0].score).toBe(84);
    expect(posts[0].numComments).toBe(31);
  });
});

describe("keyless evidence collection", () => {
  it("returns only real, unique URLs with zero search keys", async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("reddit.com/search.json")) {
        return new Response(JSON.stringify(REDDIT_JSON), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("duckduckgo.com")) {
        return new Response(DDG_HTML, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const evidence = await collectEvidence("small business cash flow", {}, fetchImpl);

    expect(evidence.items.length).toBeGreaterThan(0);
    expect(evidence.providersUsed).toContain("reddit");
    expect(evidence.providersUsed).toContain("duckduckgo");
    for (const item of evidence.items) {
      expect(item.url.startsWith("http")).toBe(true);
      expect(isRealSourceUrl(item.url)).toBe(true);
      expect(item.url).not.toContain("example.com");
    }

    const canonical = evidence.items.map((item) => canonicalizeUrl(item.url));
    expect(new Set(canonical).size).toBe(canonical.length);
  });
});

const EVIDENCE: ResearchEvidence = {
  seed: "cash flow",
  items: [
    {
      title: "Cash flow is killing my small business",
      url: "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
      snippet: "I cannot make payroll because clients pay invoices 60 days late.",
      platform: "reddit.com/r/smallbusiness",
      source: "reddit",
    },
    {
      title: "Cash Flow Template — Etsy",
      url: "https://www.etsy.com/listing/123/cash-flow-template",
      snippet: "A spreadsheet template for freelancers.",
      platform: "etsy.com",
      source: "etsy.com",
    },
  ],
  redditPosts: [
    {
      id: "abc",
      title: "Cash flow is killing my small business",
      selftext: "I cannot make payroll because clients pay invoices 60 days late.",
      url: "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
      subreddit: "smallbusiness",
      score: 84,
      numComments: 31,
      createdUtc: 1,
    },
  ],
  queries: ["reddit: cash flow"],
  providersUsed: ["reddit", "duckduckgo"],
  errors: [],
};

describe("source validation guardrail", () => {
  it("drops every hallucinated URL from AI output", () => {
    const ideas = validateResearchIdeas(
      [
        {
          topic: "Cash flow system for freelancers",
          demand_score: 82,
          competition_score: 41,
          opportunity_verdict: "Strong gap.",
          target_buyer: "Freelancers with late-paying clients.",
          core_pain: "Payroll panic.",
          core_promise: "30-day cash buffer.",
          before_state: "Chaos",
          after_state: "Predictable",
          real_buyer_quotes: [
            {
              quote: "I cannot make payroll because clients pay invoices 60 days late.",
              source_url: "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
              platform: "Reddit",
            },
            {
              quote: "Invented quote.",
              source_url: "https://fake-source.example.org/made-up",
              platform: "Blog",
            },
          ],
          existing_paid_products: [
            {
              title: "Cash Flow Template",
              price_hint: "$12",
              platform: "Etsy",
              url: "https://www.etsy.com/listing/123/cash-flow-template",
            },
            {
              title: "Imaginary course",
              price_hint: "$99",
              platform: "Gumroad",
              url: "https://gumroad.com/l/imaginary",
            },
          ],
          verified_sources: [
            {
              title: "Cash flow thread",
              url: "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/",
              summary: "Real thread.",
            },
            {
              title: "Fabricated study",
              url: "https://fake-source.example.org/study",
              summary: "Should be removed.",
            },
          ],
        },
      ],
      EVIDENCE,
    );

    expect(ideas).toHaveLength(1);
    expect(ideas[0].real_buyer_quotes).toHaveLength(1);
    expect(ideas[0].real_buyer_quotes[0].source_url).toContain("reddit.com");
    expect(ideas[0].existing_paid_products).toHaveLength(1);
    expect(ideas[0].existing_paid_products[0].url).toContain("etsy.com");
    expect(ideas[0].verified_sources).toHaveLength(1);
    expect(ideas[0].verified_sources[0].url).toContain("reddit.com");
    expect(ideas[0].demand_score).toBe(82);
  });

  it("builds evidence-only angles with real clickable sources", () => {
    const ideas = buildEvidenceIdeas("cash flow", EVIDENCE);
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas[0].real_buyer_quotes[0].source_url).toBe(EVIDENCE.items[0].url);
    for (const idea of ideas) {
      for (const source of idea.verified_sources) {
        expect(isRealSourceUrl(source.url)).toBe(true);
        expect(EVIDENCE.items.some((item) => item.url === source.url)).toBe(true);
      }
    }
  });
});
