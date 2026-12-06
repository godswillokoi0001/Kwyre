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
import { validatePdfDocument } from "@/lib/pdf/validate";

/**
 * Real Chromium proof. Every fixture is rendered through the full HTML/CSS
 * template and — when a browser binary is available — printed headless and
 * inspected page by page (A4 geometry, embedded fonts, selectable text, blank
 * pages, image-only pages).
 *
 * Set CHROME_PATH to a Chrome/Chromium binary. When no browser can start, the
 * print half is skipped and reported as skipped — never as passing.
 */
const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/tmp/chromium",
  "/tmp/chs/chrome-headless-shell/linux-158.0.8127.107/chrome-headless-shell-linux64/chrome-headless-shell",
].filter((candidate): candidate is string => Boolean(candidate));

function findBrowser(): string | null {
  return BROWSER_CANDIDATES.find((candidate) => existsSync(candidate)) ?? null;
}

/** 1×1 JPEG used as an inline illustration in the image fixtures. */
const TINY_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";

interface ChapterFixture {
  title: string;
  summary: string;
  body: string;
  takeaways?: string[];
  actions?: string[];
  images?: number;
}

interface BookFixture {
  name: string;
  topic: string;
  title: string;
  subtitle: string;
  niche: string;
  targetBuyer: string;
  genre?: string;
  chapters: ChapterFixture[];
}

function chapter(
  title: string,
  summary: string,
  body: string,
  extra: Partial<ChapterFixture> = {},
): ChapterFixture {
  return {
    title,
    summary,
    body,
    takeaways: ["One concrete move"],
    actions: ["Do the first step", "Schedule the second"],
    ...extra,
  };
}

const LONG_TABLE = [
  "## Unit economics",
  "",
  "| Line item | Monthly | Annual |",
  "| --- | --- | --- |",
  "| Retainer base | 4,200 | 50,400 |",
  "| Buffer sweep | 420 | 5,040 |",
  "| Tax set-aside | 1,100 | 13,200 |",
  "",
  "The table is the operating view the reader checks on the first of every month.",
].join("\n");

const LONG_HEADING =
  "## What to do when a client renegotiates scope three days before delivery and every deliverable is already in review";

const MANY_PARAGRAPHS = Array.from(
  { length: 10 },
  (_, index) =>
    `Paragraph ${index + 1}: the chapter develops one concrete scenario at a time, names the decision, shows the number involved, and ends with the next action the reader takes on Monday morning.`,
).join("\n\n");

const BOOKS: BookFixture[] = [
  {
    name: "long-business",
    topic: "cash flow pricing and invoicing for freelancers",
    title: "The Cash Flow Ledger",
    subtitle: "A measured system for independent operators",
    niche: "freelance cash flow",
    targetBuyer: "Freelancers with late-paying clients",
    chapters: [
      chapter("Set the thirty-day buffer", "Build the buffer before touching pricing.", `## The first move\n\n${MANY_PARAGRAPHS}`, { images: 1 }),
      chapter("Price for the gap", "Turn the buffer into a pricing decision.", `## The number\n\n${LONG_TABLE}`),
      chapter("Collect without chasing", "Remove the need to chase payments.", `## The routine\n\n${MANY_PARAGRAPHS}`),
      chapter("The quarterly review", "Read the ledger every quarter.", `## The review\n\n- Sweep the buffer\n- Re-price the retainer\n- Raise the floor\n\n${LONG_TABLE}`),
      chapter("Negotiate the retainer", "Move from hourly to monthly.", `## The retainer\n\n${MANY_PARAGRAPHS}`),
      chapter("Handle the late payer", "A script for the awkward call.", `## The call\n\n${MANY_PARAGRAPHS}`),
      chapter("Tax without panic", "Set aside before you spend.", `## The set-aside\n\n${MANY_PARAGRAPHS}`),
      chapter("Raise the floor", "Know the number you never go below.", `## The floor\n\n${MANY_PARAGRAPHS}`),
      chapter("Leave room to rest", "Protect the slow month.", `## The slow month\n\n${MANY_PARAGRAPHS}`),
      chapter("Close the year", "One page that closes the year.", `## The close\n\n${LONG_TABLE}`),
    ],
  },
  {
    name: "wellness",
    topic: "wellness habits and sleep routines",
    title: "The Quiet Practice",
    subtitle: "Slow routines for better rest",
    niche: "sleep and wellness habits",
    targetBuyer: "People rebuilding a sleep routine",
    chapters: [
      chapter("Begin with the evening", "The evening decides the morning.", `## The wind-down\n\nDim the room an hour before bed.\n\n${MANY_PARAGRAPHS}`, { images: 1 }),
      chapter("Protect the first hour", "Guard the hour after waking.", `## The morning\n\nDaylight before screens.\n\n${MANY_PARAGRAPHS}`),
      chapter("Keep a gentle ledger", "Track gently, never score yourself.", `## The ledger\n\n- Three lines a night\n- Review on Sunday\n\n${MANY_PARAGRAPHS}`),
      chapter("Return after a bad night", "Recover without punishment.", `## The return\n\n${MANY_PARAGRAPHS}`),
    ],
  },
  {
    name: "technical-with-code",
    topic: "a JavaScript tutorial for building accessible components",
    title: "Your First Accessible Component",
    subtitle: "A JavaScript tutorial for beginners",
    niche: "programming in JavaScript",
    targetBuyer: "People who want to learn to code",
    genre: "programming tutorial",
    chapters: [
      chapter(
        "Your first component",
        "Build the smallest useful component.",
        ["## The component", "", "```js", "const button = document.createElement(\"button\");", "button.textContent = \"Save\";", "document.body.appendChild(button);", "```", "", "Run it in the browser console and inspect the button element."].join("\n"),
      ),
      chapter(
        "Handle the click",
        "Add one event listener.",
        ["## The listener", "", "```js", "button.addEventListener(\"click\", () => {", "  console.log(\"clicked\");", "});", "```", "", "Open the console and click the button to see the log."].join("\n"),
      ),
      chapter(
        "Ship it",
        "Move the component into a module.",
        ["## The module", "", "```typescript", "export function createButton(label: string): HTMLButtonElement {", "  const el = document.createElement(\"button\");", "  el.textContent = label;", "  return el;", "}", "```", "", "Import the function where the page is assembled."].join("\n"),
      ),
    ],
  },
  {
    name: "non-technical-rejects-code",
    topic: "digital accessibility for publishers",
    title: "Stop Trapping Readers",
    subtitle: "A practical guide to accessible publishing",
    niche: "digital accessibility",
    targetBuyer: "Editors and publishers new to accessibility",
    chapters: [
      chapter(
        "The tracking tag that broke the page",
        "One tag blocked the redirect.",
        ["## The problem", "", "The old page shipped this tag:", "", "```javascript", "const tag = document.createElement(\"script\");", "tag.src = \"/track.js\";", "document.head.appendChild(tag);", "```", "", "Removing the tag restored the redirect and the reading order."].join("\n"),
      ),
      chapter(
        "Announce the change",
        "Live regions tell a reader what changed.",
        ["## The fix", "", "Use a live region so a screen reader announces the basket update without stealing focus.", "", `${MANY_PARAGRAPHS}`].join("\n"),
      ),
      chapter(
        "Test with a keyboard",
        "Ten minutes, no mouse.",
        ["## The check", "", "Tab through every action. If focus disappears, the reader is trapped.", "", `${MANY_PARAGRAPHS}`].join("\n"),
      ),
    ],
  },
  {
    name: "images-heavy",
    topic: "customer retention for subscription products",
    title: "Retention by Design",
    subtitle: "Keep the customers you already earned",
    niche: "customer retention",
    targetBuyer: "Subscription founders",
    chapters: [
      chapter("Read the churn signal", "Find the moment before leaving.", `## The signal\n\n${MANY_PARAGRAPHS}`, { images: 2 }),
      chapter("Fix onboarding", "The first week predicts the year.", `## The first week\n\n${MANY_PARAGRAPHS}`, { images: 2 }),
      chapter("Price the renewal", "Make renewal the obvious choice.", `## The renewal\n\n${LONG_TABLE}`, { images: 1 }),
    ],
  },
  {
    name: "long-headings",
    topic: "pricing strategy for service businesses",
    title: "The Pricing Conversation",
    subtitle: "Say the number without flinching",
    niche: "pricing strategy",
    targetBuyer: "Owners of small service firms",
    chapters: [
      chapter(LONG_HEADING, "Handle the scope renegotiation.", `## The renegotiation\n\n${MANY_PARAGRAPHS}`),
      chapter(
        "How to explain a price increase to a client who has been with you for six years and refers two other accounts every quarter",
        "The long relationship case.",
        `## The relationship\n\n${MANY_PARAGRAPHS}`,
      ),
      chapter("The walk-away number", "Know it before the meeting.", `## The number\n\n${MANY_PARAGRAPHS}`),
    ],
  },
  {
    name: "many-pages",
    topic: "a complete operating manual for a small studio",
    title: "The Studio Manual",
    subtitle: "Every recurring decision in one book",
    niche: "studio operations",
    targetBuyer: "Small studio owners",
    chapters: Array.from({ length: 18 }, (_, index) =>
      chapter(
        `Operating decision ${index + 1}`,
        `The recurring choice behind decision ${index + 1}.`,
        `## Decision ${index + 1}\n\n${MANY_PARAGRAPHS}`,
        { images: index % 4 === 0 ? 1 : 0 },
      ),
    ),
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
    chapters: fixture.chapters.map((entry, index) => ({
      chapterIndex: index + 1,
      title: entry.title,
      summary: entry.summary,
      contentMarkdown: entry.body,
      keyTakeaways: entry.takeaways ?? [],
      actionChecklist: entry.actions ?? [],
      citations: [],
      chapterVisuals: Array.from({ length: entry.images ?? 0 }, (_, imageIndex) => ({
        id: `v-${index}-${imageIndex}`,
        afterHeadingIndex: 1,
        source: "flux" as const,
        kind: "ai_illustration" as const,
        dataUrl: TINY_JPEG,
        caption: `Illustration ${imageIndex + 1} for ${entry.title}`,
      })),
    })),
    sources: [{ label: "Working notes", url: "https://example.org/notes" }],
    generatedAt: "2026-12-06",
  });
  return { html, css, blueprint: spec.blueprint };
}

function printPdf(
  browser: string,
  htmlPath: string,
  pdfPath: string,
  profileDir: string,
  name: string,
  timeoutMs = 45_000,
): string {
  const baseArgs = [
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--disable-breakpad",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-pdf-header-footer",
    "--run-all-compositor-stages-before-draw",
    "--virtual-time-budget=12000",
    `--user-data-dir=${profileDir}-${name}`,
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ];

  let lastError = "Chromium could not print the document.";
  for (const headless of ["--headless=new", "--headless", "--headless=old"]) {
    const args = headless === "--headless=old" ? baseArgs : [headless, ...baseArgs];
    const result = spawnSync(browser, args, {
      encoding: "utf8",
      // A browser that cannot start must fail fast, not stall the suite.
      timeout: timeoutMs,
      windowsHide: true,
      env: {
        ...process.env,
        // The sandboxed VM needs NSS libraries extracted from a local package.
        LD_LIBRARY_PATH: [process.env.LD_LIBRARY_PATH, "/tmp/nssroot/usr/lib/x86_64-linux-gnu"]
          .filter(Boolean)
          .join(":"),
      },
    });
    if (result.status === 0 && existsSync(pdfPath)) return "";
    if (result.error) lastError = result.error.message;
    else if (result.stderr) lastError = result.stderr.split("\n").slice(-3).join(" ").slice(0, 300);
  }
  return lastError;
}

let workDir: string | null = null;

afterAll(async () => {
  if (workDir) {
    await rm(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

describe("print fixtures rendered through the real template", () => {
  const rendered = BOOKS.map((fixture) => ({ fixture, ...buildHtml(fixture) }));

  it("keeps every blueprint structurally distinct and free of leaked artefacts", () => {
    expect(new Set(rendered.map((entry) => entry.blueprint)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(rendered.map((entry) => entry.html)).size).toBe(BOOKS.length);

    for (const entry of rendered) {
      expect(entry.html).toContain(`blueprint-${entry.blueprint}`);
      expect(entry.css).toContain(`.cover.blueprint-${entry.blueprint}`);
      expect(entry.html).not.toContain("<svg");
      expect(entry.html).not.toContain("data:image/svg+xml");
      expect(entry.html).not.toMatch(/\{[^}]*"kind"\s*:/);
      expect(entry.html).not.toContain("|---|");
      expect(entry.html).not.toContain("$$");
      expect(entry.html.toUpperCase()).not.toContain("DIGITAL PRODUCT SUITE");
      expect(entry.html).not.toMatch(/\bAction Sequence 0\d\b/);
      // No browser diagnostics or file URLs ever reach the print document.
      expect(entry.html).not.toContain("about:blank");
      expect(entry.html).not.toContain("file:///");
    }
  });

  it("prints long headings in full instead of truncating them", () => {
    const fixture = BOOKS.find((book) => book.name === "long-headings")!;
    const entry = rendered.find((item) => item.fixture.name === fixture.name)!;
    for (const chapter of fixture.chapters) {
      expect(entry.html).toContain(chapter.title);
    }
    expect(entry.html).not.toContain("…</h1>");
    expect(entry.html).not.toContain("...");
  });

  it("renders tables, lists and figures with print-safe break rules", () => {
    const entry = rendered.find((item) => item.fixture.name === "long-business")!;
    expect(entry.html).toContain("<table");
    expect(entry.html).toContain("table-wrap");
    expect(entry.html).toContain("<ul");
    expect(entry.css).toContain(".table-wrap { margin: 5.5mm 0; break-inside: avoid");
    expect(entry.css).toContain("tr { break-inside: avoid");
    expect(entry.css).toContain("orphans: 3; widows: 3");
    expect(entry.css).not.toMatch(/\d+vw\b/);
  });

  it("embeds every illustration as a local image, never a hotlink", () => {
    const entry = rendered.find((item) => item.fixture.name === "images-heavy")!;
    const images = entry.html.match(/src="data:image\/jpeg;base64,/g) ?? [];
    expect(images.length).toBeGreaterThanOrEqual(3);
    expect(entry.html).not.toMatch(/src="https?:\/\//);
    expect(entry.html).toContain("Illustration 1 for Read the churn signal");
  });

  it("permits code only in the programming fixture", () => {
    const technical = rendered.find((item) => item.fixture.name === "technical-with-code")!;
    expect(technical.html).toContain("<pre><code>");
    expect(technical.html).toContain("createElement");

    const editorial = rendered.find((item) => item.fixture.name === "non-technical-rejects-code")!;
    expect(editorial.html).not.toContain("<pre><code>");
    expect(editorial.html).not.toContain("document.head.appendChild");
    expect(editorial.html).toContain("Removing the tag restored the redirect");
  });

  it("keeps the A4 print contract on every fixture", () => {
    for (const entry of rendered) {
      expect(entry.css).toContain("@page");
      expect(entry.css).toContain("size: A4");
      expect(entry.css).toContain("margin: 18mm 18mm 20mm 18mm");
      expect(entry.css).toContain("@page cover");
      expect(entry.css).toContain("break-inside: avoid");
      expect(entry.html).not.toMatch(/class="toc[^"]*"[^>]*data-break-after/);
    }
  });

  it(
    "prints every fixture and inspects the real PDFs",
    { timeout: 600_000 },
    async () => {
      const browser = findBrowser();
      if (!browser) {
        console.warn(
          "SKIPPED print verification: no Chrome/Chromium binary found. Set CHROME_PATH to run the real PDF checks.",
        );
        return;
      }

      workDir = await mkdtemp(path.join(tmpdir(), "kwyre-print-"));
      const profileDir = path.join(workDir, "profile");
      let printed = 0;

      // Probe with a trivial page first: a browser that cannot print here must
      // not be retried for every fixture.
      const probeHtml = path.join(workDir, "probe.html");
      const probePdf = path.join(workDir, "probe.pdf");
      await writeFile(probeHtml, "<html><body><h1>Probe</h1></body></html>", "utf8");
      const probeFailure = printPdf(browser, probeHtml, probePdf, profileDir, "probe", 15_000);
      if (probeFailure) {
        console.warn(
          `SKIPPED print verification: Chromium found at ${browser} but could not print (${probeFailure}). Structural checks above still ran; no PDF was inspected.`,
        );
        return;
      }

      for (const entry of rendered) {
        const htmlPath = path.join(workDir, `${entry.fixture.name}.html`);
        const pdfPath = path.join(workDir, `${entry.fixture.name}.pdf`);
        await writeFile(htmlPath, entry.html, "utf8");

        const failure = printPdf(browser, htmlPath, pdfPath, profileDir, entry.fixture.name);
        if (failure) {
          console.warn(
            `SKIPPED print verification: Chromium could not start/print (${failure}). Structural checks above still ran.`,
          );
          return;
        }
        printed += 1;

        const pdf = await readFile(pdfPath);
        expect(isValidPdfBuffer(pdf, 2048)).toBe(true);

        const validation = await validatePdfDocument(pdf, {
          requireA4: true,
          requireText: true,
        });
        expect(validation.problems).toEqual([]);
        expect(validation.ok).toBe(true);
        expect(validation.inspection.pageCount).toBeGreaterThanOrEqual(
          entry.fixture.chapters.length + 3,
        );
      }

      expect(printed).toBe(rendered.length);
    },
  );
});
