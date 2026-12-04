import { describe, expect, it } from "vitest";
import {
  ART_DIRECTION_PRESETS,
  accessiblePalette,
  autoArtDirection,
  classifyArtTopic,
  contrastRatio,
  readArtDirection,
} from "@/lib/pdf/artDirection";
import {
  MAX_VISUAL_BLOCKS_PER_CHAPTER,
  extractVisualBlocks,
  renderVisualBlocks,
  stripInlineSvg,
  validateVisualBlock,
} from "@/lib/pdf/visualBlocks";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { magazineCss } from "@/lib/pdf/magazineCss";
import { EMPTY_SEARCH_WARNING, emptySearchWarning } from "@/lib/search/warnings";
import { cascadeSearch } from "@/lib/search/webSearch";
import { enrichCreatorContact } from "@/lib/creators/enrich";
import { attachWhopPrice, fetchWhopSales } from "@/lib/whop/listing";

describe("topic-matched art direction", () => {
  it("ships six curated presets and every preset passes WCAG AA on paper", () => {
    expect(ART_DIRECTION_PRESETS).toHaveLength(6);
    for (const preset of ART_DIRECTION_PRESETS) {
      const palette = accessiblePalette(preset.palette);
      expect(contrastRatio(palette.ink, palette.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.muted, palette.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accent, palette.paper)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("classifies food, finance, fitness, wellness, and creator topics", () => {
    expect(classifyArtTopic("A 30-recipe sourdough baking guide")).toBe("food");
    expect(classifyArtTopic("Freelance invoice and cash flow system")).toBe("finance");
    expect(classifyArtTopic("A 12-week strength training plan")).toBe("fitness");
    expect(classifyArtTopic("Sleep, burnout, and recovery habits")).toBe("wellness");
    expect(classifyArtTopic("YouTube creator and newsletter growth")).toBe("creator");
  });

  it("auto-matches by default, regenerates to another palette, and validates storage", () => {
    const first = autoArtDirection("freelance invoice cash flow", 0);
    const second = autoArtDirection("freelance invoice cash flow", 1);

    expect(first.mode).toBe("auto");
    expect(first.topic).toBe("finance");
    expect(first.presetId).not.toBe(second.presetId);
    expect(first.googleFontsUrl).toContain("fonts.googleapis.com");
    expect(first.palette.paper).toMatch(/^#[0-9A-F]{6}$/i);
    expect(readArtDirection({ ...first })?.presetId).toBe(first.presetId);
    expect(readArtDirection({ presetId: "not-a-preset" })).toBeNull();
    expect(readArtDirection(null)).toBeNull();
  });
});

describe("structured visual blocks", () => {
  it("validates the four allowed shapes and rejects malformed blocks", () => {
    expect(
      validateVisualBlock({
        kind: "bar_chart",
        title: "Revenue by month",
        unit: "%",
        series: [
          { label: "Q1", value: 10 },
          { label: "Q2", value: 20 },
        ],
      }),
    ).not.toBeNull();
    expect(
      validateVisualBlock({
        kind: "stat_grid",
        title: "The numbers",
        stats: [
          { value: "10", label: "Days" },
          { value: "3", label: "Steps" },
        ],
      }),
    ).not.toBeNull();
    expect(
      validateVisualBlock({
        kind: "comparison_card",
        title: "Before and after",
        before: { label: "Before", items: ["Manual", "Slow"] },
        after: { label: "After", items: ["Automated", "Fast"] },
      }),
    ).not.toBeNull();
    expect(
      validateVisualBlock({
        kind: "step_flow",
        title: "The flow",
        steps: [{ label: "One" }, { label: "Two" }],
      }),
    ).not.toBeNull();
    expect(validateVisualBlock({ kind: "bar_chart", title: "", series: [] })).toBeNull();
    expect(validateVisualBlock({ kind: "svg", title: "Hand drawn" })).toBeNull();
  });

  it("keeps at most one block per chapter and strips every raw SVG", () => {
    const raw = [
      "Intro paragraph.",
      "```visual",
      JSON.stringify({
        kind: "stat_grid",
        title: "First",
        stats: [
          { value: "1", label: "One" },
          { value: "2", label: "Two" },
        ],
      }),
      "```",
      "```visual",
      JSON.stringify({
        kind: "step_flow",
        title: "Second",
        steps: [{ label: "One" }, { label: "Two" }],
      }),
      "```",
      '<svg viewBox="0 0 10 10"><text>hidden</text></svg>',
      "Outro.",
    ].join("\n");

    const result = extractVisualBlocks(raw);

    expect(result.blocks).toHaveLength(MAX_VISUAL_BLOCKS_PER_CHAPTER);
    expect(result.blocks[0].title).toBe("First");
    expect(result.markdown).toContain("Intro paragraph.");
    expect(result.markdown).toContain("Outro.");
    expect(result.markdown).not.toContain("<svg");
    expect(result.markdown).not.toContain("```");
    expect(stripInlineSvg('<svg><circle r="1"/></svg>kept')).toBe("kept");
  });

  it("renders print-perfect HTML/CSS instead of SVG", () => {
    const html = renderVisualBlocks(
      [
        {
          kind: "bar_chart",
          title: "Hours saved",
          unit: "h",
          series: [
            { label: "Now", value: 2 },
            { label: "After", value: 8 },
          ],
        },
        { kind: "step_flow", title: "Flow", steps: [{ label: "One" }, { label: "Two" }] },
      ],
      2,
    );

    expect(html).toContain('class="vb vb-bar_chart"');
    expect(html).toContain("vb-fill");
    expect(html).toContain('class="vb vb-step_flow"');
    expect(html).not.toContain("<svg");
    expect(magazineCss("editorial_serif")).toContain(".vb {");
  });
});

describe("magazine print polish", () => {
  it("embeds Google Fonts, waits for document.fonts, and uses 18–22mm margins", () => {
    const art = autoArtDirection("sourdough baking recipes", 0);
    const css = magazineCss("editorial_serif", art);
    const html = renderEbookHtml({
      title: "Bread & Butter",
      subtitle: "A practical baking guide",
      theme: "editorial_serif",
      artDirection: art,
      chapters: [],
    });

    expect(css).toContain('@import url("https://fonts.googleapis.com/css2?');
    expect(css).toContain("Fraunces");
    // Print-house margins: 18–22mm of breathing room on every interior page.
    expect(css).toContain("margin: 18mm 18mm 20mm 18mm");
    expect(css).toContain("@page cover");
    expect(html).toContain("document.fonts.ready");
    expect(html).toContain(art.palette.paper);
  });
});

describe("cloud-safe keyless search", () => {
  it("adds Hacker News, Google News, and Wikipedia fallbacks", async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("duckduckgo.com")) {
        return new Response("<html><body></body></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      if (url.includes("hn.algolia.com")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: "42",
                title: "Clients keep paying invoices late",
                story_text: "I cannot cover payroll when invoices run 60 days late.",
                created_at: "2026-12-01T00:00:00.000Z",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("news.google.com")) {
        return new Response(
          `<rss><channel><item><title>Invoice delays rise for small firms</title><link>https://www.bbc.com/news/business/1</link><description>Owners describe late payments.</description><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`,
          { status: 200, headers: { "content-type": "application/rss+xml" } },
        );
      }
      if (url.includes("en.wikipedia.org/w/api.php")) {
        return new Response(
          JSON.stringify({
            query: { search: [{ title: "Invoice", snippet: "An invoice is a document.", pageid: 123 }] },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const outcome = await cascadeSearch("late invoice cash flow", {}, 8, fetchImpl);
    const providers = new Set(outcome.results.map((result) => result.provider));

    expect(providers.has("hackernews")).toBe(true);
    expect(providers.has("googlenews")).toBe(true);
    expect(providers.has("wikipedia")).toBe(true);
    for (const result of outcome.results) {
      expect(result.url.startsWith("http")).toBe(true);
    }
  });

  it("returns one clear warning when a live search is empty", () => {
    expect(emptySearchWarning({}, 0)).toBe(EMPTY_SEARCH_WARNING);
    expect(EMPTY_SEARCH_WARNING).toContain("add a free Tavily, Exa, or YouTube key");
    expect(emptySearchWarning({}, 4)).toBeNull();
    expect(emptySearchWarning({ tavily: "key" }, 0)).toContain("0 results");
  });
});

describe("creator redirect SSRF guard", () => {
  it("never follows a redirect into a private address", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response("", {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      });
    }) as unknown as typeof fetch;

    const result = await enrichCreatorContact({
      profileUrl: "https://public.example/creator",
      fetchImpl,
      mxResolver: async () => [],
    });

    expect(calls).toEqual(["https://public.example/creator"]);
    expect(result.email).toBeNull();
    expect(result.contactStatus).toBe("dm_only");
  });

  it("follows a public relative redirect and reads the real email", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://public.example/creator") {
        return new Response("", { status: 301, headers: { location: "/contact" } });
      }
      if (url === "https://public.example/contact") {
        return new Response(
          '<html><head><title>Contact</title></head><body><a href="mailto:hello@studio-demo.com">Email</a></body></html>',
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await enrichCreatorContact({
      profileUrl: "https://public.example/creator",
      fetchImpl,
      mxResolver: async () => [],
    });

    expect(calls).toHaveLength(2);
    expect(result.email).toBe("hello@studio-demo.com");
    expect(result.contactStatus).toBe("unverified");
  });
});

describe("Whop price attachment and totals", () => {
  it("creates a one-time plan with the configured price and currency", async () => {
    const calls: { url: string; body?: string }[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response(
        JSON.stringify({ id: "plan_1", purchase_url: "https://whop.com/checkout/plan_1" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const result = await attachWhopPrice({
      apiKey: "whop-key",
      productId: "prod_1",
      price: 29,
      currency: "usd",
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    expect(result.planId).toBe("plan_1");
    expect(result.checkoutUrl).toBe("https://whop.com/checkout/plan_1");
    expect(calls[0].url).toContain("/plans");
    const body = JSON.parse(calls[0].body ?? "{}") as Record<string, unknown>;
    expect(body.product_id).toBe("prod_1");
    expect(body.initial_price).toBe(29);
    expect(body.currency).toBe("USD");
    expect(body.billing_period).toBe("one_time");
  });

  it("converts Whop cents to dollars and ignores unpaid payments", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { status: "paid", total: 4900, currency: "USD" },
            { status: "paid", total: 1000, currency: "USD" },
            { status: "refunded", total: 4900, currency: "USD" },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const live = await fetchWhopSales({ apiKey: "whop-key", fetchImpl });
    expect(live.ok).toBe(true);
    expect(live.sales).toBe(2);
    expect(live.revenue).toBe(59);
    expect(live.currency).toBe("usd");
  });
});
