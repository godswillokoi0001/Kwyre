import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  buildDesignSpec,
  EDITORIAL_ARCHETYPES,
  generateTopicEyebrow,
  selectArchetypeForTopic,
  shouldAutoStartDesign,
} from "@/lib/pdf/archetypes";
import { renderEbookHtml, type RenderChapter } from "@/lib/pdf/ebookTemplate";
import { renderCoverMarkup } from "@/lib/cover/layouts";
import { illustrateChapter, illustrateCover } from "@/lib/media/creativeDirector";
import { extractMissingSchemaColumn, SupabaseStore } from "@/lib/store/supabase";
import type { EbookChapter, EbookProject, EditorialArchetypeId } from "@/lib/types";
import { EDITORIAL_ARCHETYPE_IDS } from "@/lib/types";

const SAMPLE_CHAPTERS: RenderChapter[] = [
  {
    chapterIndex: 0,
    title: "Zero-Based Conversion Architecture",
    summary: "Diagnose friction before changing copy.",
    contentMarkdown:
      "Lead paragraph framing the system clearly.\n\n## Friction Audit\n\nMeasure drop-off across every checkout step.",
    keyTakeaways: ["Audit friction before rewriting headlines"],
    actionChecklist: ["Map checkout steps", "Measure drop-off"],
    citations: [],
  },
  {
    chapterIndex: 1,
    title: "High-Leverage Offer Framing",
    summary: "Anchor value around measurable transformation.",
    contentMarkdown:
      "First lead sentence explaining offer clarity.\n\n## Value Anchoring\n\nCompare cost of inaction against measurable gain.",
    keyTakeaways: ["Quantify the cost of staying stuck"],
    actionChecklist: ["Write three anchor points"],
    citations: [],
  },
  {
    chapterIndex: 2,
    title: "Automated Retention Loops",
    summary: "Compound LTV after the initial purchase.",
    contentMarkdown:
      "Opening lead on onboarding momentum.\n\n## Day-One Activation\n\nDeliver one quick win inside 15 minutes.",
    keyTakeaways: ["Activation predicts 90-day retention"],
    actionChecklist: ["Ship a 15-minute quick win"],
    citations: [],
  },
];

function makeProject(overrides: Partial<EbookProject> = {}): EbookProject {
  return {
    id: "proj-test",
    userId: "user-1",
    status: "writing",
    nicheQuery: "creator conversion funnels",
    selectedTopic: "Conversion Architecture for Creators",
    targetBuyer: "Digital creators on Whop",
    corePromise: "Double checkout conversion in 14 days.",
    beforeState: "Low traffic conversion",
    afterState: "Predictable digital sales",
    research: null,
    outline: {
      title: "Conversion Architecture",
      subtitle: "High-trust systems for digital products",
      target_buyer: "Digital creators",
      core_promise: "Double checkout conversion",
      chapters: [],
    },
    designTheme: "editorial_serif",
    designArchetype: null,
    designSpec: null,
    designStatus: "idle",
    authorName: null,
    artDirection: null,
    visualStyle: "editorial_photo",
    coverImageUrl: null,
    coverImageSource: null,
    coverImagePrompt: null,
    pdfStoragePath: null,
    pdfPublicUrl: null,
    wordCount: 2500,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeChapter(overrides: Partial<EbookChapter> = {}): EbookChapter {
  return {
    id: "ch-1",
    projectId: "proj-test",
    chapterIndex: 1,
    title: "Offer Framing",
    summary: "Structure offers for immediate clarity.",
    contentMarkdown: "Opening paragraph.\n\n## Core Mechanism\n\nExplain the mechanism cleanly.",
    keyTakeaways: ["Clarity beats hype"],
    actionChecklist: ["Rewrite offer headline"],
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

describe("5 distinct editorial archetypes & zero generic field-guide labels", () => {
  it("renders genuinely distinct cover and body structures for all 5 archetypes with zero generic labels or SVGs", () => {
    expect(EDITORIAL_ARCHETYPE_IDS).toHaveLength(5);
    expect(EDITORIAL_ARCHETYPES).toHaveLength(5);

    const renderedCovers: string[] = [];
    const renderedDocs: string[] = [];

    for (const archetype of EDITORIAL_ARCHETYPE_IDS) {
      const spec = buildDesignSpec({
        topicText: "Conversion architecture for creators",
        title: "Conversion Architecture",
        subtitle: "High-trust systems for digital products",
        niche: "conversion funnel optimization",
        archetype,
      });

      const cover = renderCoverMarkup({
        title: "Conversion Architecture",
        subtitle: "High-trust systems for digital products",
        theme: "editorial_serif",
        archetype,
        eyebrow: spec.eyebrow,
        niche: "conversion funnel optimization",
        imageUrl: "data:image/jpeg;base64,AAAA",
        chapterCount: 8,
      });

      const html = renderEbookHtml({
        title: "Conversion Architecture",
        subtitle: "High-trust systems for digital products",
        niche: "conversion funnel optimization",
        theme: "editorial_serif",
        archetype,
        designSpec: spec,
        coverImageUrl: "data:image/jpeg;base64,AAAA",
        chapters: SAMPLE_CHAPTERS,
      });

      renderedCovers.push(cover);
      renderedDocs.push(html);

      // Archetype classes present
      expect(cover).toContain(`archetype-${archetype}`);
      expect(html).toContain(`archetype-${archetype}`);

      // Generic hardcoded labels & yellow pills banned forever
      expect(cover.toUpperCase()).not.toContain("INDEPENDENT EDITION");
      expect(cover.toUpperCase()).not.toContain("PRACTICAL FIELD GUIDE");
      expect(html.toUpperCase()).not.toContain("INDEPENDENT EDITION");
      expect(html.toUpperCase()).not.toContain("PRACTICAL FIELD GUIDE");
      expect(html).not.toContain("#E9C46A");
      expect(html).not.toContain("<svg");
      expect(html).not.toContain("data:image/svg+xml");

      // Topic-authentic eyebrow generated
      expect(html).toContain("CONVERSION ARCHITECTURE");
    }

    // Every archetype produces a unique cover markup and full document
    expect(new Set(renderedCovers).size).toBe(5);
    expect(new Set(renderedDocs).size).toBe(5);

    // Distinct structural markers per archetype
    expect(renderedCovers[0]).toContain("cover-scrim-luxe");
    expect(renderedCovers[1]).toContain("cover-playbook-frame");
    expect(renderedCovers[2]).toContain("cover-monograph-plate");
    expect(renderedCovers[3]).toContain("cover-poster-ribbon");
    expect(renderedCovers[4]).toContain("cover-zine-grid");
  });

  it("varies chapter body layouts across chapters 0, 1, and 2 deterministically", () => {
    const html = renderEbookHtml({
      title: "Creator Growth Systems",
      subtitle: "Compounding audience & revenue",
      niche: "youtube creator growth",
      theme: "modern_minimal",
      archetype: "visual_zine",
      chapters: SAMPLE_CHAPTERS,
    });

    // Chapter 0 -> typographic dark/accent opener + 2-column intro lead
    expect(html).toContain("chapter-variant-typographic");
    expect(html).toContain("chapter-opener-typographic");
    expect(html).toContain("chapter-lead-twocol");

    // Chapter 1 -> banner opener
    expect(html).toContain("chapter-variant-banner");
    expect(html).toContain("chapter-opener-banner");

    // Chapter 2 -> split-screen opener + oversized magazine pull-quote
    expect(html).toContain("chapter-variant-split");
    expect(html).toContain("chapter-opener-split");
    expect(html).toContain("chapter-pullquote");
  });

  it("generates sharp niche eyebrows and rotates archetypes cleanly on regenerate", () => {
    expect(generateTopicEyebrow({ niche: "YouTube creator growth" })).toBe(
      "CREATOR GROWTH PLAYBOOK",
    );
    expect(generateTopicEyebrow({ niche: "sourdough baking craft" })).toBe(
      "CULINARY CRAFT EDITION",
    );

    const first: EditorialArchetypeId = selectArchetypeForTopic("saas engineering systems", 0);
    const second: EditorialArchetypeId = selectArchetypeForTopic(
      "saas engineering systems",
      1,
      first,
    );
    expect(first).toBe("modern_playbook");
    expect(second).not.toBe(first);
  });
});

describe("Zero-click auto-design trigger & clean Design tab", () => {
  it("auto-starts when chapters are written and designStatus !== 'ready' or visuals are missing", () => {
    const written = makeChapter({
      chapterVisuals: [
        {
          id: "v1",
          afterHeadingIndex: 0,
          source: "flux",
          kind: "ai_illustration",
          dataUrl: "data:image/jpeg;base64,AAAA",
          caption: "Visual",
        },
      ],
    });

    // Needs design when designStatus is idle
    expect(shouldAutoStartDesign(makeProject({ designStatus: "idle" }), [written])).toBe(true);

    // Needs design when coverImageUrl is missing even if designStatus says ready
    expect(
      shouldAutoStartDesign(makeProject({ designStatus: "ready", coverImageUrl: null }), [written]),
    ).toBe(true);

    // Needs design when a written chapter has no visuals yet
    expect(
      shouldAutoStartDesign(
        makeProject({ designStatus: "ready", coverImageUrl: "data:image/jpeg;base64,AAAA" }),
        [makeChapter({ chapterVisuals: [], featureImageUrl: null })],
      ),
    ).toBe(true);

    // Ready when designStatus === "ready", cover exists, and written chapters have visuals
    expect(
      shouldAutoStartDesign(
        makeProject({ designStatus: "ready", coverImageUrl: "data:image/jpeg;base64,AAAA" }),
        [written],
      ),
    ).toBe(false);

    // Does not start if no chapters are written yet
    expect(
      shouldAutoStartDesign(makeProject({ designStatus: "idle" }), [
        makeChapter({ status: "pending", contentMarkdown: "" }),
      ]),
    ).toBe(false);
  });

  it("exposes zero-click auto-start, Regenerate Design, Regenerate Cover Only, and Export Magazine PDF in DesignPanel", async () => {
    const src = await readFile(
      path.join(process.cwd(), "components", "studio", "DesignPanel.tsx"),
      "utf8",
    );
    expect(src).toContain("shouldAutoStartDesign");
    expect(src).toContain("Regenerate Design");
    expect(src).toContain("Regenerate Cover Only");
    expect(src).toContain("Export Magazine PDF");
    // Ensure manual upload/search/prompt boxes were removed
    expect(src).not.toContain("search_pixabay");
    expect(src).not.toContain("search_unsplash");
    expect(src).not.toContain("customPrompt");
  });
});

describe("Cloudflare FLUX strict payload & Supabase schema sync guard", () => {
  it("sends strictly { prompt, steps: 4 } to Cloudflare FLUX during cover and chapter illustration", async () => {
    const tinyPng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 40, b: 90 } },
    })
      .png()
      .toBuffer();
    const payloads: Record<string, unknown>[] = [];
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ result: { image: tinyPng.toString("base64") }, success: true }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const creds = { cloudflare: { accountId: "acct_1", apiToken: "tok_1" } };
    await illustrateCover({
      project: makeProject(),
      credentials: creds,
      archetype: "glossy_magazine",
      includePollinations: false,
      fetchImpl,
    });
    await illustrateChapter({
      project: makeProject(),
      chapter: makeChapter(),
      credentials: creds,
      density: "balanced",
      includePollinations: false,
      fetchImpl,
    });

    expect(payloads.length).toBeGreaterThanOrEqual(3);
    for (const payload of payloads) {
      expect(Object.keys(payload).sort()).toEqual(["prompt", "steps"]);
      expect(payload.steps).toBe(4);
    }
  });

  it("includes every ebook_projects and ebook_chapters column from SupabaseStore in 20261206000003_complete_visual_schema_sync.sql", async () => {
    const migrationSql = await readFile(
      path.join(
        process.cwd(),
        "supabase",
        "migrations",
        "20261206000003_complete_visual_schema_sync.sql",
      ),
      "utf8",
    );
    const storeSrc = await readFile(
      path.join(process.cwd(), "lib", "store", "supabase.ts"),
      "utf8",
    );

    expect(migrationSql).toContain("NOTIFY pgrst, 'reload schema';");

    const expectedProjectCols = [
      "status",
      "niche_query",
      "selected_topic",
      "target_buyer",
      "core_promise",
      "before_state",
      "after_state",
      "research_json",
      "outline_json",
      "design_theme",
      "design_archetype",
      "design_spec_json",
      "design_status",
      "author_name",
      "art_direction_json",
      "visual_style",
      "cover_image_url",
      "cover_image_source",
      "cover_image_prompt",
      "pdf_storage_path",
      "pdf_public_url",
      "word_count",
    ];
    for (const col of expectedProjectCols) {
      expect(storeSrc).toContain(col);
      expect(migrationSql).toContain(`add column if not exists ${col}`);
    }

    const expectedChapterCols = [
      "summary",
      "content_markdown",
      "key_takeaways",
      "action_checklist",
      "citations",
      "visual_svg",
      "feature_image_url",
      "feature_caption",
      "feature_image_style",
      "feature_image_prompt",
      "feature_image_source",
      "hero_image_url",
      "hero_image_source",
      "chapter_visuals_json",
      "status",
    ];
    for (const col of expectedChapterCols) {
      expect(storeSrc).toContain(col);
      expect(migrationSql).toContain(`add column if not exists ${col}`);
    }
  });

  it("gracefully strips missing optional columns on PGRST204 / 42703 instead of crashing the design flow", async () => {
    expect(
      extractMissingSchemaColumn({
        code: "PGRST204",
        message: "Could not find the 'design_archetype' column of 'ebook_projects' in the schema cache",
      }),
    ).toBe("design_archetype");

    expect(
      extractMissingSchemaColumn({
        code: "42703",
        message: 'column "design_spec_json" of relation "ebook_projects" does not exist',
      }),
    ).toBe("design_spec_json");

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const updatePayloads: Record<string, unknown>[] = [];
    let callCount = 0;

    const fakeClient = {
      from: () => ({
        update: (row: Record<string, unknown>) => {
          updatePayloads.push({ ...row });
          return {
            eq: () => ({
              eq: () => ({
                select: () => ({
                  single: async () => {
                    callCount += 1;
                    if (callCount === 1) {
                      return {
                        data: null,
                        error: {
                          code: "PGRST204",
                          message:
                            "Could not find the 'design_archetype' column of 'ebook_projects' in the schema cache",
                        },
                      };
                    }
                    return {
                      data: {
                        id: "proj-1",
                        user_id: "user-1",
                        status: "designed",
                        design_theme: "editorial_serif",
                        word_count: 100,
                        created_at: "2026-12-01T00:00:00.000Z",
                        updated_at: "2026-12-01T00:00:00.000Z",
                      },
                      error: null,
                    };
                  },
                }),
              }),
            }),
          };
        },
      }),
    };

    const store = new SupabaseStore(fakeClient as never);
    const updated = await store.updateProject("user-1", "proj-1", {
      designArchetype: "glossy_magazine",
      status: "designed",
    });

    expect(updated.status).toBe("designed");
    expect(updatePayloads).toHaveLength(2);
    expect(updatePayloads[0]).toHaveProperty("design_archetype", "glossy_magazine");
    expect(updatePayloads[1]).not.toHaveProperty("design_archetype");
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("design_archetype"));
    warnSpy.mockRestore();
  });
});
