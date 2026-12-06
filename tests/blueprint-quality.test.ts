import { describe, expect, it } from "vitest";
import { buildDesignSpec } from "@/lib/pdf/archetypes";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { magazineCss } from "@/lib/pdf/magazineCss";
import type { ArtPalette } from "@/lib/types";

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

const CHAPTERS = [
  {
    chapterIndex: 1,
    title: "Set the thirty-day buffer",
    summary: "Separate buffer cash from operating cash.",
    contentMarkdown: [
      "## The first move",
      "",
      "Open a second account and sweep ten percent of every invoice into it. The balance becomes runway, not profit, and it is checked on the first of the month.",
      "",
      "## The routine",
      "",
      "- Sweep on payment\n- Review on the first\n- Re-price quarterly",
    ].join("\n"),
    keyTakeaways: ["Separate the buffer"],
    actionChecklist: ["Open the account", "Set the sweep"],
    citations: [],
  },
  {
    chapterIndex: 2,
    title: "Price for the gap",
    summary: "Turn the buffer into a pricing decision.",
    contentMarkdown: [
      "## The number",
      "",
      "Price the gap, not the hour. A retainer that lands on the first of the month is worth more than a larger invoice that arrives ninety days later.",
    ].join("\n"),
    keyTakeaways: ["Price the outcome"],
    actionChecklist: ["Draft the new price"],
    citations: [],
  },
];

function paletteOf(spec: ReturnType<typeof buildDesignSpec>): ArtPalette {
  return spec.palette;
}

describe("six editorial blueprints", () => {
  // The director owns blueprint selection, so collect all six by walking seeds
  // instead of assuming a one-to-one archetype mapping.
  const byBlueprint = new Map<string, ReturnType<typeof buildDesignSpec>>();
  for (let seed = 0; seed < 400 && byBlueprint.size < 6; seed += 1) {
    const spec = buildDesignSpec({
      topicText: "cash flow pricing and invoicing for freelancers",
      title: "The Cash Flow Ledger",
      subtitle: "A measured system for independent operators",
      niche: "freelance cash flow",
      seed,
    });
    if (!byBlueprint.has(spec.blueprint)) byBlueprint.set(spec.blueprint, spec);
  }
  const specs = [...byBlueprint.values()];

  it("locks six genuinely different publications, not class-name variants", () => {
    expect(specs).toHaveLength(6);
    expect(new Set(specs.map((spec) => spec.blueprint)).size).toBe(6);

    const fontPairs = new Set(specs.map((spec) => `${spec.displayFont}|${spec.bodyFont}`));
    expect(fontPairs.size).toBeGreaterThanOrEqual(5);

    const palettes = new Set(
      specs.map((spec) => `${paletteOf(spec).paper}|${paletteOf(spec).ink}|${paletteOf(spec).accent}`),
    );
    expect(palettes.size).toBeGreaterThanOrEqual(5);
  });

  it("keeps every palette readable (WCAG contrast, computed not asserted by eye)", () => {
    for (const spec of specs) {
      const palette = paletteOf(spec);
      expect(contrast(palette.ink, palette.paper)).toBeGreaterThanOrEqual(7);
      expect(contrast(palette.muted, palette.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.accent, palette.paper)).toBeGreaterThanOrEqual(3);
    }
  });

  it("emits blueprint-specific CSS with its own fonts and A4 contract", () => {
    const cssBlocks = specs.map((spec) => {
      const css = magazineCss("editorial_serif", null, spec.archetype, spec);
      expect(css).toContain(`.cover.blueprint-${spec.blueprint}`);
      expect(css).toContain("size: A4");
      expect(css).toContain("break-inside: avoid");
      expect(css).toContain(spec.displayFont);
      expect(css).toContain(spec.bodyFont);
      return css;
    });
    // No two blueprints emit the same stylesheet.
    expect(new Set(cssBlocks).size).toBe(6);
  });

  it("gives every blueprint a distinct cover and chapter opener, with no orphaned figure", () => {
    const openers = new Set<string>();
    for (const spec of specs) {
      const html = renderEbookHtml({
        title: "The Cash Flow Ledger",
        subtitle: "A measured system for independent operators",
        theme: "editorial_serif",
        designSpec: spec,
        niche: "freelance cash flow",
        chapters: CHAPTERS,
      });

      expect(html).toContain(`blueprint-${spec.blueprint}`);
      expect(html).toContain("chapter-opener");
      // Both chapter titles appear (contents + body).
      for (const chapter of CHAPTERS) expect(html).toContain(chapter.title);

      const opener = html.match(/<header class="chapter-opener ([^"]+)"/)?.[1] ?? "";
      expect(opener).not.toBe("");
      openers.add(opener);

      // Every figure carries an image and a caption; a caption never floats alone.
      const figureCount = (html.match(/<figure/g) ?? []).length;
      const captionCount = (html.match(/<figcaption/g) ?? []).length;
      expect(captionCount).toBeLessThanOrEqual(figureCount);
    }
    expect(openers.size).toBeGreaterThanOrEqual(3);
    expect(specs.map((spec) => spec.blueprint)).toHaveLength(6);
  });

  it("keeps long chapter titles unbroken in every blueprint", () => {
    const longTitle =
      "What to do when a client renegotiates scope three days before delivery and every deliverable is already in review";
    for (const spec of specs) {
      const html = renderEbookHtml({
        title: "The Pricing Conversation",
        subtitle: "Say the number without flinching",
        theme: "editorial_serif",
        designSpec: spec,
        chapters: [{ ...CHAPTERS[0], title: longTitle }],
      });
      expect(html).toContain(longTitle);
      expect(html).not.toContain("…</h1>");
    }
  });
});
