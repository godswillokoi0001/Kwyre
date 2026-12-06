import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildDeterministicChapterPlan } from "@/lib/media/creativeDirector";
import {
  compressImageDataUri,
  requestPixabayImage,
} from "@/lib/media/imagePool";
import { autoArtDirection } from "@/lib/pdf/artDirection";
import { isValidPdfBuffer } from "@/lib/pdf/browserRender";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { validateVisualBlock } from "@/lib/pdf/visualBlocks";
import {
  buildTrackerMilestones,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { fetchCreatorWritingSamples } from "@/lib/voice/fetchCreatorSamples";
import type { EbookChapter, EbookProject } from "@/lib/types";

describe("Emergency quality fixes: Media, PDF Integrity, Layout & Voice Discovery", () => {
  it("enforces Pixabay image_type=photo, prevents duplicates across a book, and flattens alpha transparency to #FAF9F7", async () => {
    // 1. Transparent PNG must flatten onto light cream (#FAF9F7), never solid black
    const transparentPng = await sharp({
      create: {
        width: 1024,
        height: 1024,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();

    const flattenedUri = await compressImageDataUri(
      `data:image/png;base64,${transparentPng.toString("base64")}`,
      "chapter_wide",
    );
    expect(flattenedUri.startsWith("data:image/jpeg;base64,")).toBe(true);
    const flattenedBuf = Buffer.from(flattenedUri.split(",")[1] ?? "", "base64");
    const { data: pixels } = await sharp(flattenedBuf).raw().toBuffer({ resolveWithObject: true });
    // Center pixel should be warm off-white (#FAF9F7 ~ rgb(250, 249, 247)), NOT black (0,0,0)
    expect(pixels[0]).toBeGreaterThan(235);
    expect(pixels[1]).toBeGreaterThan(235);
    expect(pixels[2]).toBeGreaterThan(235);

    // 2. Pixabay requests strictly use image_type=photo and exclude already-used IDs
    const urls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const target = String(input);
      urls.push(target);
      if (target.startsWith("https://pixabay.com/api/")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: 1001,
                type: "vector/svg",
                user: "ClipArtist",
                tags: "sad cartoon",
                webformatURL: "https://pixabay.com/get/vec.svg",
                largeImageURL: "https://pixabay.com/get/vec.svg",
              },
              {
                id: 1002,
                type: "photo",
                user: "DeskPhotog",
                tags: "desk laptop",
                webformatURL: "https://pixabay.com/get/1002_640.jpg",
                largeImageURL: "https://pixabay.com/get/1002_1280.jpg",
              },
              {
                id: 1003,
                type: "photo",
                user: "OfficePhotog",
                tags: "office sunlight",
                webformatURL: "https://pixabay.com/get/1003_640.jpg",
                largeImageURL: "https://pixabay.com/get/1003_1280.jpg",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }) as unknown as typeof fetch;

    const usedKeys = new Set<string>();
    const first = await requestPixabayImage({
      apiKey: "px-key",
      query: "minimalist desk laptop",
      imageType: "vector",
      excludeAssetKeys: usedKeys,
      fetchImpl,
    });
    expect(urls[0]).toContain("image_type=photo");
    expect(first.assetKey).toBe("pixabay:1002");
    if (first.assetKey) usedKeys.add(first.assetKey);

    const second = await requestPixabayImage({
      apiKey: "px-key",
      query: "minimalist desk laptop",
      excludeAssetKeys: usedKeys,
      fetchImpl,
    });
    expect(second.assetKey).toBe("pixabay:1003");
  });

  it("validates PDF binary headers, trailer %%EOF, and minimum size cleanly", () => {
    const corrupt = Buffer.from(JSON.stringify({ error: "not a pdf" }), "utf8");
    expect(isValidPdfBuffer(corrupt, 2048)).toBe(false);

    const tooSmall = Buffer.from("%PDF-1.4\n%%EOF", "utf8");
    expect(isValidPdfBuffer(tooSmall, 2048)).toBe(false);

    const validBody = `%PDF-1.4\n${"0".repeat(2500)}\n%%EOF\n`;
    expect(isValidPdfBuffer(Buffer.from(validBody, "utf8"), 2048)).toBe(true);
  });

  it("fixes step_flow truncation, TOC grid isolation, 14-day range parsing, escaped math/currency, and removes internal archetype labels", () => {
    const longStep =
      "Calculate Net Liquidity Reserve by taking cash in checking and subtracting total incoming tax obligations and recurring rent commitments cleanly.";
    const stepBlock = validateVisualBlock({
      kind: "step_flow",
      title: "Cash Sequence",
      steps: [
        { label: "Step 1", detail: longStep },
        { label: "Step 2", detail: "Transfer 15 percent immediately to your tax vault." },
      ],
    });
    expect(stepBlock?.kind).toBe("step_flow");
    if (stepBlock?.kind === "step_flow") {
      expect(stepBlock.steps[0].detail).toBe(longStep);
      expect(stepBlock.steps[0].detail).not.toContain("incom…");
    }

    const chapter: EbookChapter = {
      id: "c1",
      projectId: "p1",
      chapterIndex: 1,
      title: "Cash Flow Reserves",
      summary: "Keep at least \\$500 and avoid £200 mismatches.",
      contentMarkdown: [
        "Set your floor at \\$50 or £200 depending on overhead [ ].",
        "",
        "```js",
        "for (var $i=0;$ i < 3; i++) { total += fee; }",
        "```",
        "",
        "Include [Insert payment link here] right below your total.",
        "",
        "- Day 1-2: Audit overdue invoices and list balances",
        "- Day 10-12: Send final structured settlement reminder",
      ].join("\n"),
      keyTakeaways: ["Separate \\$500 buffer first."],
      actionChecklist: [longStep, "Verify recurring subscriptions."],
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
    };

    const project: EbookProject = {
      id: "p1",
      userId: "u1",
      status: "writing",
      nicheQuery: "freelance cash flow",
      selectedTopic: "Cash Flow Reserves",
      targetBuyer: "Solo consultants",
      corePromise: "Protect cash reserves with \\$500 minimum buffer",
      beforeState: "Cash crunches",
      afterState: "Predictable runway",
      research: null,
      outline: {
        title: "Cash-Flow Sentinel",
        subtitle: "Avoid \\$50 leaks every week",
        target_buyer: "Solo consultants",
        core_promise: "Protect cash reserves",
        chapters: [],
      },
      designTheme: "bold_playbook",
      designArchetype: "bold_bestseller",
      designSpec: null,
      designStatus: "idle",
      authorName: null,
      artDirection: autoArtDirection("freelance cash flow", 0),
      visualStyle: "editorial_photo",
      coverImageUrl: null,
      coverImageSource: null,
      coverImagePrompt: null,
      pdfStoragePath: null,
      pdfPublicUrl: null,
      wordCount: 1000,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const plan = buildDeterministicChapterPlan({
      project,
      chapter,
      density: "balanced",
      artDirection: project.artDirection!,
    });
    const planStep = plan.blocks.find((b) => b.kind === "step_flow");
    if (planStep?.kind === "step_flow") {
      expect(planStep.steps[0].detail).toBe(longStep);
    }

    const milestones = buildTrackerMilestones([chapter]);
    expect(milestones).toHaveLength(14);
    expect(milestones[0].milestone).toBe("Audit overdue invoices and list balances");
    expect(milestones[0].milestone).not.toMatch(/^2:/);
    expect(milestones[9].milestone).toBe("Send final structured settlement reminder");

    const sanitized = sanitizeChapterProse(chapter.contentMarkdown);
    expect(sanitized).toContain("$50");
    expect(sanitized).not.toContain("\\$50");
    expect(sanitized).not.toContain("$i=0;$");
    expect(sanitized).toContain("for (var i=0; i < 3; i++)");
    expect(sanitized).not.toContain("[ ]");
    expect(sanitized).toContain("<your payment link>");

    const html = renderEbookHtml({
      title: "Cash-Flow Sentinel",
      subtitle: "Avoid \\$50 leaks every week",
      niche: "freelance cash flow",
      theme: "bold_playbook",
      archetype: "bold_bestseller",
      chapters: [chapter],
      preview: { badge: "Instant Browser Print" },
    });

    const bodyHtml = html.split("</style>")[1] ?? html;
    expect(bodyHtml).not.toContain("Bold Bestseller");
    expect(bodyHtml.toUpperCase()).not.toContain("BOLD BESTSELLER");
    expect(html).not.toContain("\\$50");
    expect(html).not.toContain("£200");
    expect(html).toContain("$200");
    expect(html).toContain("grid-template-columns: 36px 1fr 64px");
    expect(html).not.toContain('<span class="day-box">☐</span>');
    // Cover masthead should not duplicate the eyebrow when authorName is empty
    const eyebrowMatches = bodyHtml.match(/CAPITAL &amp; CASH SYSTEMS/g) ?? [];
    expect(eyebrowMatches.length).toBeLessThanOrEqual(2); // Cover once + frontmatter kicker once
  });

  it("auto-fetches real public creator writing samples without inventing handles or metrics", async () => {
    const fetchImpl = (async (url: string | URL) => {
      const target = String(url);
      if (target.includes("creatornewsletter.example.com")) {
        return new Response(
          `<html><head><title>Jane Ops</title></head><body><p>I help solo bookkeepers fix cash flow bottlenecks with one weekly 15-minute reconciliation sheet.</p><p>Stop waiting 45 days for retainers. Put net-7 card-on-file terms inside every onboarding packet before kickoff.</p></body></html>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      return new Response("<html><head><title>Log in • Instagram</title></head></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    }) as unknown as typeof fetch;

    const publicResult = await fetchCreatorWritingSamples(
      {
        handle: "janeops",
        name: "Jane Ops",
        platform: "newsletter",
        profileUrl: "https://creatornewsletter.example.com",
        bioSnippet: "Weekly cash flow systems for solo bookkeepers.",
        niche: "freelance cash flow",
      },
      {
        fetchImpl,
        searchWeb: async () => [
          {
            title: "Why Retainers Leak Margin",
            url: "https://creatornewsletter.example.com/retainers",
            snippet: "Most solo consultants lose 18% margin to delayed billing cycles and unclear scope boundaries.",
            domain: "creatornewsletter.example.com",
            provider: "tavily",
          },
        ],
      },
    );

    expect(publicResult.handle).toBe("@janeops");
    expect(publicResult.name).toBe("Jane Ops");
    expect(publicResult.limitedByLoginWall).toBe(false);
    expect(publicResult.samplesCount).toBeGreaterThanOrEqual(2);
    expect(publicResult.samplesText).toContain("net-7 card-on-file terms");
    expect(publicResult.sources.every((s) => s.url.startsWith("https://"))).toBe(true);

    const wallResult = await fetchCreatorWritingSamples(
      {
        handle: "igcreator",
        name: "IG Creator",
        platform: "instagram",
        profileUrl: "https://www.instagram.com/igcreator/",
        bioSnippet: "Helping freelancers collect invoices faster.",
        niche: "freelance cash flow",
      },
      { fetchImpl },
    );

    expect(wallResult.limitedByLoginWall).toBe(true);
    expect(wallResult.note).toContain("paste 2–3 extra captions");
  });
});
