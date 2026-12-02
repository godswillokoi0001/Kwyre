import { describe, expect, it, vi } from "vitest";
import {
  checkMxDomain,
  classifyEmailType,
  discoverContactLinks,
  enrichCreatorContact,
  extractEmailsFromHtml,
  sanitizeEmail,
} from "@/lib/creators/enrich";
import {
  buildCreatorQueries,
  creatorSeedFromSearchResult,
  discoverCreators,
  nicheTokens,
  parseFollowerCount,
  scoreNicheFit,
} from "@/lib/creators/discover";
import {
  CREATOR_EXPORT_COLUMNS,
  creatorExportRow,
  creatorsToCsv,
  creatorsToExportJson,
} from "@/lib/creators/export";
import { clampDm, gmailComposeUrl, mailtoUrl } from "@/lib/creators/links";
import { normalizePitch, buildPitchPrompt } from "@/lib/creators/pitch";
import {
  canonicalProfileUrl,
  creatorProfileFromUrl,
  isPublicHttpUrl,
  platformLabel,
} from "@/lib/creators/url";
import { searchYouTubeChannels } from "@/lib/creators/youtube";
import type { SearchResult } from "@/lib/search/webSearch";
import type { CreatorLead, EbookProject } from "@/lib/types";

const NOW = "2026-12-02T12:00:00.000Z";

function leadFixture(overrides: Partial<CreatorLead> = {}): CreatorLead {
  return {
    id: "lead-1",
    projectId: "project-1",
    name: "Sarah Builds",
    handle: "@sarahbuilds",
    platform: "instagram",
    profileUrl: "https://www.instagram.com/sarahbuilds",
    bioSnippet: "Freelance pricing breakdowns for designers.",
    niche: "freelance pricing",
    followerHint: "12.4K",
    followerCount: 12_400,
    fitScore: 78,
    email: "hello@sarahbuilds.co",
    emailType: "role_inbox",
    mxVerified: true,
    website: "https://sarahbuilds.co",
    contactSourceUrl: "https://linktr.ee/sarahbuilds",
    contactStatus: "verified_email",
    outreachStatus: "found",
    pitch: null,
    discoveredVia: "duckduckgo",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function htmlResponse(html: string): Response {
  return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
}

function fetchFromPages(pages: Record<string, string>) {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const html = pages[url];
    if (!html) return new Response("missing", { status: 404 });
    return htmlResponse(html);
  }) as unknown as typeof fetch;
}

const MX_OK = async () => [{ exchange: "mx1.mailhost.com", priority: 10 }];
const MX_NONE = async () => [];
const MX_THROWS = async () => {
  throw new Error("ENOTFOUND");
};

describe("public URL and profile validation", () => {
  it("accepts real public pages and rejects local or non-http targets", () => {
    expect(isPublicHttpUrl("https://www.instagram.com/sarahbuilds/")).toBe(true);
    expect(isPublicHttpUrl("http://127.0.0.1:3000/admin")).toBe(false);
    expect(isPublicHttpUrl("http://192.168.1.4/")).toBe(false);
    expect(isPublicHttpUrl("http://localhost/profile")).toBe(false);
    expect(isPublicHttpUrl("ftp://example.com/file")).toBe(false);
    expect(isPublicHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isPublicHttpUrl("")).toBe(false);
  });

  it("accepts profiles and rejects posts, reels, and search pages", () => {
    expect(creatorProfileFromUrl("https://instagram.com/sarah.builds?igsh=1")).toMatchObject({
      platform: "instagram",
      handle: "@sarah.builds",
    });
    expect(creatorProfileFromUrl("https://www.instagram.com/p/Cx1y2z3/")).toBeNull();
    expect(creatorProfileFromUrl("https://www.instagram.com/reel/Cx1y2z3/")).toBeNull();
    expect(creatorProfileFromUrl("https://www.instagram.com/explore/tags/pricing/")).toBeNull();
    expect(creatorProfileFromUrl("https://www.tiktok.com/@sarahbuilds/video/123")).toMatchObject({
      platform: "tiktok",
      handle: "@sarahbuilds",
    });
    expect(creatorProfileFromUrl("https://www.tiktok.com/tag/pricing")).toBeNull();
    expect(creatorProfileFromUrl("https://www.youtube.com/watch?v=abc123")).toBeNull();
    expect(creatorProfileFromUrl("https://www.youtube.com/@sarahbuilds/videos")).toMatchObject({
      platform: "youtube",
      handle: "@sarahbuilds",
    });
    expect(creatorProfileFromUrl("https://www.youtube.com/channel/UCabcdefghijklmnop")).toMatchObject({
      platform: "youtube",
      handle: "UCabcdefghijklmnop",
    });
    expect(creatorProfileFromUrl("https://sarahbuilds.substack.com/archive")).toMatchObject({
      platform: "newsletter",
      handle: "sarahbuilds",
    });
    expect(creatorProfileFromUrl("https://sarahbuilds.co")).toBeNull();
    expect(creatorProfileFromUrl("https://sarahbuilds.co", { allowWebsite: true })).toMatchObject({
      platform: "newsletter",
      handle: "sarahbuilds.co",
    });
  });

  it("canonicalizes duplicate profile URLs without touching the handle", () => {
    expect(canonicalProfileUrl("https://www.instagram.com/sarahbuilds/?utm_source=x#top")).toBe(
      "https://instagram.com/sarahbuilds",
    );
    expect(platformLabel("newsletter")).toBe("Newsletter / Web");
  });
});

describe("$0 bio and Linktree email extraction", () => {
  it("reads mailto links, visible text, and HTML-encoded addresses", () => {
    const html = `
      <a href="mailto:collab@sarahbuilds.co?subject=Partnership">Email me</a>
      <p>Or reach out at press@sarahbuilds.co.</p>
      <a href="mailto:sarah&#64;sarahbuilds.co">encoded</a>
    `;
    const emails = extractEmailsFromHtml(html).map((item) => item.email);
    expect(emails).toContain("collab@sarahbuilds.co");
    expect(emails).toContain("press@sarahbuilds.co");
    expect(emails).toContain("sarah@sarahbuilds.co");
    expect(extractEmailsFromHtml(html)[0]?.source).toBe("mailto");
  });

  it("never invents an address when the page has none", () => {
    expect(extractEmailsFromHtml("<p>DM me on Instagram for collabs.</p>")).toEqual([]);
    expect(extractEmailsFromHtml("<p>name [at] gmail [dot] com</p>")).toEqual([]);
    expect(extractEmailsFromHtml("")).toEqual([]);
  });

  it("rejects placeholders, asset names, and unhelpful mailboxes", () => {
    expect(sanitizeEmail("yourname@domain.com")).toBeNull();
    expect(sanitizeEmail("info@example.com")).toBeNull();
    expect(sanitizeEmail("someone@test.org")).toBeNull();
    expect(sanitizeEmail("noreply@realbrand.com")).toBeNull();
    expect(sanitizeEmail("logo@2x.png")).toBeNull();
    expect(sanitizeEmail("not-an-email")).toBeNull();
    expect(sanitizeEmail("hi@sarahbuilds.co?subject=Hi")).toBe("hi@sarahbuilds.co");
    expect(sanitizeEmail("Sarah.Builds@Studio.CO")).toBe("sarah.builds@studio.co");
  });

  it("classifies role inboxes separately from direct addresses", () => {
    expect(classifyEmailType("hello@sarahbuilds.co")).toBe("role_inbox");
    expect(classifyEmailType("partnerships@sarahbuilds.co")).toBe("role_inbox");
    expect(classifyEmailType("collab.team@sarahbuilds.co")).toBe("role_inbox");
    expect(classifyEmailType("sarah@sarahbuilds.co")).toBe("direct");
    expect(classifyEmailType("sarah+biz@sarahbuilds.co")).toBe("direct");
  });
});

describe("MX verification", () => {
  it("passes only when DNS returns at least one MX record", async () => {
    await expect(checkMxDomain("sarahbuilds.co", MX_OK)).resolves.toBe(true);
    await expect(checkMxDomain("sarahbuilds.co", MX_NONE)).resolves.toBe(false);
    await expect(checkMxDomain("sarahbuilds.co", MX_THROWS)).resolves.toBe(false);
    await expect(checkMxDomain("", MX_OK)).resolves.toBe(false);
  });
});

describe("contact enrichment", () => {
  it("follows a link-in-bio page and verifies the published email", async () => {
    const fetchImpl = fetchFromPages({
      "https://www.instagram.com/sarahbuilds/": `<a href="https://linktr.ee/sarahbuilds">links</a>`,
      "https://linktr.ee/sarahbuilds": `
        <a href="mailto:hello@sarahbuilds.co">Email</a>
        <a href="https://sarahbuilds.co">My site</a>
        <a href="https://www.tiktok.com/@sarahbuilds">TikTok</a>
      `,
    });

    const result = await enrichCreatorContact({
      profileUrl: "https://www.instagram.com/sarahbuilds/",
      fetchImpl,
      mxResolver: MX_OK,
      now: () => 0,
    });

    expect(result.email).toBe("hello@sarahbuilds.co");
    expect(result.emailType).toBe("role_inbox");
    expect(result.mxVerified).toBe(true);
    expect(result.contactStatus).toBe("verified_email");
    expect(result.contactSourceUrl).toBe("https://linktr.ee/sarahbuilds");
    expect(result.website).toBe("https://sarahbuilds.co");
    expect(result.secondaryLinks.some((link) => link.platform === "tiktok")).toBe(true);
  });

  it("keeps a found email unverified when the domain has no MX record", async () => {
    const fetchImpl = fetchFromPages({
      "https://beacons.ai/sarah": `<p>Business: sarah@sarahbuilds.co</p>`,
    });
    const result = await enrichCreatorContact({
      profileUrl: "https://beacons.ai/sarah",
      fetchImpl,
      mxResolver: MX_NONE,
      now: () => 0,
    });

    expect(result.email).toBe("sarah@sarahbuilds.co");
    expect(result.emailType).toBe("direct");
    expect(result.mxVerified).toBe(false);
    expect(result.contactStatus).toBe("unverified");
  });

  it("marks DM only when no public page contains an email", async () => {
    const fetchImpl = fetchFromPages({
      "https://www.instagram.com/sarahbuilds/": `<a href="https://sarahbuilds.co">site</a>`,
      "https://sarahbuilds.co": `<p>Say hi in the DMs.</p>`,
    });
    const result = await enrichCreatorContact({
      profileUrl: "https://www.instagram.com/sarahbuilds/",
      fetchImpl,
      mxResolver: MX_OK,
      now: () => 0,
    });

    expect(result.email).toBeNull();
    expect(result.emailType).toBeNull();
    expect(result.mxVerified).toBe(false);
    expect(result.contactStatus).toBe("dm_only");
    expect(result.website).toBe("https://sarahbuilds.co");
  });

  it("does not fetch private or local URLs", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await enrichCreatorContact({
      profileUrl: "http://127.0.0.1:8080/admin",
      fetchImpl,
      mxResolver: MX_OK,
    });
    expect(result.contactStatus).toBe("dm_only");
    expect(result.email).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("collects only public links and skips mailto and javascript", () => {
    const links = discoverContactLinks(
            `
       <a href="mailto:hi@site.co">m</a>
       <a href="javascript:void(0)">x</a>
       <a href="https://sarahbuilds.co/pricing">p</a>
       <a href="https://stan.store/sarah">store</a>
       <a href="http://localhost:3000/secrets">local</a>`,
      "https://linktr.ee/sarah",
    );
    expect(links.linkInBio).toEqual(["https://stan.store/sarah"]);
    expect(links.website).toEqual(["https://sarahbuilds.co/pricing"]);
  });
});

describe("creator discovery", () => {
  it("builds platform-scoped queries without inventing handles", () => {
    const queries = buildCreatorQueries("freelance pricing", "instagram");
    expect(queries).toHaveLength(1);
    expect(queries[0].platform).toBe("instagram");
    expect(queries[0].query).toContain("site:instagram.com");
    expect(queries[0].query).toContain("freelance pricing");

    expect(buildCreatorQueries("pricing", "any").map((item) => item.platform)).toEqual([
      "instagram",
      "youtube",
      "tiktok",
      "newsletter",
    ]);
  });

  it("reads follower counts only when the source states them", () => {
    expect(parseFollowerCount("12.4k followers")).toBe(12_400);
    expect(parseFollowerCount("1,200 subscribers")).toBe(1_200);
    expect(parseFollowerCount("2M followers")).toBe(2_000_000);
    expect(parseFollowerCount("big audience, no numbers")).toBeNull();
    expect(parseFollowerCount("")).toBeNull();
  });

  it("scores niche fit deterministically from real text", () => {
    const strong = scoreNicheFit("freelance pricing", {
      title: "Freelance pricing for designers",
      snippet: "I break down freelance pricing and client negotiation for independent designers.",
      handle: "@pricingdesigner",
    });
    const weak = scoreNicheFit("freelance pricing", {
      title: "Cooking with cast iron",
      snippet: "Weeknight recipes.",
      handle: "@castiron",
    });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(100);
    expect(weak).toBeGreaterThanOrEqual(1);
    expect(nicheTokens("the freelance pricing")).toEqual(["freelance", "pricing"]);
  });

  it("keeps only real profile URLs and respects known follower ranges", () => {
    const base = { niche: "freelance pricing", platform: "instagram" as const, limit: 10 };
    const post: SearchResult = {
      title: "Pricing post",
      url: "https://www.instagram.com/p/Cx1y2z3/",
      snippet: "12k followers",
      domain: "instagram.com",
      provider: "duckduckgo",
    };
    expect(creatorSeedFromSearchResult(post, base)).toBeNull();

    const profile: SearchResult = {
      title: "Sarah Builds",
      url: "https://www.instagram.com/sarahbuilds/",
      snippet: "Freelance pricing breakdowns. 12.4k followers.",
      domain: "instagram.com",
      provider: "duckduckgo",
    };
    const seed = creatorSeedFromSearchResult(profile, base);
    expect(seed).toMatchObject({
      handle: "@sarahbuilds",
      platform: "instagram",
      followerCount: 12_400,
      followerHint: "12.4K",
      contactStatus: "dm_only",
      email: null,
    });
    expect(creatorSeedFromSearchResult(profile, { ...base, minFollowers: 50_000 })).toBeNull();

    const unknownCount: SearchResult = { ...profile, snippet: "Freelance pricing breakdowns." };
    expect(
      creatorSeedFromSearchResult(unknownCount, { ...base, maxFollowers: 100_000 }),
    ).toMatchObject({ followerCount: null, followerHint: null });
  });

  it("dedupes profiles, filters platforms, and merges YouTube channels", async () => {
    const searchWeb = async () => [
      {
        title: "Sarah Builds",
        url: "https://www.instagram.com/sarahbuilds/",
        snippet: "Freelance pricing. 12.4k followers.",
        domain: "instagram.com",
        provider: "duckduckgo" as const,
      },
      {
        title: "Sarah Builds",
        url: "https://instagram.com/sarahbuilds?utm_source=newsletter",
        snippet: "Freelance pricing.",
        domain: "instagram.com",
        provider: "exa" as const,
      },
      {
        title: "Sarah on TikTok",
        url: "https://www.tiktok.com/@sarahbuilds",
        snippet: "Pricing tips.",
        domain: "tiktok.com",
        provider: "exa" as const,
      },
    ];

    const outcome = await discoverCreators(
      { niche: "freelance pricing", platform: "instagram" },
      { searchWeb, searchYouTube: async () => [] },
    );
    expect(outcome.creators).toHaveLength(1);
    expect(outcome.creators[0].handle).toBe("@sarahbuilds");
    expect(outcome.providersUsed).toContain("duckduckgo");

    const withYoutube = await discoverCreators(
      { niche: "freelance pricing", platform: "any" },
      {
        searchWeb: async () => [],
        searchYouTube: async () => [
          {
            id: "UC1234567890",
            title: "Sarah Builds",
            handle: "sarahbuilds",
            description: "Freelance pricing for designers.",
            subscriberCount: 25_000,
            url: "https://www.youtube.com/@sarahbuilds",
          },
        ],
      },
    );
    expect(withYoutube.creators[0]).toMatchObject({
      platform: "youtube",
      handle: "@sarahbuilds",
      followerCount: 25_000,
      discoveredVia: "youtube_data_api",
    });
  });

  it("returns nothing when search finds no real profile", async () => {
    const outcome = await discoverCreators(
      { niche: "freelance pricing", platform: "any" },
      { searchWeb: async () => [] },
    );
    expect(outcome.creators).toEqual([]);
  });

  it("surfaces a provider failure without creating leads", async () => {
    const outcome = await discoverCreators(
      { niche: "freelance pricing", platform: "tiktok" },
      {
        searchWeb: async () => {
          throw new Error("rate limited");
        },
      },
    );
    expect(outcome.creators).toEqual([]);
    expect(outcome.warnings[0]).toContain("rate limited");
  });
});

describe("YouTube Data API lookup", () => {
  it("uses real channel ids, handles, and subscriber counts", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/search?")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: { channelId: "UC1234567890" },
                snippet: { title: "Sarah Builds", description: "Pricing" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "UC1234567890",
              snippet: { title: "Sarah Builds", customUrl: "@sarahbuilds" },
              statistics: { subscriberCount: "25000" },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const channels = await searchYouTubeChannels({
      apiKey: "test-key",
      query: "freelance pricing creator",
      fetchImpl,
    });
    expect(channels[0]).toMatchObject({
      id: "UC1234567890",
      handle: "sarahbuilds",
      subscriberCount: 25_000,
    });
    expect(urls[0]).toContain("type=channel");
    expect(urls[1]).toContain("part=snippet,statistics");
    expect(urls.join(" ")).not.toContain("undefined");
  });

  it("never invents a subscriber count when YouTube hides it", async () => {
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/search?")) {
        return new Response(JSON.stringify({ items: [{ id: { channelId: "UCaaaaaaaaaa" } }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "UCaaaaaaaaaa",
              snippet: { title: "Hidden Count" },
              statistics: { hiddenSubscriberCount: true, subscriberCount: "900000" },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const channels = await searchYouTubeChannels({
      apiKey: "test-key",
      query: "pricing",
      fetchImpl,
    });
    expect(channels[0].subscriberCount).toBeNull();
  });

  it("returns nothing without a key", async () => {
    await expect(searchYouTubeChannels({ apiKey: "", query: "pricing" })).resolves.toEqual([]);
  });
});

describe("pitch generation and sanitization", () => {
  const pitchContext = {
    projectId: "project-1",
    allowedUrls: ["https://sarahsguides.shop/guide"],
    provider: "groq",
    model: "llama",
    now: NOW,
  };

  it("builds a prompt with the creator's real facts and hard rules", () => {
    const project = {
      id: "project-1",
      outline: null,
      selectedTopic: "Freelance Pricing",
      targetBuyer: "independent designers",
      corePromise: "Price without apologizing.",
    } as unknown as EbookProject;
    const prompt = buildPitchPrompt({
      lead: leadFixture({ pitch: null }),
      project,
      outline: null,
      profile: null,
      storeUrl: "https://sarahsguides.shop/guide",
    });
    expect(prompt).toContain("@sarahbuilds");
    expect(prompt).toContain("Freelance pricing breakdowns for designers.");
    expect(prompt).toContain("Never invent a link");
    expect(prompt).toContain("No flattery openers");
    expect(prompt).toContain("HARD RULES");
  });

  it("keeps the allowed store link and strips invented links and placeholders", () => {
    const pitch = normalizePitch(
      {
        email_subject: "A pricing guide for your audience",
        email_body:
          "Hi Sarah, your pricing breakdowns are specific. I made a guide at https://sarahsguides.shop/guide and a fake one at https://spam.example/x. TBD {{date}}",
        follow_up_subject: "One more idea",
        follow_up_body: "Worth a look? https://evil.example/phish",
        dm_message: "Quick idea: a pricing guide for your audience.",
      },
      pitchContext,
    );

    expect(pitch.emailBody).toContain("https://sarahsguides.shop/guide");
    expect(pitch.emailBody).not.toContain("spam.example");
    expect(pitch.followUpBody).not.toContain("evil.example");
    expect(pitch.emailSubject).toBe("A pricing guide for your audience");
    expect(pitch.projectId).toBe("project-1");
    expect(pitch.generatedAt).toBe(NOW);

    const longSubject = normalizePitch(
      { email_body: "A real body.", email_subject: "word ".repeat(60) },
      pitchContext,
    );
    expect(longSubject.emailSubject.length).toBeLessThanOrEqual(140);
  });

  it("clamps the DM and rejects an empty email body", () => {
    const pitch = normalizePitch(
      {
        email_subject: "Idea",
        email_body: "A real email body.",
        follow_up_body: "Follow up.",
        dm_message: "x".repeat(600),
      },
      pitchContext,
    );
    expect(pitch.dmMessage.length).toBeLessThanOrEqual(321);

    expect(() => normalizePitch({ email_body: "", email_subject: "x" }, pitchContext)).toThrow(
      /empty email/i,
    );
  });

  it("builds Gmail and mailto links with encoded subject and body", () => {
    const gmail = new URL(
      gmailComposeUrl({ to: "hello@sarahbuilds.co", subject: "Pricing idea", body: "Line 1\nLine 2" }),
    );
    expect(gmail.origin).toBe("https://mail.google.com");
    expect(gmail.searchParams.get("to")).toBe("hello@sarahbuilds.co");
    expect(gmail.searchParams.get("su")).toBe("Pricing idea");
    expect(gmail.searchParams.get("body")).toBe("Line 1\nLine 2");

    const mailto = mailtoUrl({ to: "hello@sarahbuilds.co", subject: "Hi", body: "There" });
    expect(mailto.startsWith("mailto:hello%40sarahbuilds.co?")).toBe(true);
    expect(clampDm("word ".repeat(100)).length).toBeLessThanOrEqual(321);
  });
});

describe("Knowrevo export", () => {
  it("uses the exact Knowrevo column order", () => {
    expect(CREATOR_EXPORT_COLUMNS).toEqual([
      "name",
      "handle",
      "platform",
      "email",
      "mx_verified",
      "website",
      "niche",
      "profile_url",
      "pitch_subject",
      "pitch_body",
    ]);
  });

  it("maps a lead with and without a pitch", () => {
    const withPitch = leadFixture({
      pitch: {
        projectId: "project-1",
        emailSubject: "Pricing idea",
        emailBody: "Hi Sarah",
        followUpSubject: "One more",
        followUpBody: "Worth a look?",
        dmMessage: "Quick idea",
        provider: "groq",
        model: "llama",
        generatedAt: NOW,
      },
    });
    expect(creatorExportRow(withPitch)).toMatchObject({
      name: "Sarah Builds",
      handle: "@sarahbuilds",
      platform: "instagram",
      email: "hello@sarahbuilds.co",
      mx_verified: "true",
      website: "https://sarahbuilds.co",
      niche: "freelance pricing",
      profile_url: "https://www.instagram.com/sarahbuilds",
      pitch_subject: "Pricing idea",
      pitch_body: "Hi Sarah",
    });
    expect(creatorExportRow(leadFixture({ pitch: null })).pitch_subject).toBe("");
    expect(creatorsToExportJson([withPitch])[0].pitch_body).toBe("Hi Sarah");
  });

  it("quotes commas, quotes, and newlines so the CSV parses cleanly", () => {
    const csv = creatorsToCsv([
      leadFixture({
        name: 'Sarah "SB" Builds, Ltd',
        pitch: {
          projectId: "project-1",
          emailSubject: "Pricing, with proof",
          emailBody: "Line one, with a comma\nLine two says \"hello\"",
          followUpSubject: "Follow",
          followUpBody: "Body",
          dmMessage: "DM",
          provider: "groq",
          model: "llama",
          generatedAt: NOW,
        },
      }),
    ]);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(CREATOR_EXPORT_COLUMNS.join(","));
    expect(csv).toContain('"Sarah ""SB"" Builds, Ltd"');
    expect(csv).toContain('"Line one, with a comma\nLine two says ""hello"""');
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("exports an empty list with only the header", () => {
    expect(creatorsToCsv([])).toBe(`${CREATOR_EXPORT_COLUMNS.join(",")}\r\n`);
  });
});
