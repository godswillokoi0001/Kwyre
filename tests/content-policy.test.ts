import { describe, expect, it } from "vitest";
import {
  auditManuscript,
  enforceEditorialContent,
  findCodeBlocks,
  publicationAllowsCode,
  repairEditorialCode,
} from "@/lib/ebooks/contentPolicy";
import { buildPublicationBrief, briefToPrompt } from "@/lib/ebooks/publicationBrief";
import { renderEbookHtml } from "@/lib/pdf/ebookTemplate";
import type { EbookChapter } from "@/lib/types";

const NON_CODE_INTENT = {
  title: "Stop Trapping Readers",
  subtitle: "A practical guide to accessible digital publishing",
  niche: "digital accessibility",
  targetBuyer: "Editors and publishers new to accessibility",
  corePromise: "Publish content every reader can use",
};

const PROGRAMMING_INTENT = {
  title: "JavaScript Tutorial for Beginners",
  subtitle: "Learn to program in the browser",
  niche: "programming in JavaScript",
  targetBuyer: "People who want to learn to code",
  corePromise: "Write your first program",
};

const LEAKED_SNIPPET = [
  "## Make the fix stick",
  "",
  "Here is how the tracking tag was shipped:",
  "",
  "```javascript",
  "// The old script recorded each click before the redirect fired",
  "// Keep the tag under four seconds so page speed is not affected",
  "const tag = document.createElement(\"script\");",
  "tag.src = \"/track.js\";",
  "document.head.appendChild(tag);",
  "```",
  "",
  "The fix was to remove the tag entirely.",
].join("\n");

describe("publication code policy", () => {
  it("keeps code out of a non-programming publication", () => {
    expect(publicationAllowsCode(NON_CODE_INTENT)).toBe(false);
    const findings = findCodeBlocks(LEAKED_SNIPPET);
    expect(findings).toHaveLength(1);
    expect(findings[0].language).toBe("javascript");
  });

  it("allows code only when the publication explicitly teaches programming", () => {
    expect(publicationAllowsCode(PROGRAMMING_INTENT)).toBe(true);
    const kept = enforceEditorialContent(LEAKED_SNIPPET, PROGRAMMING_INTENT);
    expect(kept.removedBlocks).toBe(0);
    expect(kept.markdown).toContain("document.createElement");
  });

  it("does not treat a technology named in prose as code", () => {
    const prose =
      "Accessible HTML and CSS are the foundation. Screen readers read the JavaScript only when it is announced correctly.";
    expect(findCodeBlocks(prose)).toHaveLength(0);
    expect(repairEditorialCode(prose).markdown).toBe(prose);
  });

  it("repairs leaked code into prose and keeps the section's meaning", () => {
    const repaired = repairEditorialCode(LEAKED_SNIPPET);
    expect(repaired.removedBlocks).toBe(1);
    expect(repaired.markdown).not.toContain("document.createElement");
    expect(repaired.markdown).not.toContain("```");
    // Author commentary survives as reader-facing prose.
    expect(repaired.markdown).toContain("recorded each click before the redirect fired");
    expect(repaired.markdown).toContain("Keep the tag under four seconds");
    // Surrounding sections are intact.
    expect(repaired.markdown).toContain("## Make the fix stick");
    expect(repaired.markdown).toContain("The fix was to remove the tag entirely.");
  });

  it("removes a dangling lead-in when the snippet has nothing to say", () => {
    const markdown = [
      "## Setup",
      "",
      "Paste this into your theme:",
      "",
      "```js",
      "var a = 1;",
      "a++;",
      "```",
      "",
      "Done.",
    ].join("\n");
    const repaired = repairEditorialCode(markdown);
    expect(repaired.markdown).not.toContain("Paste this into your theme:");
    expect(repaired.markdown).not.toContain("var a = 1");
    expect(repaired.markdown).toContain("Done.");
  });

  it("leaves structured visual and message-template fences alone", () => {
    const markdown = [
      "Intro.",
      "",
      "```visual",
      '{"kind":"bar_chart","title":"Weekly","unit":"%","series":[{"label":"W1","value":10},{"label":"W2","value":20}]}',
      "```",
      "",
      "```email",
      "Subject: Your access audit",
      "",
      "Hi {{first_name}}, here is your report.",
      "```",
    ].join("\n");
    expect(findCodeBlocks(markdown)).toHaveLength(0);
    expect(repairEditorialCode(markdown).markdown).toBe(markdown);
  });

  it("strips inline programming syntax from a non-technical chapter", () => {
    const repaired = repairEditorialCode("Call `document.querySelector()` after load.");
    expect(repaired.markdown).toBe("Call document.querySelector() after load.");
    expect(repaired.removedInlineSpans).toBe(1);
  });
});

describe("manuscript integrity gate", () => {
  const chapter = (chapterIndex: number, contentMarkdown: string) => ({
    chapterIndex,
    title: `Chapter ${chapterIndex}`,
    contentMarkdown,
  });

  it("flags unrequested code, empty chapters, leaked prompts and placeholders", () => {
    const issues = auditManuscript(
      [
        chapter(1, LEAKED_SNIPPET.padEnd(200, " ")),
        chapter(2, "As an AI language model, I cannot write this chapter."),
        chapter(3, `Write the chapter now and return markdown only. ${"[INSERT OFFER]".padEnd(160, ".")}`),
        chapter(4, "short"),
      ],
      NON_CODE_INTENT,
    );
    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain("unrequested_code");
    expect(codes).toContain("generation_instructions");
    expect(codes).toContain("unresolved_placeholder");
    expect(codes).toContain("empty_chapter");
  });

  it("does not flag code in a publication that requests it", () => {
    const issues = auditManuscript([chapter(1, LEAKED_SNIPPET.padEnd(200, " "))], PROGRAMMING_INTENT);
    expect(issues.some((issue) => issue.code === "unrequested_code")).toBe(false);
  });

  it("warns about a long paragraph repeated across chapters", () => {
    const paragraph =
      "A predictable publishing routine removes the guesswork from every release because each step has one owner, one deadline and one definition of done that the whole team can check.";
    const issues = auditManuscript(
      [chapter(1, `${paragraph}\n\nMore text.`.padEnd(200, " ")), chapter(2, `${paragraph}\n\nOther text.`.padEnd(200, " "))],
      NON_CODE_INTENT,
    );
    const repeated = issues.find((issue) => issue.code === "repeated_paragraph");
    expect(repeated?.level).toBe("warning");
  });
});

describe("print render never leaks code", () => {
  const makeChapter = (contentMarkdown: string): EbookChapter => ({
    id: "c1",
    projectId: "p1",
    chapterIndex: 1,
    title: "Make the fix stick",
    summary: "A short chapter about accessibility fixes.",
    contentMarkdown,
    keyTakeaways: ["Remove the tracking tag."],
    actionChecklist: ["Audit each page"],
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
    status: "done",
    updatedAt: "2026-12-06T00:00:00.000Z",
  });

  it("drops a code fence from a non-technical book at render time", () => {
    const html = renderEbookHtml({
      title: NON_CODE_INTENT.title,
      subtitle: NON_CODE_INTENT.subtitle,
      niche: NON_CODE_INTENT.niche,
      targetBuyer: NON_CODE_INTENT.targetBuyer,
      theme: "editorial_serif",
      chapters: [makeChapter(LEAKED_SNIPPET)],
    });

    expect(html).not.toContain("document.createElement");
    expect(html).not.toContain("<pre><code>");
    expect(html).toContain("recorded each click before the redirect fired");
    expect(html).toContain("The fix was to remove the tag entirely.");
  });

  it("keeps an intentional code example in a programming book", () => {
    const html = renderEbookHtml({
      title: PROGRAMMING_INTENT.title,
      subtitle: PROGRAMMING_INTENT.subtitle,
      niche: PROGRAMMING_INTENT.niche,
      targetBuyer: PROGRAMMING_INTENT.targetBuyer,
      theme: "modern_minimal",
      chapters: [makeChapter(LEAKED_SNIPPET)],
    });

    expect(html).toContain("<pre><code>");
    expect(html).toContain("document.createElement");
  });
});

describe("publication brief", () => {
  it("states the subject, audience and code policy as one source of truth", () => {
    const brief = buildPublicationBrief(NON_CODE_INTENT);
    expect(brief.subject).toBe("digital accessibility");
    expect(brief.allowsCode).toBe(false);
    expect(brief.mustNotIntroduce.join(" ")).toMatch(/source code/i);

    const prompt = briefToPrompt(brief);
    expect(prompt).toContain("PUBLICATION BRIEF");
    expect(prompt).toContain("Code policy: NO code blocks");
  });
});
