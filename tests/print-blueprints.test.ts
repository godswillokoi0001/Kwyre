import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BLUEPRINT_IDS,
  PUBLICATION_BLUEPRINTS,
  blueprintById,
  blueprintForArchetype,
  buildBookModel,
  renderBlueprintCoverDocument,
  resolveBlueprint,
} from "@/lib/pdf/blueprints";
import { cut, publicCopy } from "@/lib/pdf/blueprints/shared";
import {
  buildVisualStyleBible,
  directBook,
  regenerateBookDirection,
  tunePalette,
} from "@/lib/pdf/bookDirector";
import { contrastReport } from "@/lib/pdf/artDirection";
import {
  buildDesignSpec,
  designSpecToArtDirection,
  readDesignSpec,
} from "@/lib/pdf/archetypes";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { isValidPdfBuffer } from "@/lib/pdf/browserRender";
import { magazineCss } from "@/lib/pdf/magazineCss";
import {
  extractVisualBlocks,
  renderVisualBlocks,
  validateVisualBlock,
  VISUAL_BLOCK_KINDS,
  type VisualBlock,
} from "@/lib/pdf/visualBlocks";
import { sanitizeChapterProse } from "@/lib/ebooks/sanitizeChapter";
import { illustrateChapter, illustrateCover } from "@/lib/media/creativeDirector";
import { markdownToHtml } from "@/lib/pdf/markdown";
import { EDITORIAL_ARCHETYPE_IDS, PUBLICATION_BLUEPRINT_IDS } from "@/lib/types";
import type { BlueprintBook, OpenerArchitecture } from "@/lib/pdf/blueprints/types";

const SAMPLE_CHAPTERS = [
  {
    chapterIndex: 1,
    title: "Zero-Based Conversion Architecture",
    summary: "Diagnose friction before changing a single line of copy.",
    keyTakeaways: ["Audit friction before rewriting headlines", "Measure drop-off at every step"],
    actionChecklist: ["Map checkout steps", "Measure drop-off", "Rewrite one headline"],
  },
  {
    chapterIndex: 2,
    title: "High-Leverage Offer Framing",
    summary: "Anchor value around a measurable transformation.",
    keyTakeaways: ["Quantify the cost of staying stuck"],
    actionChecklist: ["Write three anchor points", "Test the promise on five buyers"],
  },
  {
    chapterIndex: 3,
    title: "Automated Retention Loops",
    summary: "Compound lifetime value after the first purchase.",
    keyTakeaways: ["Activation predicts ninety day retention"],
    actionChecklist: ["Ship a fifteen minute quick win"],
  },
  {
    chapterIndex: 4,
    title: "Pricing Without Discounting",
    summary: "Raise price by raising proof, never by cutting margin.",
    keyTakeaways: ["Proof beats discounting"],
    actionChecklist: ["Publish one case study", "Retire one discount"],
  },
];

function sampleBook(blueprintId: (typeof BLUEPRINT_IDS)[number]): BlueprintBook {
  const blueprint = blueprintById(blueprintId);
  return buildBookModel({
    title: "The Conversion Ledger",
    subtitle: "A measured system for creator revenue",
    authorName: "Sam Rivera",
    eyebrow: "CONVERSION ARCHITECTURE",
    niche: "creator conversion funnels",
    targetBuyer: "Digital creators selling digital products",
    corePromise: "Double checkout conversion in fourteen days.",
    year: 2026,
    totalWords: 12480,
    coverImageUrl: "data:image/jpeg;base64,AAAA",
    palette: blueprint.palette,
    fonts: blueprint.fonts,
    chapters: SAMPLE_CHAPTERS.map((chapter) => ({
      chapterIndex: chapter.chapterIndex,
      title: chapter.title,
      summary: chapter.summary,
      readMinutes: 6,
    })),
  });
}

const ARCHITECTURES: OpenerArchitecture[] = ["panoramic", "split", "ink", "gallery"];

describe("six publication blueprints", () => {
  it("registers six blueprints with six unique covers, front matter, contents and stylesheets", () => {
    expect(PUBLICATION_BLUEPRINTS).toHaveLength(6);
    expect(BLUEPRINT_IDS).toEqual(PUBLICATION_BLUEPRINT_IDS);

    const covers: string[] = [];
    const fronts: string[] = [];
    const contents: string[] = [];
    const styles: string[] = [];
    const fonts: string[] = [];

    for (const blueprint of PUBLICATION_BLUEPRINTS) {
      const book = sampleBook(blueprint.id);
      const cover = blueprint.cover(book);
      const front = blueprint.frontMatter(book);
      const toc = blueprint.contents(book);

      covers.push(cover);
      fronts.push(front);
      contents.push(toc);
      styles.push(blueprint.styles);
      fonts.push(`${blueprint.fonts.displayFont}+${blueprint.fonts.bodyFont}`);

      // Each page carries its own blueprint identity plus the persisted archetype.
      expect(cover).toContain(`blueprint-${blueprint.id}`);
      expect(cover).toContain(`archetype-${blueprint.archetype}`);
      expect(front).toContain("The Conversion Ledger");
      expect(toc).toContain("#chapter-1");

      // Every cover is edge-to-edge art with real typography, never a bare template.
      expect(cover).toContain("data:image/jpeg;base64,AAAA");
      expect(cover).toContain("The Conversion Ledger");
      expect(cover.length).toBeGreaterThan(600);

      // Styles are scoped to this blueprint only.
      expect(blueprint.styles).toContain(`.cover.blueprint-${blueprint.id}`);
      expect(blueprint.styles.length).toBeGreaterThan(1200);

      // Each blueprint pairs its own Google Fonts and passes WCAG AA.
      const contrast = contrastReport(blueprint.palette);
      expect(contrast.inkOnPaper).toBeGreaterThanOrEqual(4.5);
      expect(contrast.mutedOnPaper).toBeGreaterThanOrEqual(4.5);
      expect(contrast.accentOnPaper).toBeGreaterThanOrEqual(4.5);
    }

    expect(new Set(covers).size).toBe(6);
    expect(new Set(fronts).size).toBe(6);
    expect(new Set(contents).size).toBe(6);
    expect(new Set(styles).size).toBe(6);
    expect(new Set(fonts).size).toBe(6);

    // Structural markers prove the six cover compositions are not colour swaps.
    const markers = [
      "bpm-frame",
      "spe-typography",
      "atw-card",
      "bpl-visual",
      "mzn-band",
      "exd-strip",
    ];
    markers.forEach((marker, index) => {
      expect(covers[index]).toContain(marker);
    });
  });

  it("builds four chapter-opener architectures per blueprint with unique markup", () => {
    const rendered = new Set<string>();
    const expectedClass: Record<OpenerArchitecture, string> = {
      panoramic: "chapter-opener-banner",
      split: "chapter-opener-split",
      ink: "chapter-opener-typographic",
      gallery: "chapter-opener-gallery",
    };

    for (const blueprint of PUBLICATION_BLUEPRINTS) {
      for (const architecture of ARCHITECTURES) {
        const html = blueprint.chapterOpener({
          chapterIndex: 3,
          title: "Automated Retention Loops",
          deck: "Compound lifetime value after the first purchase.",
          readMinutes: 7,
          imageUrl: "data:image/jpeg;base64,AAAA",
          imageCaption: "A measured onboarding desk",
          architecture,
          sectionWord: blueprint.sectionWord,
          totalChapters: 9,
          previousTitle: "High-Leverage Offer Framing",
          nextTitle: "Pricing Without Discounting",
        });
        expect(html).toContain(expectedClass[architecture]);
        expect(html).toContain("Automated Retention Loops");
        rendered.add(html);
      }
    }

    expect(rendered.size).toBe(24);
  });

  it("rotates all four opener architectures across consecutive chapters", () => {
    const html = renderEbookHtml({
      title: "The Conversion Ledger",
      subtitle: "A measured system for creator revenue",
      niche: "creator conversion funnels",
      theme: "modern_minimal",
      blueprint: "bold_playbook",
      chapters: SAMPLE_CHAPTERS.map((chapter) => ({
        ...chapter,
        contentMarkdown: `## Step one\n\n${chapter.summary}\n\n- [ ] First action\n- [ ] Second action`,
        citations: [],
      })),
    });

    expect(html).toContain("chapter-variant-banner");
    expect(html).toContain("chapter-opener-banner");
    expect(html).toContain("chapter-opener-split");
    expect(html).toContain("chapter-opener-typographic");
    expect(html).toContain("chapter-variant-gallery");
    expect(html).toContain("chapter-opener-gallery");
  });

  it("selects a blueprint from the topic and never regenerates into the same one", () => {
    const finance = directBook({ topicText: "cash flow pricing and invoicing for freelancers" });
    const food = directBook({ topicText: "sourdough baking recipes for home cooks" });
    const marketing = directBook({ topicText: "creator funnel conversion marketing" });
    const design = directBook({ topicText: "design studio seasonal brand photography" });

    expect(finance.blueprint).toBe("stripe_monograph");
    expect(food.blueprint).toBe("monocle_magazine");
    expect(marketing.blueprint).toBe("bold_playbook");
    expect(design.blueprint).toBe("modern_zine");

    const seen = new Set<string>([finance.blueprint]);
    let current = finance;
    for (let i = 0; i < 5; i += 1) {
      const next = regenerateBookDirection(current, {
        topicText: "cash flow pricing and invoicing for freelancers",
      });
      expect(next.blueprint).not.toBe(current.blueprint);
      seen.add(next.blueprint);
      current = next;
    }
    expect(seen.size).toBe(6);
  });

  it("persists the blueprint inside design_spec_json and restores it", () => {
    const spec = buildDesignSpec({
      topicText: "boutique wellness habits and sleep",
      title: "The Quiet Practice",
      subtitle: "Slow systems for better rest",
      niche: "wellness habits",
      seed: 0,
    });

    expect(spec.blueprint).toBe("atelier_wellness");
    expect(spec.archetype).toBe("editorial_monograph");
    expect(spec.visualStyleBible).toContain("zero text");

    const restored = readDesignSpec(JSON.parse(JSON.stringify(spec)));
    expect(restored?.blueprint).toBe(spec.blueprint);
    expect(restored?.visualStyleBible).toBe(spec.visualStyleBible);
    expect(restored?.archetype).toBe(spec.archetype);

    // Legacy rows without a blueprint fall back to the archetype family.
    const legacy = readDesignSpec({
      archetype: "visual_zine",
      eyebrow: "STUDIO DISPATCH",
      palette: spec.palette,
      displayFont: "Syne",
      bodyFont: "Plus Jakarta Sans",
      seed: 0,
      note: "legacy",
    });
    expect(legacy?.blueprint).toBe("modern_zine");
    expect(legacy?.visualStyleBible).toBeTruthy();

    const art = designSpecToArtDirection(spec, "wellness habits");
    expect(art.blueprint).toBe("atelier_wellness");
    expect(art.visualStyleBible).toBe(spec.visualStyleBible);
  });

  it("rotates a fresh WCAG-checked palette on regeneration", () => {
    const base = blueprintById("stripe_monograph").palette;
    const palette = tunePalette(base, 3);
    expect(palette).not.toEqual(base);
    expect(palette.paper).toBe(base.paper);
    expect(palette.ink).toBe(base.ink);
    const contrast = contrastReport(palette);
    expect(contrast.inkOnPaper).toBeGreaterThanOrEqual(4.5);
    expect(contrast.mutedOnPaper).toBeGreaterThanOrEqual(4.5);
    expect(contrast.accentOnPaper).toBeGreaterThanOrEqual(4.5);
  });
});

describe("unified visual style bible", () => {
  it("writes one book-wide bible and inherits it in every FLUX prompt", async () => {
    const spec = buildDesignSpec({
      topicText: "sourdough baking recipes for home cooks",
      title: "Bread & Butter",
      subtitle: "A practical baking guide",
      niche: "sourdough baking",
      seed: 0,
    });
    expect(spec.visualStyleBible).toBe(
      buildVisualStyleBible({
        blueprint: spec.blueprint,
        palette: spec.palette,
        niche: "sourdough baking",
        seed: spec.seed,
      }),
    );

    const tinyPng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 40, b: 90 } },
    })
      .png()
      .toBuffer();
    const prompts: string[] = [];
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as { prompt?: string };
      if (payload.prompt) prompts.push(payload.prompt);
      return new Response(
        JSON.stringify({ result: { image: tinyPng.toString("base64") }, success: true }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const project = {
      id: "proj-1",
      userId: "user-1",
      status: "writing" as const,
      nicheQuery: "sourdough baking",
      selectedTopic: "Bread & Butter",
      targetBuyer: "Home bakers",
      corePromise: "Bake consistently",
      beforeState: null,
      afterState: null,
      research: null,
      outline: {
        title: "Bread & Butter",
        subtitle: "A practical baking guide",
        target_buyer: "Home bakers",
        core_promise: "Bake consistently",
        chapters: [],
      },
      designTheme: "editorial_serif" as const,
      designArchetype: spec.archetype,
      designSpec: spec,
      designStatus: "ready" as const,
      authorName: "Sam Rivera",
      artDirection: designSpecToArtDirection(spec, "sourdough baking"),
      visualStyle: "editorial_photo" as const,
      coverImageUrl: null,
      coverImageSource: null,
      coverImagePrompt: null,
      pdfStoragePath: null,
      pdfPublicUrl: null,
      wordCount: 2400,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    await illustrateCover({
      project,
      credentials: { cloudflare: { accountId: "acct", apiToken: "token" } },
      includePollinations: false,
      fetchImpl,
    });
    await illustrateChapter({
      project,
      chapter: {
        id: "ch-1",
        projectId: "proj-1",
        chapterIndex: 1,
        title: "The Starter",
        summary: "Keep the starter alive and consistent.",
        contentMarkdown: "A lead paragraph.\n\n## Feeding\n\nFeed twice a day.",
        keyTakeaways: ["Feed twice a day"],
        actionChecklist: ["Weigh flour", "Note the rise"],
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
        status: "done" as const,
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      credentials: { cloudflare: { accountId: "acct", apiToken: "token" } },
      density: "balanced",
      includePollinations: false,
      fetchImpl,
    });

    expect(prompts.length).toBeGreaterThanOrEqual(2);
    for (const prompt of prompts) {
      expect(prompt.toLowerCase()).toContain("book art bible");
      expect(prompt).toContain(spec.palette.paper);
      expect(prompt).toContain(spec.palette.accent);
      expect(prompt.toLowerCase()).toContain("zero text");
    }
  });
});

describe("eight handcrafted print visual modules", () => {
  it("validates and renders all eight kinds without raw JSON", () => {
    const blocks: VisualBlock[] = [];
    const push = (raw: unknown) => {
      const valid = validateVisualBlock(raw);
      expect(valid).not.toBeNull();
      if (valid) blocks.push(valid);
    };

    push({
      kind: "pull_quote",
      title: "The line that matters",
      quote: "Proof compounds faster than any discount ever will.",
      attribution: "Chapter 02",
    });
    push({
      kind: "stat_grid",
      title: "Benchmarks",
      stats: [
        { value: "3.4%", label: "Baseline conversion" },
        { value: "6.8%", label: "After the rebuild" },
      ],
    });
    push({
      kind: "comparison_card",
      title: "Before vs after",
      before: { label: "Before", items: ["Manual follow-up", "No proof"] },
      after: { label: "After", items: ["Automated loop", "Three case studies"] },
    });
    push({
      kind: "step_flow",
      title: "The operating sequence",
      steps: [
        { label: "Map the funnel", detail: "Record every step a buyer takes." },
        { label: "Cut one step", detail: "Remove the slowest manual hand-off." },
      ],
    });
    push({
      kind: "bar_chart",
      title: "Weekly output",
      unit: "%",
      series: [
        { label: "Week 1", value: 20 },
        { label: "Week 2", value: 45 },
      ],
    });
    push({
      kind: "script_template",
      title: "Follow-up email",
      header: "Send within 48 hours",
      lines: ["Subject: Your next step", "Hi {{first_name}}, here is the next step."],
    });
    push({
      kind: "diagnostic_matrix",
      title: "Diagnostic",
      columns: ["Symptom", "Cause", "Fix"],
      rows: [
        ["Low opens", "Weak subject", "Rewrite the promise"],
        ["No replies", "Vague ask", "Name one next step"],
      ],
    });
    push({
      kind: "tactical_callout",
      title: "Common trap",
      label: "Pro rule",
      body: "Never discount before you have proof.",
      points: ["Add proof first", "Then raise price"],
    });

    expect(blocks.map((block) => block.kind).sort()).toEqual(
      [...VISUAL_BLOCK_KINDS].sort(),
    );

    const html = renderVisualBlocks(blocks, VISUAL_BLOCK_KINDS.length);
    for (const kind of VISUAL_BLOCK_KINDS) {
      expect(html).toContain(`class="vb vb-${kind}"`);
    }
    expect(html).not.toContain("<svg");
    expect(html).not.toMatch(/\{[^}]*"kind"\s*:/);
  });
});

describe("print sanitizer edge cases", () => {
  it("unescapes dollars and LaTeX, removes empty citation shells and stray visual JSON", () => {
    const markdown = [
      "Budget \\$250 and price \\$3,200 within $2=$ weeks.",
      "",
      "Use $A/B$ testing and `$i=0;$` counters, with an empty shell ([ ]).",
      "",
      "| Move | Why |",
      "| --- | --- |",
      "| Sweep | Builds the buffer |",
      "",
      "below is a visualization",
      '{"kind":"bar_chart","title":"Raw block","series":[{"label":"A","value":1}]}',
      "",
      "visual",
      '{"kind":"broken"',
    ].join("\n");

    const sanitized = sanitizeChapterProse(markdown);
    expect(sanitized).not.toContain("\\$");
    expect(sanitized).not.toContain("$2=$");
    expect(sanitized).not.toContain("([ ])");
    expect(sanitized).not.toContain('"kind":');
    expect(sanitized).not.toContain("below is a visualization");
    expect(sanitized).not.toMatch(/^\s*visual\s*$/m);
    expect(sanitized).not.toContain("$i=0;");

    const extracted = extractVisualBlocks(markdown);
    expect(extracted.markdown).not.toContain('"kind"');
    expect(extracted.markdown).not.toMatch(/^\s*visual\s*$/m);

    const html = markdownToHtml(`${extracted.markdown}\n\n| A | B |\n| --- | --- |\n| 1 | 2 |`);
    expect(html).toContain("<table>");
    expect(html).not.toContain("|---|");
    expect(html).not.toContain("\\$");
  });

  it("never prints internal labels or stock vector credits", () => {
    const html = renderEbookHtml({
      title: "The Conversion Ledger",
      subtitle: "A measured system",
      niche: "creator conversion",
      theme: "editorial_serif",
      blueprint: "monocle_magazine",
      chapters: [
        {
          chapterIndex: 1,
          title: "Zero-Based Conversion Architecture",
          summary: "Diagnose friction before changing copy. Digital Product Suite is not a label.",
          contentMarkdown: "## Friction\n\nAudit every step.",
          keyTakeaways: ["Audit friction first"],
          actionChecklist: ["Map steps"],
          citations: [],
          featureCaption: "Pixabay vector by a stock photographer",
          featureImageUrl: "data:image/jpeg;base64,AAAA",
        },
      ],
    });

    expect(html.toUpperCase()).not.toContain("DIGITAL PRODUCT SUITE");
    expect(html.toUpperCase()).not.toContain("BOLD BESTSELLER");
    expect(html.toUpperCase()).not.toContain("GLOSSY MAGAZINE");
    expect(html.toUpperCase()).not.toContain("VERIFIED RESEARCH EDITION");
    expect(html).not.toContain("No URL was invented by a model");
    expect(html.toLowerCase()).not.toContain("pixabay vector");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("data:image/svg+xml");
  });

  it("clips only on word boundaries", () => {
    const clipped = cut("Conversion architecture for creators", 22);
    expect(clipped.endsWith("…")).toBe(true);
    expect(clipped).toBe("Conversion architecture…");
    expect(cut("Short text", 40)).toBe("Short text");
    expect(publicCopy("BOLD BESTSELLER")).toBe("");
  });
});

describe("blueprint registry helpers", () => {
  it("maps persisted archetypes to a blueprint and ignores unknown values", () => {
    for (const archetype of EDITORIAL_ARCHETYPE_IDS) {
      const blueprint = blueprintForArchetype(archetype);
      expect(blueprint.archetype).toBe(archetype);
    }
    expect(blueprintForArchetype(null).id).toBe("monocle_magazine");
    expect(resolveBlueprint("modern_zine")?.id).toBe("modern_zine");
    expect(resolveBlueprint("not-a-blueprint")).toBeNull();
  });

  it("renders a standalone cover page from the same blueprint as the PDF", () => {
    const blueprint = blueprintById("executive_dossier");
    const doc = renderBlueprintCoverDocument({
      blueprint,
      book: sampleBook("executive_dossier"),
      css: magazineCss("modern_minimal", null, blueprint.archetype, null, blueprint),
    });
    expect(doc).toContain("<!doctype html>");
    expect(doc).toContain("blueprint-executive_dossier");
    expect(doc).toContain(".cover.blueprint-executive_dossier");
    expect(doc).not.toContain("<svg");
  });
});

describe("PDF integrity validation", () => {
  const makePdf = (padding: number) =>
    Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n"),
      Buffer.alloc(padding, 0x20),
      Buffer.from("\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"),
    ]);

  it("accepts a complete PDF and rejects HTML, truncated or tiny buffers", () => {
    expect(isValidPdfBuffer(makePdf(4096), 2048)).toBe(true);
    expect(isValidPdfBuffer(Buffer.from("<html><body>oops</body></html>"), 2048)).toBe(false);
    expect(isValidPdfBuffer(makePdf(64), 2048)).toBe(false);

    const complete = makePdf(4096);
    const truncated = complete.subarray(0, complete.byteLength - 12);
    expect(isValidPdfBuffer(truncated, 2048)).toBe(false);
    expect(isValidPdfBuffer(null, 2048)).toBe(false);
  });
});
