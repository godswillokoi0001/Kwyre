import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { buildDesignSpec } from "@/lib/pdf/archetypes";
import { isValidPdfBuffer } from "@/lib/pdf/browserRender";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import { magazineCss } from "@/lib/pdf/magazineCss";

/**
 * Real Chromium proof: three different books are rendered through the full
 * HTML/CSS template, printed with headless Chromium, and the resulting PDFs are
 * inspected for validity, page geometry and blank pages. Set CHROME_PATH to
 * override the browser binary.
 */
const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((candidate): candidate is string => Boolean(candidate));

function findBrowser(): string | null {
  return BROWSER_CANDIDATES.find((candidate) => existsSync(candidate)) ?? null;
}

interface BookFixture {
  name: string;
  topic: string;
  title: string;
  subtitle: string;
  niche: string;
  targetBuyer: string;
  chapters: { title: string; summary: string; body: string; takeaways: string[]; actions: string[] }[];
}

const BOOKS: BookFixture[] = [
  {
    name: "finance",
    topic: "cash flow pricing and invoicing for freelancers",
    title: "The Cash Flow Ledger",
    subtitle: "A measured system for independent operators",
    niche: "freelance cash flow",
    targetBuyer: "Freelancers with late-paying clients",
    chapters: [
      {
        title: "Set the Thirty-Day Buffer",
        summary: "Build the buffer before touching pricing.",
        body: "## The first move\n\nOpen a second account and sweep ten percent of every invoice.",
        takeaways: ["Separate the buffer from operating cash"],
        actions: ["Open the second account", "Set the sweep rule"],
      },
      {
        title: "Price For The Gap",
        summary: "Turn the buffer into a pricing decision.",
        body: "## The number\n\nPrice the gap, not the hour.",
        takeaways: ["Price the outcome"],
        actions: ["Draft the new price", "Test it on two clients"],
      },
      {
        title: "Collect Without Chasing",
        summary: "Remove the need to chase payments.",
        body: "## The routine\n\nInvoice on delivery, always.",
        takeaways: ["Invoice on delivery"],
        actions: ["Rewrite the terms", "Automate the reminder"],
      },
    ],
  },
  {
    name: "wellness",
    topic: "wellness habits and sleep routines",
    title: "The Quiet Practice",
    subtitle: "Slow routines for better rest",
    niche: "wellness habits",
    targetBuyer: "People rebuilding a sleep routine",
    chapters: [
      {
        title: "Begin With The Evening",
        summary: "The evening decides the morning.",
        body: "## The wind-down\n\nDim the room an hour before bed.",
        takeaways: ["The evening decides the morning"],
        actions: ["Dim the lights", "Park the phone"],
      },
      {
        title: "Protect The First Hour",
        summary: "Guard the first hour after waking.",
        body: "## The morning\n\nDaylight before screens.",
        takeaways: ["Daylight before screens"],
        actions: ["Step outside", "Delay the inbox"],
      },
      {
        title: "Keep A Gentle Ledger",
        summary: "Track gently, never score yourself.",
        body: "## The ledger\n\nThree lines a night is enough.",
        takeaways: ["Track gently"],
        actions: ["Write three lines", "Review weekly"],
      },
    ],
  },
  {
    name: "creator",
    topic: "creator funnel conversion and marketing offers",
    title: "The Creator Playbook",
    subtitle: "Turn attention into a repeatable offer",
    niche: "creator marketing",
    targetBuyer: "Creators selling a first digital product",
    chapters: [
      {
        title: "Audit The Funnel",
        summary: "Find where replies stall.",
        body: "## The audit\n\nMeasure every step a buyer takes.",
        takeaways: ["Measure before rewriting"],
        actions: ["Map the steps", "Mark the drop-off"],
      },
      {
        title: "Frame One Offer",
        summary: "Make one offer unmistakable.",
        body: "## The offer\n\nName the outcome, not the format.",
        takeaways: ["Name the outcome"],
        actions: ["Write the promise", "Cut one bonus"],
      },
      {
        title: "Run The Follow-Up",
        summary: "Follow up before adding traffic.",
        body: "## The follow-up\n\nTwo touches, forty-eight hours apart.",
        takeaways: ["Follow up first"],
        actions: ["Write touch one", "Schedule touch two"],
      },
    ],
  },
];

function buildHtml(fixture: BookFixture): { html: string; css: string; blueprint: string } {
  const spec = buildDesignSpec({
    topicText: fixture.topic,
    title: fixture.title,
    subtitle: fixture.subtitle,
    niche: fixture.niche,
    seed: 0,
  });
  const css = magazineCss("editorial_serif", null, spec.archetype, spec);
  const html = renderEbookHtml({
    title: fixture.title,
    subtitle: fixture.subtitle,
    authorName: "Sam Rivera",
    targetBuyer: fixture.targetBuyer,
    corePromise: `${fixture.chapters.length} focused chapters`,
    niche: fixture.niche,
    theme: "editorial_serif",
    designSpec: spec,
    chapters: fixture.chapters.map((chapter, index) => ({
      chapterIndex: index + 1,
      title: chapter.title,
      summary: chapter.summary,
      contentMarkdown: chapter.body,
      keyTakeaways: chapter.takeaways,
      actionChecklist: chapter.actions,
      citations: [],
    })),
    sources: [{ label: "Working notes", url: "https://example.org/notes" }],
    generatedAt: "2026-12-04",
  });
  return { html, css, blueprint: spec.blueprint };
}

function countPdfPages(pdf: Buffer): number {
  const text = pdf.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page[^s]/g);
  return matches ? matches.length : 0;
}

function printPdf(
  browser: string,
  htmlPath: string,
  pdfPath: string,
  profileDir: string,
  name: string,
): string {
  const baseArgs = [
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-pdf-header-footer",
    "--run-all-compositor-stages-before-draw",
    "--virtual-time-budget=12000",
    `--user-data-dir=${profileDir}-${name}`,
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ];

  for (const headless of ["--headless=new", "--headless"]) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = spawnSync(browser, [headless, ...baseArgs], {
        encoding: "utf8",
        timeout: 120_000,
        windowsHide: true,
      });
      if (result.status === 0 && existsSync(pdfPath)) return "";
      if (result.error) return result.error.message;
    }
  }
  return "Chromium could not print the document.";
}

let workDir: string | null = null;

afterAll(async () => {
  // Chrome may still be releasing profile locks, so retry the cleanup briefly.
  if (workDir) {
    await rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

describe("three-book Chromium print proof", () => {
  it(
    "renders three distinct books and prints valid, blank-free PDFs",
    { timeout: 240_000 },
    async () => {
      const rendered = BOOKS.map((fixture) => ({ fixture, ...buildHtml(fixture) }));

      // 1. Real structural distinctness across the three books.
      expect(new Set(rendered.map((entry) => entry.blueprint)).size).toBe(3);
      expect(new Set(rendered.map((entry) => entry.html)).size).toBe(3);
      for (const entry of rendered) {
        expect(entry.html).toContain(`blueprint-${entry.blueprint}`);
        expect(entry.css).toContain(`.cover.blueprint-${entry.blueprint}`);
      }

      // 2. Zero SVG, zero clip-art, zero leaked JSON or pipe tables.
      for (const entry of rendered) {
        expect(entry.html).not.toContain("<svg");
        expect(entry.html).not.toContain("data:image/svg+xml");
        expect(entry.html).not.toMatch(/\{[^}]*"kind"\s*:/);
        expect(entry.html).not.toContain("|---|");
        expect(entry.html).not.toContain("\\$");
        expect(entry.html).not.toContain("$$");
        expect(entry.html.toUpperCase()).not.toContain("DIGITAL PRODUCT SUITE");
        expect(entry.html.toUpperCase()).not.toContain("BOLD BESTSELLER");
        expect(entry.html.toUpperCase()).not.toContain("GLOSSY MAGAZINE");
        expect(entry.html.toUpperCase()).not.toContain("VERIFIED RESEARCH EDITION");
        expect(entry.html).not.toContain("No URL was invented by a model");
        expect(entry.html.toLowerCase()).not.toContain("pixabay vector");
        expect(entry.html).not.toMatch(/\bAction Sequence 0\d\b/);
      }

      // 3. Print CSS: A4 geometry, full-bleed cover, single-sided page breaks.
      for (const entry of rendered) {
        expect(entry.css).toContain("@page");
        expect(entry.css).toContain("size: A4");
        expect(entry.css).toContain("margin: 18mm 18mm 20mm 18mm");
        expect(entry.css).toContain("@page cover");
        expect(entry.css).toContain("break-inside: avoid");
        expect(entry.css).toContain("orphans: 3; widows: 3");
        expect(entry.css).toContain("page-break-before: always");
        // No viewport-relative widths, and nothing wider than the A4 text block.
        expect(entry.css).not.toMatch(/\d+vw\b/);
        expect(entry.css).not.toMatch(/width:\s*(?:8\d\d|9\d\d|1\d{3})px/);
        // Chapter and TOC rows never sit on both a break-before and break-after.
        expect(entry.html).not.toMatch(/class="toc[^"]*"[^>]*data-break-after/);
      }

      // 4. Print with headless Chromium and inspect the real PDFs.
      const browser = findBrowser();
      if (!browser) {
        console.warn(
          "Chromium not found: skipped the PDF geometry proof. Set CHROME_PATH to a Chrome binary to run it.",
        );
        return;
      }

      workDir = await mkdtemp(path.join(tmpdir(), "kwyre-print-"));
      const profileDir = path.join(workDir, "profile");

      for (const entry of rendered) {
        const htmlPath = path.join(workDir, `${entry.fixture.name}.html`);
        const pdfPath = path.join(workDir, `${entry.fixture.name}.pdf`);
        await writeFile(htmlPath, entry.html, "utf8");

        const failure = printPdf(
          browser,
          htmlPath,
          pdfPath,
          profileDir,
          entry.fixture.name,
        );
        expect(failure).toBe("");

        const pdf = await readFile(pdfPath);
        // Strict openability: header, trailer and a real, non-truncated body.
        expect(isValidPdfBuffer(pdf, 2048)).toBe(true);
        expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
        expect(pdf.subarray(Math.max(0, pdf.byteLength - 1024)).toString("latin1")).toContain(
          "%%EOF",
        );

        // One page per section: cover, front matter, contents, N chapters,
        // tracker, references. Any extra page would be a blank page.
        const expectedPages = entry.fixture.chapters.length + 5;
        expect(countPdfPages(pdf)).toBe(expectedPages);
      }
    },
  );
});
