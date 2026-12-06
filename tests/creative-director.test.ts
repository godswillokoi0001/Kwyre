import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  buildDeterministicChapterPlan,
  illustrateChapter,
  illustrateCover,
} from "@/lib/media/creativeDirector";
import { compressImageDataUri } from "@/lib/media/imagePool";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { PROJECT_LIST_COLUMNS } from "@/lib/store/supabase";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import type { EbookChapter, EbookProject } from "@/lib/types";

function makeProject(overrides: Partial<EbookProject> = {}): EbookProject {
  return {
    id: "proj-1",
    userId: "user-1",
    status: "writing",
    nicheQuery: "ergonomic home office workspace",
    selectedTopic: "The Productive Desk Blueprint",
    targetBuyer: "Remote engineers and solo founders",
    corePromise: "Cut neck fatigue and ship deep work daily.",
    beforeState: "Cluttered desk and afternoon fatigue",
    afterState: "Calm, ergonomic workflow",
    research: null,
    outline: {
      title: "The Productive Desk Blueprint",
      subtitle: "Designing workspaces that sustain focus",
      target_buyer: "Remote founders",
      core_promise: "Daily clarity",
      chapters: [],
    },
    designTheme: "editorial_serif",
    authorName: "Atlas Desk Lab",
    artDirection: autoArtDirection("ergonomic home office workspace", 0),
    visualStyle: "editorial_photo",
    coverImageUrl: null,
    coverImageSource: null,
    coverImagePrompt: null,
    pdfStoragePath: null,
    pdfPublicUrl: null,
    wordCount: 1500,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeChapter(overrides: Partial<EbookChapter> = {}): EbookChapter {
  return {
    id: "ch-1",
    projectId: "proj-1",
    chapterIndex: 1,
    title: "Ergonomic Workspace Mechanics",
    summary: "Position your screen, lighting, and desk height for effortless posture.",
    contentMarkdown: [
      "Opening lead paragraph explaining why geometry shapes energy across eight-hour sprints.",
      "",
      "## Lighting and Monitor Sightlines",
      "",
      "Keep natural daylight perpendicular to the screen so reflections never pinch the eyes.",
      "",
      "## Chair Geometry and Wrist Neutrality",
      "",
      "Adjust seat depth so knees clear the front edge by three fingers.",
      "",
      "## Acoustics and Visual Calm",
      "",
      "Remove stray cables and bright packaging from your peripheral cone.",
    ].join("\n"),
    keyTakeaways: ["Place monitor at eye level", "Keep wrists flat", "Use indirect task light"],
    actionChecklist: [
      "Measure seated elbow height",
      "Angle desk lamp 30 degrees away",
      "Clear desktop clutter",
    ],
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
    ...overrides,
  };
}

describe("Autonomous Creative Director", () => {
  it("plans 3-5 visuals across distinct chapter headings with FLUX majority", () => {
    const project = makeProject();
    const chapter = makeChapter();

    const balanced = buildDeterministicChapterPlan({
      project,
      chapter,
      density: "balanced",
      artDirection: project.artDirection!,
    });
    expect(balanced.slots).toHaveLength(2);
    expect(balanced.blocks.length).toBeGreaterThanOrEqual(1);
    expect(balanced.slots.length + balanced.blocks.length).toBeGreaterThanOrEqual(3);

    const rich = buildDeterministicChapterPlan({
      project,
      chapter,
      density: "rich",
      artDirection: project.artDirection!,
    });
    expect(rich.slots).toHaveLength(3);
    expect(rich.blocks).toHaveLength(2);
    expect(rich.slots.length + rich.blocks.length).toBe(5);
    const aiCount = rich.slots.filter((s) => s.sourceIntent === "ai_illustration").length;
    expect(aiCount).toBeGreaterThanOrEqual(2);
  });

  it("sends strict { prompt, steps: 4 } to Cloudflare FLUX and compresses images with sharp", async () => {
    const tinyPng = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 30, g: 80, b: 60 } },
    })
      .png()
      .toBuffer();
    const pngBase64 = tinyPng.toString("base64");

    const cloudflarePayloads: Record<string, unknown>[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes("workers-ai") || target.includes("/ai/run/")) {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        cloudflarePayloads.push(parsed);
        return new Response(JSON.stringify({ result: { image: pngBase64 }, success: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (target.startsWith("https://pixabay.com/api/")) {
        return new Response(JSON.stringify({ hits: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const project = makeProject();
    const chapter = makeChapter();
    const creds = {
      cloudflare: { accountId: "acct_abc", apiToken: "cf_tok_123" },
      pixabay: "px_123",
    };

    const cover = await illustrateCover({
      project,
      credentials: creds,
      includePollinations: false,
      fetchImpl,
    });
    expect(cover.coverImageSource).toBe("flux");
    expect(cover.coverImageUrl.startsWith("data:image/jpeg;base64,")).toBe(true);

    const coverMeta = await sharp(
      Buffer.from(cover.coverImageUrl.split(",")[1] ?? "", "base64"),
    ).metadata();
    expect(coverMeta.width).toBe(1200);
    expect(coverMeta.height).toBe(1600);

    const chResult = await illustrateChapter({
      project,
      chapter,
      credentials: creds,
      density: "rich",
      includePollinations: false,
      fetchImpl,
    });

    expect(chResult.chapterVisuals.length).toBe(3);
    expect(chResult.counts.visualBlocks).toBe(2);
    expect(chResult.counts.totalVisuals).toBe(5);
    expect(chResult.counts.fluxIllustrations).toBe(3);

    // Every Cloudflare FLUX payload strictly contains ONLY prompt and steps: 4
    expect(cloudflarePayloads.length).toBeGreaterThanOrEqual(4);
    for (const payload of cloudflarePayloads) {
      expect(Object.keys(payload).sort()).toEqual(["prompt", "steps"]);
      expect(payload.steps).toBe(4);
      expect(payload).not.toHaveProperty("width");
      expect(payload).not.toHaveProperty("height");
      expect(payload).not.toHaveProperty("seed");
    }

    const wideMeta = await sharp(
      Buffer.from(chResult.chapterVisuals[0].dataUrl.split(",")[1] ?? "", "base64"),
    ).metadata();
    expect(wideMeta.width).toBe(1600);
    expect(wideMeta.height).toBe(900);

    const splitMeta = await sharp(
      Buffer.from(chResult.chapterVisuals[1].dataUrl.split(",")[1] ?? "", "base64"),
    ).metadata();
    expect(splitMeta.width).toBe(1200);
    expect(splitMeta.height).toBe(900);
  });

  it("handles Cloudflare 401 and 429 cleanly with Pixabay fallback and explicit diagnostics", async () => {
    const tinyJpg = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 120, g: 90, b: 60 } },
    })
      .jpeg()
      .toBuffer();

    const authFailFetch = (async () =>
      new Response(JSON.stringify({ errors: [{ message: "Authentication error" }] }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    const authRes = await illustrateCover({
      project: makeProject(),
      credentials: { cloudflare: { accountId: "acct", apiToken: "bad" } },
      includePollinations: false,
      fetchImpl: authFailFetch,
    });
    expect(authRes.coverImageSource).toBe("typographic");
    expect(authRes.diagnostic.code).toBe("auth_error");
    expect(authRes.diagnostic.message).toContain("401/403");

    const quotaFetch = (async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes("/ai/run/")) {
        return new Response("Daily neuron cap reached", { status: 429 });
      }
      if (target.startsWith("https://pixabay.com/api/")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: 9,
                type: "illustration",
                user: "ArtistPix",
                tags: "ergonomic chair posture lighting",
                webformatURL: "https://pixabay.com/get/small.jpg",
                largeImageURL: "https://pixabay.com/get/large.jpg",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (target === "https://pixabay.com/get/large.jpg") {
        return new Response(new Uint8Array(tinyJpg), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      return new Response("err", { status: 404 });
    }) as unknown as typeof fetch;

    const chQuota = await illustrateChapter({
      project: makeProject(),
      chapter: makeChapter(),
      credentials: { cloudflare: { accountId: "acct", apiToken: "tok" }, pixabay: "px_key" },
      density: "balanced",
      includePollinations: false,
      fetchImpl: quotaFetch,
    });
    expect(chQuota.chapterVisuals.length).toBeGreaterThanOrEqual(1);
    expect(chQuota.chapterVisuals[0].source).toBe("pixabay");
    expect(chQuota.diagnostic.code).toBe("quota_exceeded");
  });

  it("excludes heavy base64 columns from Supabase listProjects selects", () => {
    expect(PROJECT_LIST_COLUMNS).not.toContain("cover_image_url");
    expect(PROJECT_LIST_COLUMNS).not.toContain("cover_image_prompt");
    expect(PROJECT_LIST_COLUMNS).not.toContain("hero_image_url");
    expect(PROJECT_LIST_COLUMNS).not.toContain("chapter_visuals_json");
  });

  it("interleaves chapterVisuals cleanly across sections in PDF HTML with zero SVGs", async () => {
    const tinyJpg = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 20, g: 90, b: 120 } },
    })
      .jpeg()
      .toBuffer();
    const imgUri = await compressImageDataUri(
      `data:image/jpeg;base64,${tinyJpg.toString("base64")}`,
      "chapter_wide",
    );

    const html = renderEbookHtml({
      title: "Illustrated Playbook",
      subtitle: "Zero SVGs, magazine rhythm",
      theme: "editorial_serif",
      chapters: [
        {
          ...makeChapter(),
          chapterVisuals: [
            {
              id: "v1",
              afterHeadingIndex: 0,
              source: "flux",
              kind: "ai_illustration",
              dataUrl: imgUri,
              caption: "Opening geometric perspective",
            },
            {
              id: "v2",
              afterHeadingIndex: 2,
              source: "pixabay",
              kind: "real_photo",
              dataUrl: imgUri,
              caption: "Ergonomic desk posture in daylight",
              attribution: "Pixabay photo by Studio",
            },
          ],
        },
      ],
    });

    expect(html).not.toContain("<svg");
    expect(html).not.toContain("data:image/svg+xml");
    expect(html).toContain("chapter-inline-wide");
    expect(html).toContain("chapter-inline-split");
    expect(html).toContain("Opening geometric perspective");
    expect(html).toContain("Ergonomic desk posture in daylight");
    expect(html).toContain("break-inside: avoid");
  });
});
