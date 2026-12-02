import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  generateImageFromPool,
  requestCloudflareFluxImage,
  requestHuggingFaceImage,
  requestNvidiaImage,
  requestPollinationsImage,
} from "@/lib/media/imagePool";
import { probeProvider } from "@/lib/settings/probe";
import { generateSlotArtwork, persistSlotArtwork } from "@/lib/visuals/slots";
import { LocalStore } from "@/lib/store/local";
import {
  extractVisualBlocks,
  renderVisualBlocks,
  upsertVisualBlock,
  validateVisualBlock,
} from "@/lib/pdf/visualBlocks";
import { markdownToHtml, renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import {
  buildBookConsistencySheet,
  buildTrackerMilestones,
  sanitizeChapterProse,
} from "@/lib/ebooks/sanitizeChapter";
import { isRealSourceUrl } from "@/lib/search/webSearch";
import { stripUnknownLinks } from "@/lib/citations";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("4-provider free image generation cascade", () => {
  it("cascades NVIDIA NIM -> Cloudflare FLUX -> Hugging Face -> Pollinations on failover", async () => {
    const calls: string[] = [];
    const largeImageBytes = new Uint8Array(6_500).fill(7);

    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("ai.api.nvidia.com")) {
        return new Response(JSON.stringify({ detail: "NVIDIA rate limited" }), { status: 429 });
      }
      if (url.includes("api.cloudflare.com")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        expect(Object.keys(body).sort()).toEqual(["prompt", "steps"]);
        return new Response(JSON.stringify({ success: false, errors: [{ message: "Quota hit" }] }), {
          status: 403,
        });
      }
      if (url.includes("router.huggingface.co")) {
        return new Response(JSON.stringify({ error: "Model loading" }), { status: 503 });
      }
      if (url.includes("gen.pollinations.ai")) {
        return new Response(largeImageBytes, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      return new Response("unexpected", { status: 404 });
    }) as unknown as typeof fetch;

    const result = await generateImageFromPool({
      prompt: "Quiet desk in soft morning light",
      width: 1024,
      height: 1024,
      credentials: {
        nvidia: "nvapi-key",
        cloudflare: { accountId: "acct_1", apiToken: "cf-tok" },
        huggingface: "hf_tok",
        pollinations: "pol-key",
      },
      fetchImpl,
    });

    expect(result.provider).toBe("pollinations");
    expect(result.source).toBe("pollinations");
    expect(result.imageUrl?.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(result.errors).toHaveLength(3);
    expect(calls[0]).toContain("ai.api.nvidia.com");
    expect(calls.some((u) => u.includes("api.cloudflare.com"))).toBe(true);
    expect(calls.some((u) => u.includes("router.huggingface.co"))).toBe(true);
    expect(calls[calls.length - 1]).toContain("gen.pollinations.ai");
  });

  it("supports NVIDIA flux.1-dev fallback, Cloudflare binary images, HF bytes, and Pollinations > 5KB guard", async () => {
    const nvidiaCalls: string[] = [];
    const nvidiaRes = await requestNvidiaImage({
      prompt: "Studio table",
      apiKey: "nvapi-key",
      fetchImpl: (async (url: RequestInfo | URL) => {
        nvidiaCalls.push(String(url));
        if (String(url).includes("flux.1-schnell")) {
          return new Response("not found", { status: 404 });
        }
        return new Response(JSON.stringify({ artifacts: [{ base64: "ZGV2" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as unknown as typeof fetch,
    });
    expect(nvidiaCalls).toHaveLength(2);
    expect(nvidiaRes.imageUrl).toBe("data:image/jpeg;base64,ZGV2");

    const cfBinary = await requestCloudflareFluxImage({
      prompt: "Studio table",
      cloudflare: { accountId: "acct", apiToken: "tok" },
      fetchImpl: (async () =>
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "image/png" },
        })) as unknown as typeof fetch,
    });
    expect(cfBinary.imageUrl).toMatch(/^data:image\/png;base64,/);

    const hfRes = await requestHuggingFaceImage({
      prompt: "Studio table",
      apiKey: "hf_123",
      fetchImpl: (async () =>
        new Response(new Uint8Array([9, 8, 7, 6]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        })) as unknown as typeof fetch,
    });
    expect(hfRes.imageUrl).toMatch(/^data:image\/jpeg;base64,/);

    const tinyPoll = await requestPollinationsImage({
      prompt: "Studio table",
      fetchImpl: (async () =>
        new Response(new Uint8Array(400), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        })) as unknown as typeof fetch,
    });
    expect(tinyPoll.imageUrl).toBeNull();
    expect(tinyPoll.error).toContain("invalid image size");
  });

  it("returns actionable Cloudflare 401/403 permission diagnostics in Settings probe", async () => {
    const res = await probeProvider({
      provider: "cloudflare",
      apiKey: "cfut_bad",
      accountId: "acct_xyz",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ errors: [{ message: "Authentication error" }] }), {
          status: 403,
        })) as unknown as typeof fetch,
    });

    expect(res.ok).toBe(false);
    expect(res.detail).toContain("Workers AI: Edit");
    expect(res.detail).toContain("Browser Rendering: Edit");
    expect(res.detail).toContain("acct_xyz");
    expect(res.detail).toContain("no IP address filter");
  });
});

describe("per-slot regeneration and single visual block editing", () => {
  it("regenerates one slot with providerOverride without altering neighbouring chapters or charts", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "slot-override-"));
    tempDirs.push(dir);
    const store = new LocalStore(path.join(dir, "store.json"));
    const project = await store.createProject("user-1", { nicheQuery: "freelance design" });
    await store.replaceChapters("user-1", project.id, [
      { chapterIndex: 1, title: "Ch 1", summary: "Sum 1", keyTakeaways: ["a"], actionChecklist: ["b"] },
      { chapterIndex: 2, title: "Ch 2", summary: "Sum 2", keyTakeaways: ["c"], actionChecklist: ["d"] },
    ]);

    const artwork = await generateSlotArtwork({
      prompt: "Clean studio desk",
      caption: "Chapter 1 banner",
      style: "editorial_illustration",
      credentials: {
        nvidia: "nvapi-1",
        huggingface: "hf_1",
      },
      providerOverride: "huggingface",
      includePollinations: false,
      fetchImpl: (async (url: RequestInfo | URL) => {
        if (String(url).includes("router.huggingface.co")) {
          return new Response(new Uint8Array(128).fill(3), {
            status: 200,
            headers: { "content-type": "image/jpeg" },
          });
        }
        return new Response("unexpected", { status: 500 });
      }) as unknown as typeof fetch,
    });

    expect(artwork.source).toBe("huggingface");

    const saved = await persistSlotArtwork({
      store,
      userId: "user-1",
      projectId: project.id,
      target: { target: "chapter", chapterIndex: 1 },
      artwork,
      style: "editorial_illustration",
      prompt: "Custom scene",
    });

    expect(saved.chapters[0].featureImageSource).toBe("huggingface");
    expect(saved.chapters[1].featureImageUrl).toBeNull();

    const editedMd = upsertVisualBlock(saved.chapters[0].contentMarkdown, {
      kind: "stat_grid",
      title: "Metrics",
      stats: [
        { value: "42%", label: "Reply rate" },
        { value: "14d", label: "Cycle time" },
      ],
    });
    const updatedCh1 = await store.updateChapter("user-1", project.id, 1, {
      contentMarkdown: editedMd,
    });
    expect(extractVisualBlocks(updatedCh1.contentMarkdown).blocks[0].kind).toBe("stat_grid");
  });
});

describe("visual block schema normalization & zero JSON leakage", () => {
  it("normalizes comparison_card (before/after & left_title/right_title/rows) and stat_grid (stats & items)", () => {
    const leftRight = validateVisualBlock({
      kind: "comparison_card",
      title: "Outreach Shift",
      left_title: "Generic Pitch",
      right_title: "Targeted Loom",
      rows: [
        ["Sent to 100 cold leads", "Sent to 12 audited accounts"],
        ["No proof attached", "90-second specific teardown"],
      ],
    });
    expect(leftRight?.kind).toBe("comparison_card");
    if (leftRight?.kind === "comparison_card") {
      expect(leftRight.before.label).toBe("Generic Pitch");
      expect(leftRight.after.items).toHaveLength(2);
    }

    const statItems = validateVisualBlock({
      type: "stat_grid",
      title: "Pipeline Health",
      items: [
        { number: "$3,200", note: "Median project" },
        { value: "14 days", label: "Close window" },
      ],
    });
    expect(statItems?.kind).toBe("stat_grid");

    const md = `Intro text.

visual
${JSON.stringify({
  kind: "comparison_card",
  title: "Before & After",
  before: { label: "Before", items: ["Manual notes", "Slow quotes"] },
  after: { label: "After", items: ["Structured tracker", "Same-day quote"] },
})}

Below is a side-by-side look at what breaks:

\`\`\`json
{"kind": "comparison_card", "broken": true}
\`\`\`

Closing paragraph.`;

    const extracted = extractVisualBlocks(md);
    expect(extracted.blocks).toHaveLength(1);
    expect(extracted.markdown).not.toContain('"kind"');
    expect(extracted.markdown).not.toContain("side-by-side look");

    const html = renderVisualBlocks(extracted.blocks);
    expect(html).toContain("vb-comparison_card");
    expect(html).toContain("Structured tracker");
    expect(html).not.toContain('"kind":');
  });
});

describe("PDF layout, sanitization, tables, citations, branding & tracker overhaul", () => {
  it("renders markdown pipe tables (with and without outer pipes) as HTML <table> with zero raw |---|", () => {
    const html = markdownToHtml(
      `Col A | Col B
--- | ---
First | $250
Second | $3,200`,
    );
    expect(html).toContain("<table>");
    expect(html).toContain("<th>Col A</th>");
    expect(html).toContain("<td>$3,200</td>");
    expect(html).not.toContain("|---|");
  });

  it("sanitizes escaped dollars, stray LaTeX math, doubled words, and placeholders", () => {
    const cleaned = sanitizeChapterProse(
      `Charge \\$250 to \\$3,200 for SaaS SaaS-tools. Run $A/B$ tests until $2=$ matches 10\\%. Include [INSERT OFFER] or {{first_name}} inside your note.`,
    );
    expect(cleaned).toContain("$250 to $3,200");
    expect(cleaned).not.toContain("\\$");
    expect(cleaned).toContain("SaaS-tools");
    expect(cleaned).not.toContain("SaaS SaaS");
    expect(cleaned).toContain("A/B");
    expect(cleaned).not.toContain("$A/B$");
    expect(cleaned).not.toContain("$2=$");
    expect(cleaned).toContain("10%");
    expect(cleaned).not.toContain("[INSERT OFFER]");
    expect(cleaned).toContain("*your specific offer*");
    expect(cleaned).toContain("{{first_name}}");
  });

  it("eliminates internal branding, duplicate headers, empty boxes, and leaked JSON in full HTML export", () => {
    const html = renderEbookHtml({
      title: "Client Pipeline Playbook",
      subtitle: "Close predictable retainers in 14 days",
      authorName: "Kwyre Press",
      theme: "editorial_serif",
      generatedAt: "2026-12-02",
      chapters: [
        {
          chapterIndex: 1,
          title: "Audit the Funnel",
          summary: "Find where replies stall.",
          contentMarkdown: `Start with a \\$250 audit and test $A/B$ headlines.

Subject: Quick idea for {{company}}
Hi {{first_name}}, I noticed one leak on your pricing page.

\`\`\`visual
{"kind":"stat_grid","title":"Audit Metrics","stats":[{"value":"48h","label":"Follow-up window"},{"value":"18%","label":"Reply benchmark"}]}
\`\`\`

See details [DigitalMarket.World](https://digitalmarket.world/guide).`,
          keyTakeaways: ["Audit before pitching"],
          actionChecklist: ["Pick 5 target accounts", "Send 5 tailored audits"],
          citations: [
            { label: "DigitalMarket Guide", url: "https://digitalmarket.world/guide" },
          ],
          featureImageUrl: null,
        },
      ],
    });

    expect(html).not.toContain("Digital Product Suite");
    expect(html).not.toContain("DIGITAL PRODUCT SUITE");
    expect(html).not.toContain("Verified research edition");
    expect(html).not.toContain("Every link came from the live research");
    expect(html).not.toContain("invented by a model");
    expect(html).not.toContain("feature-typographic");
    expect(html).not.toContain("::first-letter");
    expect(html).not.toContain('"kind":');
    expect(html).toContain("Kwyre Press · 2026 Edition");
    expect(html).toContain("vb-stat_grid");
    expect(html).toContain("template-card");
    expect(html).toContain("merge-tag");
    expect(html).toContain("cite-sup");
    expect(html).toContain("tracker-table");
    expect(html).toContain("Day 01");
    expect(html).toContain("Day 14");
    expect(html).toContain("Pick 5 target accounts");
    expect(html).toContain("References &amp; Further Reading");
  });

  it("extracts a Book Consistency Sheet and rejects low-value junk URLs", () => {
    const sheet = buildBookConsistencySheet([
      {
        chapterIndex: 1,
        title: "Scoring",
        contentMarkdown:
          "Use **HubSpot** and score every lead on a 10-point rule within 48 hours.",
      },
    ]);
    expect(sheet).toContain("HubSpot");
    expect(sheet).toContain("48 hours");

    expect(isRealSourceUrl("https://www.upwork.com/freelance-jobs/apply/foo-bar/")).toBe(false);
    expect(isRealSourceUrl("https://accounts.google.com/signin")).toBe(false);
    expect(isRealSourceUrl("https://www.reddit.com/r/freelance/comments/123/test/")).toBe(true);

    const stripped = stripUnknownLinks(
      "Prospects replied [FakeSite.World](https://fake.example.org/x).",
      [],
    );
    expect(stripped).toBe("Prospects replied.");

    const milestones = buildTrackerMilestones([
      {
        chapterIndex: 1,
        title: "Setup",
        summary: "Setup workspace",
        contentMarkdown: "- Day 1: Audit five offers\n- Day 2: Draft three scripts",
        keyTakeaways: [],
        actionChecklist: ["Send first 5 messages"],
      },
    ]);
    expect(milestones).toHaveLength(14);
    expect(milestones[0].milestone).toContain("Audit five offers");
    expect(milestones[1].milestone).toContain("Draft three scripts");
  });
});
