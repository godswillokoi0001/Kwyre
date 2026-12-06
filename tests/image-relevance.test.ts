import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  acceptImage,
  assessImageMetadata,
  buildImageContext,
  evaluateStockQuery,
  refineStockQuery,
  subjectKeywords,
  typographicFallbackReason,
} from "@/lib/media/relevance";
import {
  compressImageDataUri,
  compressImageToPreset,
  IMAGE_COMPRESSION_PRESETS,
  MIN_SOURCE_LONG_EDGE,
} from "@/lib/media/imagePool";
import { buildCleanStockPhotoQuery } from "@/lib/media/creativeDirector";

const ACCESSIBILITY = buildImageContext({
  subject: "digital accessibility for publishers",
  niche: "web accessibility",
  audience: "Editors new to accessibility",
  chapterTitle: "Screen reader announcements that actually work",
  heading: "Announcing dynamic content",
  excerpt: "How live regions tell a screen reader that a basket changed.",
  purpose: "chapter_wide",
});

const SLEEP = buildImageContext({
  subject: "rebuilding a sleep routine",
  niche: "wellness habits",
  chapterTitle: "The evening wind-down",
  heading: "Dim light before bed",
  excerpt: "Lowering light tells the circadian system the day is over.",
  purpose: "chapter_split",
});

describe("stock query relevance", () => {
  it("accepts a query that names the section's concrete subject", () => {
    const verdict = evaluateStockQuery("screen reader live region", ACCESSIBILITY);
    expect(verdict.accepted).toBe(true);
    expect(verdict.matchedContext.length).toBeGreaterThan(0);
    expect(verdict.score).toBeGreaterThan(0.5);
  });

  it("rejects generic desk and coffee photography for an accessibility chapter", () => {
    const verdict = evaluateStockQuery("minimalist desk laptop coffee", ACCESSIBILITY);
    expect(verdict.accepted).toBe(false);
    expect(verdict.problems.join(" ")).toMatch(/generic|no subject term|structural/i);
  });

  it("rejects office photography for a sleep chapter", () => {
    const verdict = evaluateStockQuery("modern office meeting", SLEEP);
    expect(verdict.accepted).toBe(false);
  });

  it("rejects empty, single-word, over-broad and duplicate queries", () => {
    expect(evaluateStockQuery("", SLEEP).accepted).toBe(false);
    expect(evaluateStockQuery("sleep", SLEEP).accepted).toBe(false);
    expect(
      evaluateStockQuery(
        "sleep wellness bedroom night light routine habit rest recovery mattress pillow",
        SLEEP,
      ).accepted,
    ).toBe(false);
    expect(
      evaluateStockQuery("circadian light", SLEEP, { usedQueries: ["circadian light"] }).accepted,
    ).toBe(false);
  });

  it("rebuilds a rejected query from the section subject, or refuses", () => {
    const refined = refineStockQuery("minimalist desk coffee", SLEEP, 0);
    expect(refined.query).toBeTruthy();
    expect(evaluateStockQuery(refined.query ?? "", SLEEP).accepted).toBe(true);
    expect(refined.query).toContain("circadian");

    const subjectless = buildImageContext({
      subject: "a general guide",
      chapterTitle: "Introduction",
      heading: "Introduction",
      excerpt: "An overview of the ideas in this book.",
      purpose: "chapter_wide",
    });
    const refused = refineStockQuery("minimalist desk coffee", subjectless, 0);
    expect(refused.query).toBeNull();
    expect(refused.reason).toMatch(/No concrete subject/i);
    expect(typographicFallbackReason(subjectless, refused.reason)).toMatch(/Typographic layout/);
  });

  it("checks provider metadata and refuses generic descriptions", () => {
    const good = assessImageMetadata(
      { tags: "live region screen reader announcement" },
      ACCESSIBILITY,
    );
    expect(good.relevant).toBe(true);

    const generic = assessImageMetadata({ tags: "desk laptop coffee" }, ACCESSIBILITY);
    expect(generic.relevant).toBe(false);
    expect(generic.genericOnly).toBe(true);

    const unrelated = assessImageMetadata({ alt: "a mountain trail at sunrise" }, SLEEP);
    expect(unrelated.relevant).toBe(false);
  });

  it("uses a vision verifier when available and labels metadata checks honestly", async () => {
    const metadata = { tags: "desk laptop coffee" };

    const withoutVision = await acceptImage({
      dataUrl: "data:image/jpeg;base64,AAAA",
      query: "screen reader live region",
      context: ACCESSIBILITY,
      metadata,
    });
    expect(withoutVision.check).toBe("metadata");
    expect(withoutVision.visuallyVerified).toBe(false);
    expect(withoutVision.accepted).toBe(false);

    const withVision = await acceptImage({
      dataUrl: "data:image/jpeg;base64,AAAA",
      query: "screen reader live region",
      context: ACCESSIBILITY,
      metadata,
      verifier: async () => ({ relevant: true, confidence: 0.7, reason: "Shows a live region." }),
    });
    expect(withVision.check).toBe("vision");
    expect(withVision.visuallyVerified).toBe(true);
    expect(withVision.accepted).toBe(true);

    const visionRejects = await acceptImage({
      dataUrl: "data:image/jpeg;base64,AAAA",
      query: "screen reader live region",
      context: ACCESSIBILITY,
      metadata: { tags: "screen reader live region" },
      verifier: async () => ({ relevant: false, confidence: 0.8, reason: "It is a coffee cup." }),
    });
    expect(visionRejects.accepted).toBe(false);
  });

  it("derives subject keywords without generic objects", () => {
    const words = subjectKeywords(ACCESSIBILITY);
    expect(words).toContain("accessibility");
    expect(words).not.toContain("desk");
    expect(words).not.toContain("coffee");
  });

  it("never falls back to a generic desk query when the section has no subject", () => {
    expect(buildCleanStockPhotoQuery("general business", 0, 0, "Introduction")).toBe("");
    const query = buildCleanStockPhotoQuery(
      "digital accessibility",
      1,
      0,
      "Announcing dynamic content with live regions",
    );
    expect(query).toContain("announcing");
    expect(query).not.toMatch(/desk|laptop|coffee/);
  });
});

describe("print image quality", () => {
  it("raises the professional print dimensions", () => {
    expect(IMAGE_COMPRESSION_PRESETS.cover.width).toBeGreaterThanOrEqual(1200);
    expect(IMAGE_COMPRESSION_PRESETS.cover.height).toBeGreaterThanOrEqual(1600);
    expect(IMAGE_COMPRESSION_PRESETS.chapter_wide.width).toBeGreaterThanOrEqual(1600);
    expect(IMAGE_COMPRESSION_PRESETS.chapter_split.width).toBeGreaterThanOrEqual(1200);
  });

  it("rejects a source too small to print instead of enlarging it", async () => {
    const tiny = await sharp({
      create: { width: 200, height: 200, channels: 3, background: { r: 20, g: 40, b: 60 } },
    })
      .jpeg()
      .toBuffer();
    const result = await compressImageToPreset(
      `data:image/jpeg;base64,${tiny.toString("base64")}`,
      "chapter_wide",
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(new RegExp(`${MIN_SOURCE_LONG_EDGE}px print floor`));
    // The old behaviour returned the original; it must not.
    expect(result.dataUrl).toBe("");
    expect(await compressImageDataUri(`data:image/jpeg;base64,${tiny.toString("base64")}`)).toBe("");
  });

  it("returns a verified JPEG at the preset dimensions", async () => {
    const source = await sharp({
      create: { width: 1600, height: 1600, channels: 3, background: { r: 200, g: 90, b: 70 } },
    })
      .jpeg()
      .toBuffer();
    const result = await compressImageToPreset(
      `data:image/jpeg;base64,${source.toString("base64")}`,
      "chapter_wide",
    );
    expect(result.ok).toBe(true);
    expect(result.width).toBe(IMAGE_COMPRESSION_PRESETS.chapter_wide.width);
    expect(result.height).toBe(IMAGE_COMPRESSION_PRESETS.chapter_wide.height);
    expect(result.bytes).toBeLessThan(1_500 * 1024);
    expect(result.upscaled).toBe(false);

    const meta = await sharp(Buffer.from(result.dataUrl.split(",")[1] ?? "", "base64")).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(result.width);
    expect(meta.height).toBe(result.height);
  });

  it("refuses an absurd enlargement of an undersized crop", async () => {
    const source = await sharp({
      create: { width: 800, height: 800, channels: 3, background: { r: 10, g: 30, b: 50 } },
    })
      .jpeg()
      .toBuffer();
    // 800 → 1600 wide is 2× which exceeds the 1.75× ceiling at this aspect.
    const result = await compressImageToPreset(
      `data:image/jpeg;base64,${source.toString("base64")}`,
      "chapter_wide",
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/enlarge/);
  });
});
