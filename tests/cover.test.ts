import { describe, expect, it } from "vitest";
import { buildCoverArtPrompt, generateCover } from "@/lib/cover/cover";
import { magazineCss } from "@/lib/pdf/magazineCss";
import {
  COVER_LAYOUTS,
  renderCoverMarkup,
  renderCoverPreviewDocument,
} from "@/lib/cover/layouts";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";

describe("cover generation", () => {
  it("falls back to a clean typographic cover when no image provider responds", async () => {
    const result = await generateCover({
      title: "Cash & Flow",
      subtitle: "A 14-day system for freelancers",
      theme: "editorial_serif",
      cloudflare: null,
      includePollinations: false,
    });

    // No clip-art SVG: the print template itself becomes a typographic cover.
    expect(result.source).toBe("typographic");
    expect(result.imageUrl).toBe("");
    expect(result.model).toBe("typographic-cover");
    expect(result.note).toContain("typography");
  });

  it("uses Pixabay commercial-free images between Cloudflare FLUX and the typographic fallback", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request) => {
      const target = String(url);
      calls.push(target);
      if (target.startsWith("https://pixabay.com/api/")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                id: 101,
                type: "photo",
                user: "StudioPix",
                tags: "pottery, studio",
                webformatURL: "https://pixabay.com/get/thumb.jpg",
                largeImageURL: "https://pixabay.com/get/large.jpg",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (target === "https://pixabay.com/get/large.jpg") {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      return new Response("no", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await generateCover({
      title: "The Ceramic Studio Handbook",
      subtitle: "A maker's field guide",
      theme: "editorial_serif",
      niche: "small-batch pottery",
      cloudflare: null,
      pixabay: "pixabay-key",
      includePollinations: false,
      fetchImpl,
    });

    expect(result.source).toBe("pixabay");
    expect(result.imageUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(result.note).toContain("StudioPix");
    expect(calls[0]).toContain("pixabay.com/api/");
  });

  it("returns a FLUX image when Workers AI responds", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ result: { image: "flux-base64-image" }, success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    const result = await generateCover({
      title: "The Cash Flow Field Guide",
      subtitle: "30 days of buffer",
      theme: "modern_minimal",
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(result.source).toBe("flux");
    expect(result.imageUrl).toBe("data:image/jpeg;base64,flux-base64-image");
    expect(result.model).toContain("flux-1-schnell");
  });

  it("falls back to typographic when FLUX returns an error", async () => {
    const fetchImpl = (async () =>
      new Response("quota exceeded", { status: 429 })) as unknown as typeof fetch;

    const result = await generateCover({
      title: "Playbook",
      subtitle: "Ship in 14 days",
      theme: "bold_playbook",
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(result.source).toBe("typographic");
    expect(result.note).toContain("HTTP 429");
  });

  it("asks for art with no baked-in text", () => {
    const prompt = buildCoverArtPrompt("Freelance cash flow", "bold_playbook");
    expect(prompt).toContain("no text");
    expect(prompt).toContain("no typography");
    expect(prompt).toContain("no book edges");
    expect(prompt).toContain("no book");
    expect(prompt).toContain("Freelance cash flow");
  });

  it("art-directs each cover layout around niche and audience, with clear title space", () => {
    const prompts = COVER_LAYOUTS.map(({ id }) =>
      buildCoverArtPrompt(
        "The Ceramic Studio Handbook",
        "editorial_serif",
        "small-batch pottery studios",
        id,
        "independent ceramic artists",
      ),
    );

    expect(new Set(prompts).size).toBe(COVER_LAYOUTS.length);
    for (const prompt of prompts) {
      expect(prompt).toContain("small-batch pottery studios");
      expect(prompt).toContain("independent ceramic artists");
      expect(prompt).toContain("negative space");
      expect(prompt).toContain("no book");
      expect(prompt).toContain("no text");
    }
    expect(prompts[2]).toContain("left third visually quiet");
  });

  it("renders distinct HTML cover compositions and a standalone full-page preview", () => {
    const covers = COVER_LAYOUTS.map(({ id }) =>
      renderCoverMarkup({
        title: "Field Notes <for makers>",
        subtitle: "A practical studio guide",
        theme: "modern_minimal",
        imageUrl: "https://images.example.com/cover.jpg",
        layout: id,
      }),
    );

    expect(new Set(covers).size).toBe(COVER_LAYOUTS.length);
    for (const [index, { id }] of COVER_LAYOUTS.entries()) {
      expect(covers[index]).toContain(`cover-layout-${id}`);
      expect(covers[index]).toContain("Field Notes &lt;for makers&gt;");
      expect(covers[index]).toContain('class="cover-art"');
      expect(covers[index]).not.toContain("<text");
    }
    expect(covers[1]).toContain("Includes 14-Day Tracker");
    const document = renderCoverPreviewDocument(
      {
        title: "Full-page cover",
        subtitle: "Quiet type space",
        theme: "bold_playbook",
        imageUrl: "javascript:alert(1)",
        layout: "dark_obsidian_playbook",
      },
      "/* cover styles */",
    );
    expect(document).toContain("@page { size: 210mm 297mm; margin: 0; }");
    expect(document).toContain("cover-layout-dark_obsidian_playbook");
    expect(document).not.toContain("javascript:alert");
  });

  it("includes print-ready, high-contrast type treatments for each cover layout", () => {
    const css = magazineCss("modern_minimal");
    const expectedContrast = [
      [".cover-layout-stripe_press h1", "#24211B"],
      [".cover-layout-magazine_hero .cover-masthead", "rgba(255,255,255,.55)"],
      [".cover-layout-bestseller_split h1", "#171A18"],
      [".cover-layout-dark_obsidian_playbook h1", "#F6F4ED"],
    ];

    expect(css).toContain("@media print");
    expect(css).toContain("@page");
    for (const [selector, color] of expectedContrast) {
      expect(css).toContain(selector);
      expect(css).toContain(color);
    }
    expect(css).toContain("linear-gradient(180deg, rgba(20,18,14,.02), rgba(20,18,14,.12))");
  });

  it("uses the selected cover layout in the print-ready ebook HTML", () => {
    const html = renderEbookHtml({
      title: "Print Ready",
      subtitle: "Four cover layouts",
      theme: "editorial_serif",
      coverLayout: "bestseller_split",
      chapters: [],
    });

    expect(html).toContain("cover-layout-bestseller_split");
    expect(html).toContain(".cover-layout-bestseller_split .cover-art");
    expect(html).toContain("Print Ready");
  });
});
