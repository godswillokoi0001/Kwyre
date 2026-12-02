import { describe, expect, it } from "vitest";
import {
  normalizeVoiceProfile,
  sanitizeAdaptedChapter,
  sanitizeVoiceText,
  stripFollowerClaims,
  buildChapterVoicePrompt,
} from "@/lib/voice/voiceProfile";
import {
  DEFAULT_DISCLOSURE,
  normalizeLaunchKit,
  sanitizeLaunchCopy,
} from "@/lib/launch/launchKit";
import {
  buildListingDraft,
  clampPrice,
  fetchWhopSales,
  publishWhopProduct,
  stageListing,
} from "@/lib/whop/listing";
import type {
  EbookOutline,
  EbookProject,
  VerifiedSource,
  WhopListing,
} from "@/lib/types";

const SOURCES: VerifiedSource[] = [
  {
    title: "A real thread",
    url: "https://www.reddit.com/r/freelance/comments/abc/rates/",
    summary: "Freelancers describe inconsistent pricing.",
  },
];

function project(overrides: Partial<EbookProject> = {}): EbookProject {
  return {
    id: "project-1",
    userId: "user-1",
    status: "planned",
    nicheQuery: "freelance pricing",
    selectedTopic: "A pricing guide for freelance designers",
    targetBuyer: "A freelance designer with three clients and no rate card",
    corePromise: "Quote a project in 20 minutes with a defensible rate",
    beforeState: "Guessing at prices",
    afterState: "A repeatable quote",
    research: null,
    outline: null,
    designTheme: "editorial_serif",
    artDirection: null,
    visualStyle: "editorial_photo",
    coverImageUrl: null,
    coverImageSource: null,
    pdfStoragePath: null,
    pdfPublicUrl: null,
    wordCount: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

const OUTLINE: EbookOutline = {
  title: "The Rate Card",
  subtitle: "Quote in 20 minutes",
  target_buyer: "Freelance designers",
  core_promise: "A defensible rate",
  chapters: Array.from({ length: 8 }, (_, index) => ({
    index: index + 1,
    title: `Chapter ${index + 1}`,
    summary: "A mechanism",
    key_takeaways: ["One"],
    action_checklist: ["Step"],
  })),
};

describe("creator voice profile", () => {
  it("strips links, placeholders, and invented audience metrics", () => {
    expect(sanitizeVoiceText("I write for 120k followers — see https://madeup.example/x")).toBe(
      "I write for 120k followers — see",
    );
    expect(stripFollowerClaims("I help 45,000 subscribers ship weekly")).toBe(
      "I help a creator audience ship weekly",
    );
  });

  it("normalizes a raw model profile into typed, bounded fields", () => {
    const profile = normalizeVoiceProfile(
      {
        tone_traits: ["Dry", "Direct", "Dry"],
        cadence: "Short sentences. One idea per line.",
        vocabulary: ["rate card", "scope", "rate card"],
        signature_phrases: ["Here is the math"],
        hooks: ["Ask the question first"],
        audience_framing: "Talks to designers who already have clients.",
        do_not_use: ["delve"],
        handle: "@designer",
      },
      {
        handle: "@designer",
        name: "Sam",
        niche: "freelance pricing",
        audienceNotes: "Designers",
        samples: ["sample one", "sample two"],
      },
      { projectId: "project-1", provider: "google", model: "gemini-3.8-flash" },
    );

    expect(profile.toneTraits).toEqual(["Dry", "Direct"]);
    expect(profile.vocabulary).toEqual(["rate card", "scope"]);
    expect(profile.handle).toBe("@designer");
    expect(profile.sampleCount).toBe(2);
    expect(profile.provider).toBe("google");
    expect(profile.adaptedChapters).toEqual([]);
  });

  it("builds an adaptation prompt that protects facts and citations", () => {
    const prompt = buildChapterVoicePrompt({
      profile: normalizeVoiceProfile(
        { tone_traits: ["Dry"] },
        { handle: "@a", name: "A", niche: "n", audienceNotes: "", samples: ["x"] },
        { projectId: "project-1" },
      ),
      bookTitle: "The Rate Card",
      chapterTitle: "Chapter 1",
      chapterIndex: 1,
      chapterCount: 8,
      markdown: "## Step one\n\nAsk for the budget.",
      citations: [{ label: "Thread", url: SOURCES[0].url }],
      sources: SOURCES,
    });
    expect(prompt).toContain("MUST KEEP LINK");
    expect(prompt).toContain(SOURCES[0].url);
    expect(prompt).toContain("Change voice only");
    expect(prompt).toContain("Never add a new link");
  });
});

describe("adapted chapter sanitization", () => {
  it("removes unverified links and placeholders, keeps verified citations", () => {
    const clean = sanitizeAdaptedChapter(
      "## Step\n\nRead [the thread](https://www.reddit.com/r/freelance/comments/abc/rates/) then [this](https://madeup.example.org/fake).\n\nAlso see https://madeup.example.org/raw and [insert link here].",
      SOURCES,
      [{ label: "Thread", url: SOURCES[0].url }],
    );

    expect(clean.markdown).toContain(SOURCES[0].url);
    expect(clean.markdown).not.toContain("madeup.example.org");
    expect(clean.markdown).toContain("this");
    expect(clean.markdown).not.toContain("[insert link here]");
    expect(clean.restoredCitations).toBe(0);
  });

  it("restores a verified citation when the rewrite dropped it", () => {
    const clean = sanitizeAdaptedChapter(
      "## Step\n\nAsk for the budget before naming a number.",
      SOURCES,
      [{ label: "Thread", url: SOURCES[0].url }],
    );

    expect(clean.restoredCitations).toBe(1);
    expect(clean.markdown).toContain("## Sources");
    expect(clean.markdown).toContain(SOURCES[0].url);
  });
});

describe("launch kit", () => {
  it("sanitizes placeholders and unverified URLs from copy", () => {
    const copy = sanitizeLaunchCopy(
      "Buy the guide at [the store](https://madeup.example.org/buy) or https://example.com/x. {{date}} TBD [insert link]",
      [],
    );
    expect(copy).not.toContain("example.com");
    expect(copy).not.toContain("madeup");
    expect(copy).not.toContain("{{date}}");
    expect(copy).not.toContain("TBD");
    expect(copy).toContain("the store");
  });

  it("always produces exactly seven days and a disclosure", () => {
    const kit = normalizeLaunchKit(
      {
        days: [
          { day: 1, objective: "Tease the guide", channel: "Instagram", angle: "Show the math", asset: "Reel" },
          { day: 2, objective: "Open the waitlist", channel: "Email", angle: "One method", asset: "Email" },
        ],
        pitches: [
          {
            subject: "Collab idea",
            body: "I built a guide your audience asks for. Link: https://madeup.example.org/x",
            follow_up_subject: "One more thing",
            follow_up_body: "Happy to send a free copy.",
          },
        ],
        assets: {
          captions: ["Caption with [your link]"],
          disclosure: "",
        },
      },
      { projectId: "project-1", voiceHandle: "@a", sources: SOURCES },
    );

    expect(kit.days).toHaveLength(7);
    expect(kit.days[0].objective).toBe("Tease the guide");
    expect(kit.days[6].day).toBe(7);
    expect(kit.restoredDays).toBe(5);
    expect(kit.pitches).toHaveLength(1);
    expect(kit.pitches[0].body).not.toContain("madeup");
    expect(kit.pitches[0].followUpBody).toContain("free copy");
    expect(kit.assets.disclosure).toBe(DEFAULT_DISCLOSURE);
    expect(kit.assets.captions[0]).not.toContain("[your link]");
  });
});

describe("Whop listings", () => {
  it("clamps prices and builds honest listing copy", () => {
    expect(clampPrice("24.999")).toBe(25);
    expect(clampPrice(0)).toBe(19);
    expect(clampPrice(-4, 10)).toBe(10);

    const draft = buildListingDraft(project(), OUTLINE, 29, "USD");
    expect(draft.title).toBe("The Rate Card");
    expect(draft.price).toBe(29);
    expect(draft.currency).toBe("usd");
    expect(draft.description).toContain("8 chapters");
    expect(draft.description).toContain("No inflated claims");
    expect(draft.accessNote).toContain("Instant digital download");
  });

  it("accepts edited title, description, and access note", () => {
    const draft = buildListingDraft(project(), OUTLINE, 39, "usd", {
      title: "The Freelance Rate Card",
      description: "A short, specific listing description.",
      accessNote: "One-time payment. Lifetime PDF updates.",
    });

    expect(draft.title).toBe("The Freelance Rate Card");
    expect(draft.description).toBe("A short, specific listing description.");
    expect(draft.accessNote).toBe("One-time payment. Lifetime PDF updates.");
    expect(draft.price).toBe(39);
  });

  it("stages a preview without claiming a live listing", () => {
    const existing: WhopListing = {
      id: "listing-1",
      projectId: "project-1",
      title: "Old title",
      description: "Old",
      accessNote: "Old access note",
      price: 19,
      currency: "usd",
      mode: "preview",
      status: "preview",
      whopProductId: null,
      storeUrl: null,
      checkoutUrl: null,
      salesCount: 0,
      revenue: null,
      note: null,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };

    const staged = stageListing({
      projectId: "project-1",
      draft: buildListingDraft(project(), OUTLINE, 29, "usd"),
      mode: "preview",
      status: "preview",
      existing,
      note: "Staged preview only.",
      now: "2026-12-02T00:00:00.000Z",
    });

    expect(staged.id).toBe("listing-1");
    expect(staged.createdAt).toBe("2026-11-01T00:00:00.000Z");
    expect(staged.mode).toBe("preview");
    expect(staged.status).toBe("preview");
    expect(staged.storeUrl).toBeNull();
    expect(staged.accessNote).toContain("Instant digital download");
    expect(staged.updatedAt).toBe("2026-12-02T00:00:00.000Z");
  });

  it("publishes through Whop and only uses returned links", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      calls.push({
        url: target,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      if (target.endsWith("/accounts/me")) {
        return new Response(JSON.stringify({ id: "biz_1", route: "rate-card-shop" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "prod_1",
          route: "the-rate-card",
          default_variant: { purchase_url: "https://whop.com/checkout/prod_1" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const result = await publishWhopProduct({
      apiKey: "whop-key",
      draft: buildListingDraft(project(), OUTLINE, 29, "usd"),
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.productId).toBe("prod_1");
    expect(result.checkoutUrl).toBe("https://whop.com/checkout/prod_1");
    expect(result.storeUrl).toBe("https://whop.com/rate-card-shop");
    // The product is saved first, then the price plan is attached so the
    // listing can actually be purchased.
    expect(calls.map((call) => call.method)).toEqual(["GET", "POST", "POST"]);
    expect(calls[1].body).toContain("Access:");
    expect(calls[1].body).toContain("Instant digital download");
    expect(calls[2].url).toContain("/plans");
    expect(calls[2].body).toContain('"initial_price":29');
    expect(calls[2].body).toContain('"currency":"USD"');
    expect(result.note).toContain("Live price attached");
  });

  it("updates an existing product with PATCH", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${String(url)}`);
      if (String(url).endsWith("/accounts/me")) {
        return new Response(JSON.stringify({ id: "biz_1" }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "prod_1" }), { status: 200 });
    }) as unknown as typeof fetch;

    const result = await publishWhopProduct({
      apiKey: "whop-key",
      draft: buildListingDraft(project(), OUTLINE, 29, "usd"),
      existingProductId: "prod_1",
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    expect(calls[1]).toContain("PATCH");
    expect(calls[1]).toContain("/products/prod_1");
  });

  it("returns a readable failure instead of throwing", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: { message: "invalid api key" } }), {
        status: 401,
      })) as unknown as typeof fetch;

    const result = await publishWhopProduct({
      apiKey: "bad-key",
      draft: buildListingDraft(project(), OUTLINE, 29, "usd"),
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain("invalid api key");
    expect(result.error).toContain("401");
  });

  it("reads real sales totals and never fabricates them", async () => {
    const paid = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { status: "paid", total: 2900, currency: "USD" },
            { status: "paid", total: 1900, currency: "USD" },
            { status: "open", total: 2900, currency: "USD" },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const live = await fetchWhopSales({ apiKey: "whop-key", fetchImpl: paid });
    expect(live.ok).toBe(true);
    expect(live.sales).toBe(2);
    expect(live.revenue).toBe(48);
    expect(live.currency).toBe("usd");

    const offline = (async () =>
      new Response(JSON.stringify({ error: { message: "down" } }), { status: 500 })) as unknown as typeof fetch;
    const failed = await fetchWhopSales({ apiKey: "whop-key", fetchImpl: offline });
    expect(failed.ok).toBe(false);
    expect(failed.sales).toBeNull();
    expect(failed.revenue).toBeNull();
    expect(failed.error).toContain("down");
  });
});
