import { describe, expect, it } from "vitest";
import { extractVisualSvg, isSafeSvgPaint, sanitizeSvg } from "@/lib/svg/sanitizeSvg";
import { buildEditorialArtworkSvg } from "@/lib/cover/editorialArtwork";
import {
  generateMagazineVisuals,
  selectFeatureChapters,
} from "@/lib/visuals/generateVisuals";

function decodeSvg(dataUrl: string): string {
  return Buffer.from(dataUrl.split(",")[1] ?? "", "base64").toString("utf8");
}

describe("SVG sanitizer", () => {
  it("removes scripts, handlers, foreign objects, and external paint", () => {
    const clean = sanitizeSvg(
      '<svg viewBox="0 0 680 220" xmlns="http://www.w3.org/2000/svg"><title>Flow</title><script>alert(1)</script><rect x="10" y="10" width="40" height="40" fill="url(http://evil.test/x)" onload="alert(2)" /><foreignObject><div>bad</div></foreignObject><text x="20" y="60" fill="#0F6E4F">Start here</text><a href="javascript:alert(3)">link</a></svg>',
    );

    expect(clean).toContain("<svg");
    expect(clean).toContain("Start here");
    expect(clean).toContain('fill="#0F6E4F"');
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("foreignObject");
    expect(clean).not.toContain("http://evil.test");
    expect(clean).not.toContain("javascript:");
  });

  it("adds a safe viewBox when the model omits one", () => {
    const clean = sanitizeSvg('<svg><rect width="20" height="20" fill="#111214" /></svg>');
    expect(clean).toContain('viewBox="0 0 680 220"');
    expect(clean).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it("validates paints", () => {
    expect(isSafeSvgPaint("#0F6E4F")).toBe(true);
    expect(isSafeSvgPaint("url(#gradient)")).toBe(true);
    expect(isSafeSvgPaint("url(https://evil.test/a.png)")).toBe(false);
    expect(isSafeSvgPaint("expression(alert(1))")).toBe(false);
  });

  it("extracts a fenced diagram and strips it from the prose", () => {
    const raw =
      "Before the framework.\n\n```svg\n<svg viewBox=\"0 0 680 220\"><rect width=\"10\" height=\"10\" fill=\"#8C5A2B\" /></svg>\n```\n\nAfter the framework.";
    const result = extractVisualSvg(raw);

    expect(result.visualSvg).toContain("<svg");
    expect(result.visualSvg).toContain("#8C5A2B");
    expect(result.markdown).toContain("Before the framework.");
    expect(result.markdown).toContain("After the framework.");
    expect(result.markdown).not.toContain("<svg");
    expect(result.markdown).not.toContain("```");
  });

  it("returns null when a chapter has no diagram", () => {
    const result = extractVisualSvg("Plain prose with no visual.");
    expect(result.visualSvg).toBeNull();
    expect(result.markdown).toBe("Plain prose with no visual.");
  });
});

describe("editorial artwork", () => {
  it("is deterministic, theme-matched, and contains no text", () => {
    const first = buildEditorialArtworkSvg({
      seed: "Cash flow",
      theme: "editorial_serif",
      aspect: "cover",
    });
    const second = buildEditorialArtworkSvg({
      seed: "Cash flow",
      theme: "editorial_serif",
      aspect: "cover",
    });

    expect(first).toBe(second);
    expect(first).toContain("#A2612C");
    expect(first).not.toContain("<text");
    expect(first).not.toContain("Cash flow");
  });

  it("uses the playbook dark palette for chapter banners", () => {
    const banner = buildEditorialArtworkSvg({
      seed: "Pricing",
      theme: "bold_playbook",
      aspect: "banner",
    });
    expect(banner).toContain('viewBox="0 0 1600 800"');
    expect(banner).toContain("#0E1B15");
    expect(banner).toContain("#7FD1A8");
  });
});

describe("multi-asset visual pipeline", () => {
  const chapters = Array.from({ length: 8 }, (_, index) => ({
    chapterIndex: index + 1,
    title: `Chapter ${index + 1}`,
    summary: `Summary for chapter ${index + 1}.`,
  }));

  it("selects up to four evenly spread feature chapters", () => {
    expect(selectFeatureChapters(chapters).map((chapter) => chapter.chapterIndex)).toEqual([
      1, 3, 6, 8,
    ]);
    expect(selectFeatureChapters(chapters.slice(0, 3))).toHaveLength(3);
    expect(selectFeatureChapters([])).toHaveLength(0);
  });

  it("falls back to bespoke SVG cover and banners without Cloudflare", async () => {
    const result = await generateMagazineVisuals({
      title: "Cash Flow Field Guide",
      subtitle: "A 14-day system",
      niche: "freelance cash flow",
      theme: "editorial_serif",
      chapters,
      cloudflare: null,
    });

    expect(result.cover.source).toBe("svg");
    expect(decodeSvg(result.cover.imageUrl)).toContain('viewBox="0 0 1200 1600"');
    expect(result.features).toHaveLength(4);
    for (const feature of result.features) {
      expect(feature.source).toBe("svg");
      expect(feature.imageUrl.startsWith("data:image/svg+xml;base64,")).toBe(true);
      expect(decodeSvg(feature.imageUrl)).toContain('viewBox="0 0 1600 800"');
      expect(feature.caption).toContain("Summary for chapter");
    }
  });

  it("uses FLUX for the cover and features when Workers AI responds", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ result: { image: "flux-image" }, success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    const result = await generateMagazineVisuals({
      title: "Cash Flow Field Guide",
      subtitle: "A 14-day system",
      niche: "freelance cash flow",
      theme: "modern_minimal",
      chapters: chapters.slice(0, 3),
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(result.cover.source).toBe("flux");
    expect(result.cover.imageUrl).toBe("data:image/jpeg;base64,flux-image");
    expect(result.features).toHaveLength(3);
    expect(result.features.every((feature) => feature.source === "flux")).toBe(true);
  });
});
