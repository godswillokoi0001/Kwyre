import { describe, expect, it } from "vitest";
import {
  markdownToHtml,
  renderEbookHtml,
  sanitizeHref,
  sanitizeImageSrc,
} from "@/lib/pdf/ebookTemplate";
import { extractCitations, stripUnknownLinks } from "@/lib/citations";
import type { ThemeId } from "@/lib/types";

const SOURCE_URL = "https://www.reddit.com/r/smallbusiness/comments/abc/cash_flow/";

const CHAPTERS = [
  {
    chapterIndex: 1,
    title: "Set the 30-day cash buffer",
    summary: "Build the buffer before you touch pricing.",
    contentMarkdown: `## The first move

**Open a second account** and move 10% of every invoice the day it lands. Read the [cash flow thread](${SOURCE_URL}) before you set the number.

| Move | Why it works |
| --- | --- |
| Separate account | Removes the temptation to spend |
| 10% sweep | Builds the buffer automatically |

- [ ] Open the account
- [ ] Set the transfer rule

<script>alert("injected")</script>`,
    keyTakeaways: ["Separate the buffer from operating cash."],
    actionChecklist: ["Open the second account", "Set the 10% transfer rule"],
    citations: [{ label: "Cash flow thread", url: SOURCE_URL }],
  },
  {
    chapterIndex: 2,
    title: "Price for the gap",
    summary: "Turn the buffer into a pricing decision.",
    contentMarkdown: "Short chapter body with a [fabricated link](https://fake.example.org/nope).",
    keyTakeaways: [],
    actionChecklist: [],
    citations: [],
  },
];

const THEMES: ThemeId[] = ["editorial_serif", "modern_minimal", "bold_playbook"];

describe("print-grade ebook template", () => {
  for (const theme of THEMES) {
    it(`renders cover, TOC, chapters, tracker, sources and @page rules for ${theme}`, () => {
      const html = renderEbookHtml({
        title: "The Cash Flow Field Guide",
        subtitle: "A 14-day system for freelancers",
        targetBuyer: "Freelancers with late-paying clients",
        corePromise: "A predictable 30-day cash buffer",
        theme,
        coverImageUrl: "data:image/jpeg;base64,AAAA",
        chapters: CHAPTERS,
        generatedAt: "2026-12-01",
      });

      expect(html).toContain(`theme-${theme}`);
      expect(html).toContain("@page");
      expect(html).toContain("size: A4");
      expect(html).toContain("@bottom-right");
      expect(html).toContain("@top-left");
      expect(html).toContain("counter(page)");
      expect(html).toContain("counter(pages)");
      expect(html).toContain("break-inside: avoid");
      expect(html).toContain("page-break-before: always");

      expect(html).toContain("The Cash Flow Field Guide");
      expect(html).toContain("Contents");
      expect(html).toContain('href="#chapter-1"');
      expect(html).toContain('id="chapter-1"');
      expect(html).toContain("Set the 30-day cash buffer");
      expect(html).toContain("Key takeaways");
      expect(html).toContain("Action checklist");
      expect(html).toContain("14-Day Action Tracker");
      expect(html).toContain("Day 14");
      expect(html).toContain("References &amp; Further Reading");

      expect(html).toContain(`href="${SOURCE_URL}"`);
      expect(html).toContain("<table>");
      expect(html).toContain("<strong>Open a second account</strong>");
      expect(html).toContain("☐ Open the account");

      expect(html).toContain("cover-art");
      expect(html).toContain("chapter-opener");
      expect(html).toContain("chapter-lede");
      expect(html).toContain("chapter-end");
      expect(html).not.toContain("feature-typographic");
      expect(html).toContain("callout-grid");
      expect(html).toContain("tracker-grid");
      expect(html).toContain("source-list");
      expect(html).toContain("toc-summary");
      expect(html).toContain("min read");
    });
  }

  it("escapes raw HTML and strips links that were not in the verified research", () => {
    const sources = [{ title: "Cash flow thread", url: SOURCE_URL, summary: "Real thread." }];
    const sanitized = stripUnknownLinks(CHAPTERS[1].contentMarkdown, sources);

    expect(sanitized).not.toContain("https://fake.example.org/nope");
    expect(sanitized).toContain("fabricated link");
    expect(extractCitations(CHAPTERS[1].contentMarkdown, sources)).toEqual([]);
    expect(extractCitations(CHAPTERS[0].contentMarkdown, sources)).toHaveLength(1);

    const html = renderEbookHtml({
      title: "Safe Book",
      subtitle: "No injection",
      theme: "modern_minimal",
      chapters: [CHAPTERS[0], { ...CHAPTERS[1], contentMarkdown: sanitized }],
    });

    expect(html).not.toContain('<script>alert("injected")</script>');
    expect(html).toContain("&lt;script&gt;alert");
    expect(html).not.toContain('href="https://fake.example.org/nope"');
    expect(html).toContain("fabricated link");
  });

  it("strips raw SVG and renders a structured visual block as HTML/CSS", () => {
    const html = renderEbookHtml({
      title: "Visual Book",
      subtitle: "Charts and dividers",
      theme: "bold_playbook",
      chapters: [
        {
          ...CHAPTERS[0],
          featureCaption: "A wide editorial banner caption.",
          featureImageUrl: null,
          visualSvg:
            '<svg viewBox="0 0 680 220" xmlns="http://www.w3.org/2000/svg"><title>Flow</title><script>alert(1)</script><text x="20" y="80">Buffer first</text></svg>',
          contentMarkdown: `${CHAPTERS[0].contentMarkdown}

\`\`\`visual
{"kind":"bar_chart","title":"Weekly buffer","unit":"%","series":[{"label":"Week 1","value":10},{"label":"Week 2","value":25}]}
\`\`\`

<svg viewBox="0 0 10 10"><circle r="4" /></svg>`,
        },
      ],
    });

    // No raw vector art survives print, and legacy SVG is never rendered.
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("Buffer first");
    expect(html).not.toContain("class=\"framework\"");
    // Missing chapter image produces no giant empty box; only the single clean opener renders.
    expect(html).not.toContain("feature-typographic");
    // The structured JSON block becomes print-perfect HTML/CSS.
    expect(html).toContain('class="vb vb-bar_chart"');
    expect(html).toContain("Weekly buffer");
    expect(html).toContain("Week 1");
    expect(html).toContain('style="width:100%"');
  });

  it("adds the print toolbar with a working Save-as-PDF trigger", () => {
    const html = renderEbookHtml({
      title: "Preview Book",
      subtitle: "Preview",
      theme: "editorial_serif",
      chapters: CHAPTERS,
      preview: { badge: "Instant Browser Print", note: "No key needed." },
    });

    expect(html).toContain("dps-toolbar");
    expect(html).toContain("window.print()");
    expect(html).toContain("Instant Browser Print");
    expect(html).toContain(".dps-toolbar { display: none !important; }");
  });

  it("renders markdown lists, tables, and inline styles deterministically", () => {
    const html = markdownToHtml(
      "## Heading\n\n- one\n- two\n\n1. first\n2. second\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n> quote",
    );
    expect(html).toContain("<h3>Heading</h3>");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<ol><li>first</li><li>second</li></ol>");
    expect(html).toContain("<table>");
    expect(html).toContain("<blockquote>quote</blockquote>");
  });
});

describe("URL and image sanitizers", () => {
  it("allows only http(s) links", () => {
    expect(sanitizeHref("https://example.org/a")).toBe("https://example.org/a");
    expect(sanitizeHref("javascript:alert(1)")).toBe("");
    expect(sanitizeHref("data:text/html,<script>")).toBe("");
  });

  it("allows raster base64 images and remote https images while blocking svg+xml", () => {
    expect(sanitizeImageSrc("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe("");
    expect(sanitizeImageSrc("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(
      "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    );
    expect(sanitizeImageSrc("https://cdn.example.org/cover.jpg")).toBe(
      "https://cdn.example.org/cover.jpg",
    );
    expect(sanitizeImageSrc("javascript:alert(1)")).toBe("");
  });
});
