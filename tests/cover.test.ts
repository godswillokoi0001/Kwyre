import { describe, expect, it } from "vitest";
import { buildCoverArtPrompt, generateCover } from "@/lib/cover/cover";

function decodeSvg(dataUrl: string): string {
  const base64 = dataUrl.split(",")[1] ?? "";
  return Buffer.from(base64, "base64").toString("utf8");
}

describe("cover generation", () => {
  it("falls back to text-free editorial artwork when Cloudflare is not configured", async () => {
    const result = await generateCover({
      title: "Cash & Flow",
      subtitle: "A 14-day system for freelancers",
      theme: "editorial_serif",
      cloudflare: null,
    });

    expect(result.source).toBe("svg");
    expect(result.imageUrl.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const svg = decodeSvg(result.imageUrl);
    expect(svg).toContain("<svg");
    expect(svg).toContain('viewBox="0 0 1200 1600"');
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
    // Typography is overlaid by the print template, never baked into the art.
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("Cash &amp; Flow");
    expect(svg).not.toContain("<script");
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

  it("falls back to SVG when FLUX returns an error", async () => {
    const fetchImpl = (async () =>
      new Response("quota exceeded", { status: 429 })) as unknown as typeof fetch;

    const result = await generateCover({
      title: "Playbook",
      subtitle: "Ship in 14 days",
      theme: "bold_playbook",
      cloudflare: { accountId: "acct_123", apiToken: "token_123" },
      fetchImpl,
    });

    expect(result.source).toBe("svg");
    expect(result.note).toContain("HTTP 429");
  });

  it("asks for art with no baked-in text", () => {
    const prompt = buildCoverArtPrompt("Freelance cash flow", "bold_playbook");
    expect(prompt).toContain("no text");
    expect(prompt).toContain("no typography");
    expect(prompt).toContain("Freelance cash flow");
  });
});
