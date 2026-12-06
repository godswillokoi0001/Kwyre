/**
 * Editorial content policy.
 *
 * Kwyre produces reader-facing publications, not programming documentation. A
 * publication may *discuss* technology; that does not make it a place for
 * source code, JSON dumps, shell commands or API payloads. This module decides
 * whether code is intentional for a publication, detects leaked code, and
 * repairs it into plain prose while preserving the section's meaning.
 */

export interface PublicationIntent {
  title?: string | null;
  subtitle?: string | null;
  niche?: string | null;
  targetBuyer?: string | null;
  corePromise?: string | null;
  /** Optional explicit format/genre (e.g. "programming tutorial"). */
  genre?: string | null;
}

export interface CodeBlockFinding {
  language: string;
  code: string;
  start: number;
  end: number;
}

export interface EditorialRepairResult {
  markdown: string;
  removedBlocks: number;
  removedInlineSpans: number;
}

/** Formats that intentionally teach programming. */
const CODE_FIRST_FORMAT =
  /\b(programming\s+(tutorial|guide|handbook|course|workbook)|developer\s+(guide|handbook|manual|reference)|code\s+(tutorial|course|handbook|cookbook)|coding\s+(tutorial|course|guide|handbook)|technical\s+(manual|reference)|api\s+reference|source[\s-]code\s+guide|scripting\s+(guide|handbook|cookbook)|python\s+(tutorial|handbook|cookbook|programming)|javascript\s+(tutorial|handbook|guide|programming)|typescript\s+(handbook|guide)|sql\s+(tutorial|cookbook|handbook)|html\s*(?:&|and)\s*css|hands[\s-]on\s+(coding|programming))\b/i;

/** Topics that explicitly ask the reader to write code. */
const CODE_TEACHING_INTENT =
  /\b(learn(?:ing)?\s+to\s+(?:code|program)|(?:write|build)\s+(?:your\s+)?(?:first\s+)?(?:program|script|function|component)|programming\s+in\s+(?:python|javascript|typescript|go|rust|java|c\+\+))\b/i;

export function publicationAllowsCode(intent: PublicationIntent): boolean {
  const haystack = [
    intent.title,
    intent.subtitle,
    intent.niche,
    intent.targetBuyer,
    intent.corePromise,
    intent.genre,
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");

  if (!haystack.trim()) return false;
  return CODE_FIRST_FORMAT.test(haystack) || CODE_TEACHING_INTENT.test(haystack);
}

/** Fence languages that are structural/editorial rather than code. */
const STRUCTURED_FENCE_LANGS = new Set([
  "visual",
  "chart",
  "diagram",
  "data",
  "json-visual",
  "template",
  "email",
  "message",
  "text",
  "plaintext",
  "plain",
  "markdown",
  "md",
]);

const PROGRAMMING_FENCE_LANGS = new Set([
  "js",
  "javascript",
  "mjs",
  "cjs",
  "ts",
  "typescript",
  "jsx",
  "tsx",
  "py",
  "python",
  "java",
  "c",
  "h",
  "cpp",
  "c++",
  "cs",
  "csharp",
  "go",
  "golang",
  "rs",
  "rust",
  "rb",
  "ruby",
  "php",
  "swift",
  "kt",
  "kotlin",
  "scala",
  "sql",
  "bash",
  "sh",
  "shell",
  "zsh",
  "fish",
  "powershell",
  "ps1",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "json",
  "yaml",
  "yml",
  "xml",
  "toml",
  "ini",
  "env",
  "dockerfile",
  "makefile",
  "graphql",
  "gql",
  "http",
  "curl",
  "regex",
  "diff",
  "patch",
  "snippet",
]);

const CODE_SIGNALS: RegExp[] = [
  /(^|\n)\s*(?:import|export|require|from)\s+[\w{*"']/,
  /(^|\n)\s*(?:const|let|var|function|class|def|async|await|return|public|private|static|new)\s+[\w({[]/,
  /=>|\+\+|===|!==/,
  /\b(?:console|log)\.\w+\(/,
  /\b(?:document|window|process|module|exports)\.\w+/,
  /<\/?[a-z][\w-]*(?:\s+[^<>]*)?\/?>/i,
  /\.[a-zA-Z-]+\s*\{[^}]*:[^}]*;/,
  /\bSELECT\b[\s\S]{0,300}?\bFROM\b/i,
  /\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE)\b/i,
  /(^|\n)\s*(?:\$|#|>|PS>)\s+\w+/,
  /\b(?:npm|npx|pnpm|yarn|pip|pip3|apt-get|brew|git|docker|curl|wget|node)\s+[-\w]/,
  /"[^"\n]{2,}"\s*:\s*(?:"|'|\d|true|false|null|\[|\{)/,
  /;\s*$/m,
  /^\s*[})\]]\s*;?\s*$/m,
];

/**
 * Distinguishes "presenting code" from "talking about a technology". Two or
 * more independent syntax signals, or one unmistakable multi-line construct,
 * are required before a block is treated as code.
 */
export function looksLikeProgrammingCode(code: string): boolean {
  const body = (code ?? "").trim();
  if (body.length < 12) return false;
  if (/^\s*\{[\s\S]*\}\s*$/.test(body) && /"[^"\n]+"\s*:/.test(body)) return true;
  let signals = 0;
  for (const pattern of CODE_SIGNALS) {
    if (pattern.test(body)) {
      signals += 1;
      if (signals >= 2) return true;
    }
  }
  return false;
}

function isProgrammingFence(language: string, code: string): boolean {
  const lang = (language ?? "").toLowerCase().trim();
  if (STRUCTURED_FENCE_LANGS.has(lang)) return false;
  if (PROGRAMMING_FENCE_LANGS.has(lang)) return true;
  return looksLikeProgrammingCode(code);
}

const FENCE_PATTERN = /```([A-Za-z0-9_+#.-]*)[^\n]*\n([\s\S]*?)```/g;

export function findCodeBlocks(markdown: string): CodeBlockFinding[] {
  const findings: CodeBlockFinding[] = [];
  const input = markdown ?? "";
  FENCE_PATTERN.lastIndex = 0;
  let match = FENCE_PATTERN.exec(input);
  while (match) {
    const language = match[1] ?? "";
    const code = match[2] ?? "";
    if (isProgrammingFence(language, code)) {
      findings.push({
        language,
        code,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    match = FENCE_PATTERN.exec(input);
  }
  return findings;
}

/** Inline `` `span` `` values that are syntax rather than a product name. */
function looksLikeInlineCode(span: string): boolean {
  const clean = span.trim();
  if (clean.length < 3) return false;
  return /[(){}=;<>]|=>|\b(?:function|const|let|var|import|return)\b/i.test(clean);
}

/**
 * Turns leaked code into reader-friendly prose.
 *
 * Commentary inside the snippet (the author's own intent) becomes plain
 * sentences; when a snippet carries no commentary it is removed together with
 * a dangling `…:` lead-in so the surrounding paragraph still reads correctly.
 */
export function repairEditorialCode(markdown: string): EditorialRepairResult {
  const input = markdown ?? "";
  const findings = findCodeBlocks(input);

  let output = input;
  let cursor = 0;
  if (findings.length > 0) {
    output = "";
  }
  for (const finding of findings) {
    output += input.slice(cursor, finding.start);
    const commentary = extractCommentary(finding.code);
    if (commentary.length > 0) {
      output += `\n\n${commentary.map((line) => `- ${line}`).join("\n")}\n\n`;
    } else {
      // Drop a lead-in sentence that only existed to announce the snippet.
      output = output.replace(/(?:^|\n)([^\n]{0,200}?:)\s*$/, "\n");
    }
    cursor = finding.end;
  }
  if (findings.length > 0) {
    output += input.slice(cursor);
  }

  let removedInlineSpans = 0;
  output = output.replace(/`([^`\n]{1,160})`/g, (match, span: string) => {
    if (!looksLikeInlineCode(span)) return match;
    removedInlineSpans += 1;
    return span.trim();
  });

  return {
    markdown: output.replace(/\n{3,}/g, "\n\n").trim(),
    removedBlocks: findings.length,
    removedInlineSpans,
  };
}

function extractCommentary(code: string): string[] {
  const lines = (code ?? "").split(/\r?\n/);
  const notes: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const comment = line.match(/^(?:\/\/+|#+|--+|;+|\/\*+|\*+|<!--)\s*(.+?)(?:\*\/|-->)?$/);
    if (!comment) continue;
    const text = comment[1]
      .replace(/[*_`#]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length < 12) continue;
    if (/^(?:TODO|FIXME|eslint|@ts-|prettier)/i.test(text)) continue;
    if (!/[a-z]/i.test(text)) continue;
    notes.push(text);
    if (notes.length >= 3) break;
  }
  return notes;
}

/** Applies the policy to one chapter's markdown. */
export function enforceEditorialContent(
  markdown: string,
  intent: PublicationIntent,
): EditorialRepairResult {
  if (publicationAllowsCode(intent)) {
    return { markdown: markdown ?? "", removedBlocks: 0, removedInlineSpans: 0 };
  }
  return repairEditorialCode(markdown);
}

export interface ManuscriptIssue {
  level: "critical" | "warning";
  code:
    | "unrequested_code"
    | "empty_chapter"
    | "generation_instructions"
    | "unresolved_placeholder"
    | "repeated_paragraph"
    | "repeated_chapter";
  chapterIndex?: number;
  message: string;
}

const GENERATION_INSTRUCTION_PATTERNS: RegExp[] = [
  /\bas an ai(?: language)? model\b/i,
  /\b(?:system|user)\s+prompt\b/i,
  /\breturn (?:valid )?(?:json|markdown) only\b/i,
  /\bwrite the chapter now\b/i,
  /\byou are a (?:senior|ruthless|skilled)\b/i,
  /\bHARD RULES\b/,
];

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[INSERT\b/i,
  /\[YOUR\s+[A-Z][A-Z ]{2,}\]/,
  /\bLorem ipsum\b/i,
  /\bTODO:|\bTBD\b/,
];

function paragraphKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Final manuscript gate: catches the failures that survive generation —
 * empty chapters, leaked prompts, unfinished placeholders, duplicated prose and
 * code that does not belong in a reader-facing publication.
 */
export function auditManuscript(
  chapters: { chapterIndex: number; title: string; contentMarkdown: string }[],
  intent: PublicationIntent,
): ManuscriptIssue[] {
  const issues: ManuscriptIssue[] = [];
  const allowCode = publicationAllowsCode(intent);
  const seenParagraphs = new Map<string, number>();
  const seenTitles = new Map<string, number>();

  for (const chapter of chapters) {
    const markdown = chapter.contentMarkdown ?? "";

    if (markdown.replace(/```[\s\S]*?```/g, "").trim().length < 120) {
      issues.push({
        level: "critical",
        code: "empty_chapter",
        chapterIndex: chapter.chapterIndex,
        message: `Chapter ${chapter.chapterIndex} ("${chapter.title}") has no substantial body text.`,
      });
    }

    if (!allowCode && findCodeBlocks(markdown).length > 0) {
      issues.push({
        level: "critical",
        code: "unrequested_code",
        chapterIndex: chapter.chapterIndex,
        message: `Chapter ${chapter.chapterIndex} contains source code in a publication that does not request it.`,
      });
    }

    for (const pattern of GENERATION_INSTRUCTION_PATTERNS) {
      if (pattern.test(markdown)) {
        issues.push({
          level: "critical",
          code: "generation_instructions",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} leaked internal generation instructions into the manuscript.`,
        });
        break;
      }
    }

    for (const pattern of PLACEHOLDER_PATTERNS) {
      if (pattern.test(markdown)) {
        issues.push({
          level: "critical",
          code: "unresolved_placeholder",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} still contains an unresolved placeholder.`,
        });
        break;
      }
    }

    for (const paragraph of markdown.split(/\n{2,}/)) {
      const clean = paragraph.replace(/^#+\s*/, "").trim();
      if (clean.length < 160) continue;
      const key = paragraphKey(clean).slice(0, 220);
      if (!key) continue;
      const existing = seenParagraphs.get(key);
      if (existing !== undefined && existing !== chapter.chapterIndex) {
        issues.push({
          level: "warning",
          code: "repeated_paragraph",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} repeats a long paragraph from Chapter ${existing}.`,
        });
      } else if (existing === undefined) {
        seenParagraphs.set(key, chapter.chapterIndex);
      }
    }

    const normalizedTitle = chapter.title.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
    if (normalizedTitle) {
      const seen = seenTitles.get(normalizedTitle);
      if (seen !== undefined) {
        issues.push({
          level: "warning",
          code: "repeated_chapter",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} repeats the title of Chapter ${seen}.`,
        });
      } else {
        seenTitles.set(normalizedTitle, chapter.chapterIndex);
      }
    }
  }

  return issues;
}

export function criticalIssues(issues: ManuscriptIssue[]): ManuscriptIssue[] {
  return issues.filter((issue) => issue.level === "critical");
}
