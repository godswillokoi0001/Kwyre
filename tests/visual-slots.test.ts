import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { FLUX_MODEL, requestFluxImage } from "@/lib/cover/cover";
import {
  extractVisualBlocks,
  removeVisualBlocks,
  renderVisualBlocks,
  upsertVisualBlock,
  validateVisualBlock,
  type VisualBlock,
} from "@/lib/pdf/visualBlocks";
import { LocalStore } from "@/lib/store/local";
import {
  buildVisualPrompt,
  normalizeUploadedImage,
  persistSlotArtwork,
  sanitizeSlotImageValue,
  searchUnsplashChoices,
  slotSourceBadge,
} from "@/lib/visuals/slots";
import { VISUAL_STYLES } from "@/lib/visuals/styles";
import { buildChapterVisualBlock } from "@/lib/visuals/chartBuilder";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("Cloudflare FLUX image call", () => {
  it("posts only { prompt, steps } and parses the base64 result", async () => {
    let endpoint = "";
    let body: Record<string, unknown> = {};
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      endpoint = String(input);
      body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ result: { image: "flux-base64" }, success: true }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const result = await requestFluxImage({
      prompt: "A quiet pottery studio in soft window light.",
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    // No seed, width, height, or other generation params: flux-1-schnell
    // rejects anything beyond prompt + steps over the Workers AI REST API.
    expect(Object.keys(body).sort()).toEqual(["prompt", "steps"]);
    expect(body.steps).toBe(4);
    expect(endpoint).toContain(FLUX_MODEL);
    expect(result.imageUrl).toBe("data:image/jpeg;base64,flux-base64");
  });

  it("clamps oversized prompts so the no-text guard survives", async () => {
    let body: Record<string, unknown> = {};
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(JSON.stringify({ result: { image: "abc" }, success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    await requestFluxImage({
      prompt: "x".repeat(5_000),
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(String(body.prompt)).toHaveLength(2_000);
  });

  it("surfaces a Workers AI success:false envelope instead of hiding it", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          result: null,
          success: false,
          errors: [{ message: "Neuron quota exceeded for this account." }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const result = await requestFluxImage({
      prompt: "A quiet desk.",
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(result.imageUrl).toBeNull();
    expect(result.error).toContain("Neuron quota exceeded");
  });
});

describe("slot prompts and badges", () => {
  it("builds a style- and palette-aware prompt that keeps the no-text guard", () => {
    const prompt = buildVisualPrompt({
      target: "chapter",
      bookTitle: "The Kiln Handbook",
      niche: "small-batch pottery",
      theme: "editorial_serif",
      chapter: { chapterIndex: 2, title: "Glaze", summary: "Mix a liner glaze." },
      style: "editorial_illustration",
      customPrompt: "Hands brushing glaze onto a bowl.",
    });

    expect(prompt).toContain("gouache");
    expect(prompt).toContain("Hands brushing glaze onto a bowl.");
    expect(prompt).toContain("small-batch pottery");
    expect(prompt).toContain("Absolutely no text");
    expect(prompt.length).toBeLessThanOrEqual(2_000);
  });

  it("labels each source with the chosen style badge", () => {
    for (const style of VISUAL_STYLES) {
      expect(slotSourceBadge("flux", style.id)).toBe(style.badge);
    }
    expect(slotSourceBadge("nvidia", "editorial_photo")).toBe("NVIDIA NIM");
    expect(slotSourceBadge("huggingface", "editorial_photo")).toBe("Hugging Face");
    expect(slotSourceBadge("pollinations", "editorial_photo")).toBe("Pollinations");
    expect(slotSourceBadge("unsplash", "editorial_photo")).toBe("Unsplash");
    expect(slotSourceBadge("upload", "minimal_object")).toBe("Uploaded");
    expect(slotSourceBadge("typographic", "minimal_object")).toBe("Typographic Only");
  });

  it("rejects raw markup in stored image values", () => {
    expect(
      sanitizeSlotImageValue('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'),
    ).toBeNull();
    expect(sanitizeSlotImageValue("javascript:alert(1)")).toBeNull();
    expect(sanitizeSlotImageValue("data:image/jpeg;base64,abc123")).toBe(
      "data:image/jpeg;base64,abc123",
    );
  });
});

describe("Unsplash photo picking", () => {
  it("returns six clickable choices and drops non-Unsplash URLs", async () => {
    const fetchImpl = (async () => {
      const results = Array.from({ length: 8 }, (_, index) => ({
        id: String(index + 1),
        user: { name: `Photographer ${index + 1}` },
        alt_description: `Alt ${index + 1}`,
        urls: {
          small: `https://images.unsplash.com/photo-${index + 1}?w=400`,
          regular: `https://images.unsplash.com/photo-${index + 1}?w=1080`,
        },
      }));
      results.push({
        id: "99",
        user: { name: "Evil" },
        alt_description: "Not Unsplash",
        urls: { small: "https://evil.test/a.jpg", regular: "https://evil.test/a.jpg" },
      });
      return new Response(JSON.stringify({ results }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const result = await searchUnsplashChoices({
      apiKey: "unsplash-key",
      query: "pottery studio",
      fetchImpl,
    });

    expect(result.configured).toBe(true);
    expect(result.photos).toHaveLength(6);
    expect(result.photos.every((photo) => photo.imageUrl.startsWith("https://images.unsplash.com"))).toBe(
      true,
    );
    expect(result.photos[0]).toMatchObject({
      id: "1",
      photographer: "Photographer 1",
      alt: "Alt 1",
    });
  });

  it("explains the missing key instead of pretending the search ran", async () => {
    const result = await searchUnsplashChoices({ apiKey: null, query: "pottery" });
    expect(result.configured).toBe(false);
    expect(result.photos).toHaveLength(0);
    expect(result.error).toContain("Unsplash Access Key");
  });
});

async function makeProject() {
  const dir = await mkdtemp(path.join(tmpdir(), "visual-slots-"));
  tempDirs.push(dir);
  const store = new LocalStore(path.join(dir, "store.json"));
  const project = await store.createProject("user-1", { nicheQuery: "small-batch pottery" });
  await store.updateProject("user-1", project.id, {
    outline: {
      title: "The Kiln Handbook",
      subtitle: "A maker's field guide",
      target_buyer: "independent ceramic artists",
      core_promise: "Sell your first collection",
      chapters: [1, 2, 3].map((index) => ({
        index,
        title: `Chapter ${index}`,
        summary: `Summary ${index}`,
        key_takeaways: ["a", "b"],
        action_checklist: ["c", "d"],
      })),
    },
  });
  await store.replaceChapters(
    "user-1",
    project.id,
    [1, 2, 3].map((index) => ({
      chapterIndex: index,
      title: `Chapter ${index}`,
      summary: `Summary ${index}`,
      keyTakeaways: ["a", "b"],
      actionChecklist: ["c", "d"],
    })),
  );
  for (const index of [1, 2, 3]) {
    await store.updateChapter("user-1", project.id, index, {
      featureImageUrl: `data:image/jpeg;base64,chapter${index}`,
      featureCaption: `Caption ${index}`,
      featureImageSource: "flux",
      featureImageStyle: "editorial_photo",
    });
  }
  return { store, project, chapters: await store.listChapters("user-1", project.id) };
}

describe("single-slot persistence", () => {
  it("regenerates one chapter without touching its neighbours", async () => {
    const { store, project } = await makeProject();

    const saved = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "chapter", chapterIndex: 2 },
      artwork: {
        imageUrl: "data:image/jpeg;base64,cmVnZW5lcmF0ZWQy",
        source: "flux",
        model: "flux-1-schnell",
        caption: "A fresh glaze scene.",
        errors: [],
      },
      style: "editorial_illustration",
      prompt: "Hands brushing glaze onto a bowl.",
    });

    const second = saved.chapters.find((chapter) => chapter.chapterIndex === 2);
    expect(second?.featureImageUrl).toBe("data:image/jpeg;base64,cmVnZW5lcmF0ZWQy");
    expect(second?.featureCaption).toBe("A fresh glaze scene.");
    expect(second?.featureImageStyle).toBe("editorial_illustration");
    expect(second?.featureImagePrompt).toBe("Hands brushing glaze onto a bowl.");

    for (const index of [1, 3]) {
      const chapter = saved.chapters.find((item) => item.chapterIndex === index);
      expect(chapter?.featureImageUrl).toBe(`data:image/jpeg;base64,chapter${index}`);
      expect(chapter?.featureCaption).toBe(`Caption ${index}`);
      expect(chapter?.featureImageStyle).toBe("editorial_photo");
      expect(chapter?.featureImagePrompt).toBeNull();
    }
  });

  it("regenerates the cover without rewriting any chapter", async () => {
    const { store, project, chapters } = await makeProject();

    const saved = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "cover" },
      artwork: {
        imageUrl: "data:image/jpeg;base64,bmV3Y292ZXI",
        source: "unsplash",
        model: "unsplash-editorial-photo",
        caption: "New cover",
        errors: [],
      },
      style: "editorial_photo",
    });

    expect(saved.project.coverImageUrl).toBe("data:image/jpeg;base64,bmV3Y292ZXI");
    expect(saved.project.coverImageSource).toBe("unsplash");
    expect(saved.chapters.map((chapter) => chapter.featureImageUrl)).toEqual(
      chapters.map((chapter) => chapter.featureImageUrl),
    );
  });

  it("persists uploads, strips raw SVG, and removes cleanly", async () => {
    const { store, project } = await makeProject();

    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#FAF9F7" },
    })
      .png()
      .toBuffer();
    const uploaded = await normalizeUploadedImage(
      `data:image/png;base64,${png.toString("base64")}`,
    );
    expect(uploaded.startsWith("data:image/jpeg;base64,")).toBe(true);
    const decoded = Buffer.from(uploaded.split(",")[1], "base64");
    expect((await sharp(decoded).metadata()).format).toBe("jpeg");

    const withUpload = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "chapter", chapterIndex: 1 },
      artwork: {
        imageUrl: uploaded,
        source: "upload",
        model: "sharp-upload",
        caption: "Uploaded artwork",
        errors: [],
      },
      style: "minimal_object",
    });
    const uploadedChapter = withUpload.chapters.find((item) => item.chapterIndex === 1);
    expect(uploadedChapter?.featureImageSource).toBe("upload");
    expect(uploadedChapter?.featureImageUrl).toBe(uploaded);

    // A slot that somehow receives markup is stored as the typographic divider.
    const withMarkup = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "chapter", chapterIndex: 1 },
      artwork: {
        imageUrl: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
        source: "flux",
        model: "flux-1-schnell",
        caption: "Markup",
        errors: [],
      },
      style: "minimal_object",
    });
    const markupChapter = withMarkup.chapters.find((item) => item.chapterIndex === 1);
    expect(markupChapter?.featureImageUrl).toBeNull();
    expect(JSON.stringify(markupChapter)).not.toContain("<svg");

    const removed = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "chapter", chapterIndex: 1 },
      artwork: {
        imageUrl: "",
        source: "typographic",
        model: "typographic-divider",
        caption: "",
        errors: [],
      },
      style: "minimal_object",
    });
    const removedChapter = removed.chapters.find((item) => item.chapterIndex === 1);
    expect(removedChapter?.featureImageUrl).toBeNull();
    expect(removedChapter?.featureCaption).toBeNull();
    expect(removedChapter?.featureImageSource).toBeNull();
  });

  it("strips raw SVG from chapter prose when a chart is hidden", () => {
    const markdown =
      'Intro paragraph.\n\n```svg\n<svg viewBox="0 0 10 10"><rect width="10" height="10" /></svg>\n```\n\nClosing thought.';
    const cleaned = removeVisualBlocks(markdown);
    expect(cleaned).toContain("Intro paragraph.");
    expect(cleaned).toContain("Closing thought.");
    expect(cleaned).not.toContain("<svg");
    expect(cleaned).not.toContain("```");
  });
});

describe("per-chapter chart blocks", () => {
  const chapter = {
    title: "Pricing the first offer",
    summary: "Three test plans priced from $49 to $299 per month.",
    contentMarkdown:
      "- Starter plan: 49 dollars each month\n- Studio plan: 129 dollars each month\n- Agency plan: 299 dollars each month",
    keyTakeaways: ["Start with one small offer", "Raise the price after ten sales"],
    actionChecklist: ["Write the offer page", "Email five past clients"],
  };

  it("builds a validated bar chart and renders it as HTML/CSS", () => {
    const built = buildChapterVisualBlock(chapter, "bar_chart");
    expect(built).not.toBeNull();
    expect(built?.block.kind).toBe("bar_chart");
    expect(built?.block).toEqual(validateVisualBlock(built?.block));

    const markdown = upsertVisualBlock(chapter.contentMarkdown, built!.block);
    const extracted = extractVisualBlocks(markdown);
    expect(extracted.blocks).toHaveLength(1);
    expect(extracted.markdown).not.toContain("```");

    const html = renderVisualBlocks(extracted.blocks);
    expect(html).toContain("vb-bar_chart");
    expect(html).toContain("Starter plan");
  });

  it("switches types by replacing the single existing block", () => {
    const bar = buildChapterVisualBlock(chapter, "bar_chart")!.block;
    const withBar = upsertVisualBlock(chapter.contentMarkdown, bar);

    for (const type of ["stat_grid", "comparison_card", "step_flow"] as const) {
      const next = buildChapterVisualBlock(chapter, type);
      expect(next).not.toBeNull();
      expect(validateVisualBlock(next!.block)).toEqual(next!.block);

      const switched = upsertVisualBlock(withBar, next!.block);
      const extracted = extractVisualBlocks(switched);
      expect(extracted.blocks).toHaveLength(1);
      expect(extracted.blocks[0].kind).toBe(type);
      expect(renderVisualBlocks(extracted.blocks)).toContain(`vb-${type}`);
    }
  });

  it("falls back to a step flow instead of inventing numbers", () => {
    const noNumbers = {
      title: "A chapter without figures",
      summary: "A short summary with no digits at all.",
      contentMarkdown: "Plain prose. No numbers here.",
      keyTakeaways: ["Do the first thing", "Do the second thing"],
      actionChecklist: ["Then check the result"],
    };
    const built = buildChapterVisualBlock(noNumbers, "bar_chart");
    expect(built?.block.kind).toBe("step_flow");
    expect(built?.note).toContain("step flow");
    expect(validateVisualBlock(built?.block)).toEqual(built?.block);
  });

  it("refuses a chapter with nothing to chart", () => {
    expect(
      buildChapterVisualBlock(
        {
          title: "Empty",
          summary: "",
          contentMarkdown: "",
          keyTakeaways: [],
          actionChecklist: [],
        },
        "bar_chart",
      ),
    ).toBeNull();
  });

  it("removes a block without leaving a broken fence", () => {
    const block: VisualBlock = {
      kind: "stat_grid",
      title: "Numbers that matter",
      stats: [
        { value: "49", label: "Starter price" },
        { value: "299", label: "Agency price" },
      ],
    };
    const withBlock = upsertVisualBlock("The chapter body.", block);
    expect(extractVisualBlocks(withBlock).blocks).toHaveLength(1);
    const removed = removeVisualBlocks(withBlock);
    expect(removed).toBe("The chapter body.");
    expect(extractVisualBlocks(removed).blocks).toHaveLength(0);
  });
});
