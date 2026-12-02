import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  analyzePhotoBuffer,
  buildAirbnbOutreach,
  enhanceListingPhoto,
  recipeFor,
} from "@/lib/sideHustles/airbnb";
import {
  adFrameDataUrl,
  buildAdOutreach,
  buildAdSvg,
  fallbackAdCreative,
  normalizeAdCreative,
} from "@/lib/sideHustles/ads";
import { decodeDataUrl, srtTime } from "@/lib/sideHustles/media";
import { ideaTitles, searchListingIdeas } from "@/lib/sideHustles/ideas";
import {
  buildProductionSheet,
  buildShortsOutreach,
  buildShortsPrompt,
  buildSrt,
  buildStoryboardSvg,
  fallbackShortsScript,
  normalizeShortsScript,
  normalizeUnsplashPhoto,
} from "@/lib/sideHustles/shorts";
import { buildSideHustleDraft, pushSideHustleToWhop } from "@/lib/sideHustles/whop";
import { buildZip } from "@/lib/sideHustles/zip";
import type { SideHustleProject } from "@/lib/types";

const NOW = "2026-12-02T12:00:00.000Z";

function projectFixture(
  moduleType: SideHustleProject["moduleType"],
  output: Record<string, unknown> = {},
): SideHustleProject {
  return {
    id: `project-${moduleType}`,
    moduleType,
    title: `${moduleType} package`,
    status: "ready",
    input: {},
    output,
    outreachCopy: null,
    whopListingId: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

async function sampleImage(dark = false): Promise<Buffer> {
  return sharp({
    create: {
      width: 900,
      height: 675,
      channels: 3,
      background: dark ? { r: 28, g: 30, b: 38 } : { r: 148, g: 138, b: 126 },
    },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe("Airbnb photo analysis and $0 enhancement", () => {
  it("measures real pixels and flags an underexposed photo", async () => {
    const analysis = await analyzePhotoBuffer(await sampleImage(true));
    expect(analysis.brightness).toBeLessThan(40);
    expect(analysis.score).toBeLessThan(90);
    expect(analysis.issues.length).toBeGreaterThan(0);
    expect(analysis.issues.join(" ")).toMatch(/underexposed|dark/i);
    expect(analysis.aspect).toBe("landscape");
  });

  it("always returns a brighter before/after pair with the local pipeline", async () => {
    const before = await sampleImage(true);
    const result = await enhanceListingPhoto(before);

    expect(result.source).toBe("local");
    expect(result.afterDataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(result.beforeDataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(result.recipe.brightness).toBeGreaterThan(1);

    const after = decodeDataUrl(result.afterDataUrl);
    expect(after).not.toBeNull();
    const afterAnalysis = await analyzePhotoBuffer(after!.buffer);
    const originalAnalysis = await analyzePhotoBuffer(before);
    expect(afterAnalysis.brightness).toBeGreaterThan(originalAnalysis.brightness);

    const meta = await sharp(after!.buffer).metadata();
    expect(meta.width).toBeLessThanOrEqual(1_600);
    expect(meta.height).toBeLessThanOrEqual(1_600);
  });

  it("falls back cleanly when Cloudflare fails", async () => {
    const fetchImpl = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const result = await enhanceListingPhoto(await sampleImage(true), {
      cloudflare: { accountId: "acct", apiToken: "token" },
      useCloudflare: true,
      fetchImpl,
      timeoutMs: 1_000,
    });
    expect(result.source).toBe("local");
    expect(result.note).toMatch(/unavailable|fallback|pipeline/i);
    expect(result.afterDataUrl).toContain("data:image/jpeg");
  });

  it("derives a bounded enhancement recipe", async () => {
    const analysis = await analyzePhotoBuffer(await sampleImage(false));
    const recipe = recipeFor(analysis);
    expect(recipe.brightness).toBeGreaterThanOrEqual(0.94);
    expect(recipe.brightness).toBeLessThanOrEqual(1.4);
    expect(recipe.contrast).toBeGreaterThanOrEqual(1);
    expect(Math.abs(recipe.warmth)).toBeLessThanOrEqual(0.06);
  });

  it("writes an honest host outreach without fake performance claims", () => {
    const outreach = buildAirbnbOutreach({
      location: "Asheville, NC",
      photoCount: 4,
      issues: ["Underexposed — the room reads dark and small."],
    });
    expect(outreach.subject).toContain("Asheville");
    expect(outreach.body).toContain("$49");
    expect(outreach.body).toContain("4 photos");
    expect(outreach.body.toLowerCase()).not.toContain("occupancy");
    expect(outreach.dm.length).toBeLessThan(400);
  });
});

describe("local ad remake", () => {
  it("builds a complete ad from inputs with no key", () => {
    const creative = fallbackAdCreative({
      business: "Northline Roofing",
      niche: "roofing",
      offer: "Free roof inspection",
      weakAd: "We do roofs. Call us today!!!",
    });
    expect(creative.headline.length).toBeGreaterThan(10);
    expect(creative.badge).toBe("Free roof inspection");
    expect(creative.caption).toContain("Northline Roofing");
    expect(creative.caption).not.toMatch(/\[|\]|\{\{/);
  });

  it("sanitizes placeholders, banned phrases, and URLs", () => {
    const creative = normalizeAdCreative(
      {
        headline: "A game-changer for [City] homeowners",
        subheadline: "Visit https://spam.example for a free quote",
        badge: "TBD",
        cta: "Call now",
        caption: "In today's fast-paced world we delve into roofing. {{date}}",
        background_prompt: "Roof at dusk, no text",
      },
      { business: "Northline", niche: "roofing", offer: "", weakAd: "" },
    );
    expect(creative.headline).not.toContain("[City]");
    expect(creative.headline.toLowerCase()).not.toContain("game-changer");
    expect(creative.subheadline).not.toContain("spam.example");
    expect(creative.badge).toBe("Free estimate");
    expect(creative.caption.toLowerCase()).not.toContain("delve");
    expect(creative.caption).not.toContain("{{date}}");
  });

  it("renders square and story frames with real vector text", () => {
    const creative = fallbackAdCreative({
      business: "Northline Roofing",
      niche: "roofing",
      offer: "Free inspection",
      weakAd: "",
    });
    const square = buildAdSvg(creative, "square");
    const story = buildAdSvg(creative, "story");

    expect(square.width).toBe(1_080);
    expect(square.height).toBe(1_080);
    expect(story.height).toBe(1_920);
    expect(square.svg).toContain("<text");
    expect(square.svg).toContain("Northline");
    expect(square.svg).not.toContain("<script");
    expect(square.svg).not.toContain("<foreignObject");
    expect(adFrameDataUrl(square).startsWith("data:image/svg+xml")).toBe(true);
  });

  it("escapes ad copy instead of injecting markup", () => {
    const creative = fallbackAdCreative({
      business: 'Northline <Roofing> "Co"',
      niche: "roofing",
      offer: "Free inspection",
      weakAd: "",
    });
    const frame = buildAdSvg(creative, "square");
    expect(frame.svg).toContain("&lt;Roofing&gt;");
    expect(frame.svg).not.toContain("<Roofing>");
  });

  it("pitches a $200/mo rotation", () => {
    const creative = fallbackAdCreative({
      business: "Northline",
      niche: "roofing",
      offer: "Free inspection",
      weakAd: "",
    });
    const outreach = buildAdOutreach(creative);
    expect(outreach.body).toContain("$200/mo");
    expect(outreach.offer).toBe("$200/mo");
    expect(outreach.dm.toLowerCase()).not.toContain("guaranteed");
  });
});

describe("faceless Shorts script, scenes, and SRT", () => {
  it("normalizes a six-scene script into sequential timestamps", () => {
    const raw = {
      title: "The quote rewrite",
      hook: "Your quote is not too high. It is too vague.",
      scenes: Array.from({ length: 6 }, (_, index) => ({
        line: `Scene ${index + 1} narration line that is specific and short.`,
        caption: `Caption ${index + 1}`,
        visual_prompt: "Photorealistic desk, no text, no logos, no faces",
      })),
      cta: "Grab the checklist in the description.",
    };
    const script = normalizeShortsScript(raw, { topic: "freelance quotes", audience: "freelancers" });

    expect(script.scenes).toHaveLength(6);
    expect(script.scenes[0].start).toBe(0);
    expect(script.scenes[0].end).toBe(7);
    expect(script.scenes[1].start).toBe(7);
    expect(script.totalSeconds).toBe(42);
    expect(script.hook).toContain("Your quote");
  });

  it("keeps a keyless fallback when the model returns too few scenes", () => {
    const script = normalizeShortsScript(
      { scenes: [{ line: "Only one scene", caption: "One" }] },
      { topic: "pricing", audience: "designers" },
    );
    expect(script.scenes.length).toBe(6);
    expect(script.scenes[script.scenes.length - 1].end).toBeGreaterThan(30);
  });

  it("writes a standards-compliant SRT and production sheet", () => {
    const script = fallbackShortsScript({ topic: "freelance pricing", audience: "designers" });
    const srt = buildSrt(script);
    expect(srt.startsWith("1\n00:00:00,000 --> 00:00:07,000\n")).toBe(true);
    expect(srt).toContain("6\n00:00:35,000 --> 00:00:42,000");
    expect(srt.trim().split("\n\n").length).toBe(6);

    const sheet = buildProductionSheet(script);
    expect(sheet).toContain("| # | Time | Narration | Caption | Visual prompt |");
    expect(sheet).toContain("**CTA:**");
    expect(sheet).toContain("9:16");
  });

  it("formats timestamps with milliseconds and hours", () => {
    expect(srtTime(0)).toBe("00:00:00,000");
    expect(srtTime(3.5)).toBe("00:00:03,500");
    expect(srtTime(3_661.25)).toBe("01:01:01,250");
  });

  it("builds a 1080x1920 storyboard with safe caption text", () => {
    const script = fallbackShortsScript({ topic: "pricing", audience: "designers" });
    const svg = buildStoryboardSvg(script.scenes[0], script.title);
    expect(svg).toContain('width="1080"');
    expect(svg).toContain('height="1920"');
    expect(svg).toContain("SCENE 1");
    expect(svg).not.toContain("<script");
  });

  it("reads Unsplash photos and rejects malformed responses", () => {
    expect(
      normalizeUnsplashPhoto({
        results: [
          {
            alt_description: "Desk",
            user: { name: "Ada" },
            urls: { regular: "https://images.unsplash.com/photo-1" },
          },
        ],
      }),
    ).toEqual({
      url: "https://images.unsplash.com/photo-1",
      alt: "Desk",
      photographer: "Ada",
    });
    expect(normalizeUnsplashPhoto({ results: [] })).toBeNull();
    expect(normalizeUnsplashPhoto(null)).toBeNull();
  });

  it("passes public search signals into the AI prompt", () => {
    const prompt = buildShortsPrompt(
      { topic: "pricing", audience: "designers" },
      ["How to raise freelance rates"],
    );
    expect(prompt).toContain("PUBLIC SEARCH SIGNALS");
    expect(prompt).toContain("How to raise freelance rates");
  });

  it("offers a $150/mo repurposing pitch", () => {
    const script = fallbackShortsScript({ topic: "pricing", audience: "designers" });
    const outreach = buildShortsOutreach(script);
    expect(outreach.body).toContain("$150/mo");
    expect(outreach.offer).toBe("$150/mo");
    expect(outreach.body.toLowerCase()).not.toContain("guaranteed views");
  });
});

describe("public listing ideas", () => {
  it("reads real public result titles and URLs for a city", async () => {
    const html = `
      <a class="result__a" href="https://www.airbnb.com/rooms/123">Cabin with a bright living room</a>
      <a class="result__snippet">A guest review mentions the photos were accurate and the room was bright.</a>
      <a class="result__a" href="https://example.com/fake">Fake result</a>
    `;
    const fetchImpl = (async () => new Response(html, { status: 200 })) as unknown as typeof fetch;
    const result = await searchListingIdeas("Asheville, NC", {}, fetchImpl);
    expect(result.ideas.length).toBe(1);
    expect(result.ideas[0].url).toContain("airbnb.com/rooms/123");
    expect(result.ideas[0].domain).toBe("airbnb.com");
    expect(result.providers).toContain("duckduckgo");
    expect(ideaTitles(result.ideas)).toEqual(["Cabin with a bright living room"]);
  });

  it("returns an honest empty note when search yields nothing", async () => {
    const fetchImpl = (async () => new Response("blocked", { status: 503 })) as unknown as typeof fetch;
    const result = await searchListingIdeas("Nowhere", {}, fetchImpl);
    expect(result.ideas).toEqual([]);
    expect(result.note).toContain("Upload listing photos instead");
  });
});

describe("ZIP pack writer", () => {
  it("writes a readable zip structure with stored entries", () => {
    const zip = buildZip([
      { name: "README.txt", data: "hello" },
      { name: "enhanced/photo-01.jpg", data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
    ]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.toString("utf8")).toContain("README.txt");
    expect(zip.toString("utf8")).toContain("enhanced/photo-01.jpg");
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    expect(zip.readUInt16LE(zip.length - 12)).toBe(2);
  });
});

describe("Whop handoff for all three studios", () => {
  it("uses a sensible price and honest copy per module", () => {
    const airbnb = projectFixture("airbnb", {
      photos: [{ before: "data:image/jpeg;base64,AA==", after: "data:image/jpeg;base64,AA==" }],
    });
    const ads = projectFixture("ads", {
      creative: { business: "Northline", niche: "roofing", headline: "A roof that lasts" },
    });
    const shorts = projectFixture("shorts", { script: { title: "The quote rewrite" } });

    expect(buildSideHustleDraft(airbnb).price).toBe(49);
    expect(buildSideHustleDraft(ads).price).toBe(99);
    expect(buildSideHustleDraft(shorts).price).toBe(149);
    expect(buildSideHustleDraft(airbnb).description).toContain("before/after");
    expect(buildSideHustleDraft(ads).description).toContain("1080×1080");
    expect(buildSideHustleDraft(shorts).description).toContain(".srt");
    expect(buildSideHustleDraft(airbnb, 39).price).toBe(39);
  });

  it("stages a preview without inventing URLs when no key exists", async () => {
    const result = await pushSideHustleToWhop({
      project: projectFixture("airbnb"),
      apiKey: null,
    });
    expect(result.published).toBe(false);
    expect(result.state.mode).toBe("preview");
    expect(result.state.status).toBe("preview");
    expect(result.state.storeUrl).toBeNull();
    expect(result.state.checkoutUrl).toBeNull();
    expect(result.state.note).toContain("Whop API key");
  });

  it("publishes only URLs returned by Whop", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/accounts/me")) {
        return new Response(JSON.stringify({ id: "acct_1", route: "sarah" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "prod_1",
          route: "roof-ad",
          default_variant: { purchase_url: "https://whop.com/checkout/prod_1" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const result = await pushSideHustleToWhop({
      project: projectFixture("ads"),
      apiKey: "whop_key",
      fetchImpl,
    });

    expect(result.published).toBe(true);
    expect(result.state.status).toBe("published");
    expect(result.state.productId).toBe("prod_1");
    expect(result.state.storeUrl).toBe("https://whop.com/sarah");
    expect(result.state.checkoutUrl).toBe("https://whop.com/checkout/prod_1");
    expect(calls.some((url) => url.includes("/products"))).toBe(true);
  });

  it("keeps a failed push local and marked for attention", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: "Invalid key" }), { status: 401 })) as unknown as typeof fetch;
    const result = await pushSideHustleToWhop({
      project: projectFixture("shorts"),
      apiKey: "bad",
      fetchImpl,
    });
    expect(result.published).toBe(false);
    expect(result.state.status).toBe("needs_attention");
    expect(result.state.storeUrl).toBeNull();
  });
});
