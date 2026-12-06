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
  /**
   * Explicit decision from the publication brief. When present it wins over
   * title/niche keyword matching, so a book's format is decided once (by the
   * brief) instead of being re-guessed by each stage.
   */
  allowsCode?: boolean | null;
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
  /** Unfenced payloads/commands/config dumps removed, included in removedBlocks. */
  removedUnfenced?: number;
}

/** Formats that intentionally teach programming. */
const CODE_FIRST_FORMAT =
  /\b(programming\s+(tutorial|guide|handbook|course|workbook)|developer\s+(guide|handbook|manual|reference)|code\s+(tutorial|course|handbook|cookbook)|coding\s+(tutorial|course|guide|handbook)|technical\s+(manual|reference)|api\s+reference|source[\s-]code\s+guide|scripting\s+(guide|handbook|cookbook)|python\s+(tutorial|handbook|cookbook|programming)|javascript\s+(tutorial|handbook|guide|programming)|typescript\s+(handbook|guide)|sql\s+(tutorial|cookbook|handbook)|html\s*(?:&|and)\s*css|hands[\s-]on\s+(coding|programming))\b/i;

/** Topics that explicitly ask the reader to write code. */
const CODE_TEACHING_INTENT =
  /\b(learn(?:ing)?\s+to\s+(?:code|program)|(?:write|build)\s+(?:your\s+)?(?:first\s+)?(?:program|script|function|component)|programming\s+in\s+(?:python|javascript|typescript|go|rust|java|c\+\+))\b/i;

export function publicationAllowsCode(intent: PublicationIntent): boolean {
  if (typeof intent.allowsCode === "boolean") return intent.allowsCode;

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

export type UnfencedCodeKind = "json_payload" | "shell_commands" | "config_dump" | "markup";

export interface UnfencedCodeFinding {
  kind: UnfencedCodeKind;
  code: string;
  start: number;
  end: number;
  /** A short, safe sample used for diagnostics (never the whole dump). */
  excerpt: string;
}

const SHELL_COMMAND =
  /^(?:\$|>)\s*\S|^(?:sudo\s+)?(?:npm|npx|pnpm|yarn|pip3?|python3?|node|git|docker|kubectl|curl|wget|ssh|scp|apt-get|brew|make|cargo|go|aws|gcloud|az|psql|mysql|redis-cli|openssl|export|chmod|mkdir|cd)\s+[-\w./~]/i;

const ENV_LINE = /^[A-Z][A-Z0-9_]{1,}={1}\S*\s*$/;
const KEY_VALUE_LINE = /^[A-Za-z][\w.-]{0,40}\s*[:=]\s*\S.*$/;
const MARKUP_LINE = /<\/?[a-z][\w-]*(?:\s+[^<>]*)?>/i;
const CSS_RULE = /(?:^|\n)\s*[.#]?[\w\-\[\]=.:#>\s,]+\{[^}]*:[^}]*;[^}]*\}/;

function fenceRanges(markdown: string): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  const pattern = /```[\s\S]*?```/g;
  let match = pattern.exec(markdown);
  while (match) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
    match = pattern.exec(markdown);
  }
  return ranges;
}

function insideAny(index: number, ranges: { start: number; end: number }[]): boolean {
  return ranges.some((range) => index >= range.start && index < range.end);
}

function classifyBlock(block: string): UnfencedCodeKind | null {
  const trimmed = block.trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\r?\n/).map((line) => line.trimEnd());
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  if (nonEmpty.length === 0) return null;

  // 1. Raw JSON / API payloads, single line or pretty printed.
  const looksJsonEnvelope =
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"));
  const jsonPairs = (trimmed.match(/"[\w .-]{1,40}"\s*:/g) ?? []).length;
  if (looksJsonEnvelope && jsonPairs >= 2) return "json_payload";
  const jsonLines = nonEmpty.filter((line) => /^"?[\w .-]+"?\s*:\s*.+,?$/.test(line));
  if (jsonLines.length >= 3 && nonEmpty.length >= 4 && /[{}[\]]/.test(trimmed)) {
    return "json_payload";
  }

  // 2. Shell transcripts: two or more command lines.
  const commandLines = nonEmpty.filter((line) => SHELL_COMMAND.test(line.trim()));
  if (commandLines.length >= 2) return "shell_commands";
  if (nonEmpty.length >= 3 && commandLines.length / nonEmpty.length >= 0.6) {
    return "shell_commands";
  }

  // 3. Configuration dumps (env files, YAML/INI clusters).
  const envLines = nonEmpty.filter((line) => ENV_LINE.test(line.trim()));
  if (envLines.length >= 2) return "config_dump";
  const kvLines = nonEmpty.filter((line) => KEY_VALUE_LINE.test(line.trim()) && !/[.!?]$/.test(line.trim()));
  if (kvLines.length >= 3 && nonEmpty.length >= 3) return "config_dump";

  // 4. Markup and stylesheet dumps.
  const markupLines = nonEmpty.filter((line) => MARKUP_LINE.test(line.trim()));
  if (markupLines.length >= 2 && /<\/[a-z][\w-]*>/i.test(trimmed)) return "markup";
  if (CSS_RULE.test(trimmed) && (trimmed.match(/;/g) ?? []).length >= 2) return "markup";

  // 5. Indented source lines (a markdown code block without a fence).
  const indented = lines.filter((line) => /^(?: {4}|\t)\S/.test(line));
  if (indented.length >= 2 && looksLikeProgrammingCode(indented.join("\n"))) {
    return "markup";
  }

  return null;
}

/**
 * Finds code that is presented without a triple-backtick fence: JSON payloads,
 * shell transcripts, configuration dumps and markup/stylesheets.
 *
 * Ordinary prose about APIs, HTML, CSS or JavaScript is left alone: a single
 * tag mention, a lone `color: red;` or the word "configuration" is not a
 * payload. The detectors require multi-line structure.
 */
export function findUnfencedCode(markdown: string): UnfencedCodeFinding[] {
  const input = markdown ?? "";
  const fences = fenceRanges(input);
  const findings: UnfencedCodeFinding[] = [];

  // Paragraph blocks are split manually so each span carries exact offsets and
  // never loses its first character to a blank-line separator.
  const paragraphs: { start: number; text: string }[] = [];
  let offset = 0;
  let currentStart = -1;
  let currentLines: string[] = [];
  const flush = () => {
    if (currentStart >= 0 && currentLines.length > 0) {
      paragraphs.push({ start: currentStart, text: currentLines.join("\n") });
    }
    currentStart = -1;
    currentLines = [];
  };
  for (const line of input.split("\n")) {
    const lineStart = offset;
    offset += line.length + 1;
    if (line.trim() === "") {
      flush();
      continue;
    }
    if (currentStart < 0) currentStart = lineStart;
    currentLines.push(line);
  }
  flush();

  for (const paragraph of paragraphs) {
    if (insideAny(paragraph.start, fences)) continue;
    const kind = classifyBlock(paragraph.text);
    if (!kind) continue;
    findings.push({
      kind,
      code: paragraph.text,
      start: paragraph.start,
      end: paragraph.start + paragraph.text.length,
      excerpt: paragraph.text.replace(/\s+/g, " ").trim().slice(0, 120),
    });
  }
  return findings;
}

/** Fenced and unfenced code, in document order. */
export function findAllCode(
  markdown: string,
): { start: number; end: number; kind: "fence" | UnfencedCodeKind; code: string; excerpt: string }[] {
  const fenced = findCodeBlocks(markdown).map((finding) => ({
    start: finding.start,
    end: finding.end,
    kind: "fence" as const,
    code: finding.code,
    excerpt: finding.code.replace(/\s+/g, " ").trim().slice(0, 120),
  }));
  const unfenced = findUnfencedCode(markdown).map((finding) => ({
    start: finding.start,
    end: finding.end,
    kind: finding.kind,
    code: finding.code,
    excerpt: finding.excerpt,
  }));
  return [...fenced, ...unfenced].sort((a, b) => a.start - b.start);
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
  const spans = findAllCode(input);

  let output = input;
  let cursor = 0;
  if (spans.length > 0) {
    output = "";
  }
  let removedUnfenced = 0;
  for (const finding of spans) {
    output += input.slice(cursor, finding.start);
    if (finding.kind !== "fence") removedUnfenced += 1;
    const commentary = extractCommentary(finding.code);
    if (commentary.length > 0) {
      output += `\n\n${commentary.map((line) => `- ${line}`).join("\n")}\n\n`;
    } else {
      // Drop a lead-in sentence that only existed to announce the snippet.
      output = output.replace(/(?:^|\n)([^\n]{0,200}?:)\s*$/, "\n");
    }
    cursor = finding.end;
  }
  if (spans.length > 0) {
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
    removedBlocks: spans.length,
    removedInlineSpans,
    removedUnfenced,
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
    | "unfenced_code"
    | "empty_chapter"
    | "generation_instructions"
    | "unresolved_placeholder"
    | "repeated_paragraph"
    | "repeated_chapter"
    | "topic_drift";
  chapterIndex?: number;
  chapterTitle?: string;
  message: string;
  /** Short sample of the offending text, for operator diagnostics. */
  excerpt?: string;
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

    if (!allowCode) {
      const fences = findCodeBlocks(markdown);
      if (fences.length > 0) {
        issues.push({
          level: "critical",
          code: "unrequested_code",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} ("${chapter.title}") contains fenced source code in a publication that does not request it.`,
          excerpt: fences[0].code.replace(/\s+/g, " ").trim().slice(0, 80),
        });
      }
      const unfenced = findUnfencedCode(markdown);
      if (unfenced.length > 0) {
        const kinds = [...new Set(unfenced.map((finding) => finding.kind))];
        issues.push({
          level: "critical",
          code: "unfenced_code",
          chapterIndex: chapter.chapterIndex,
          message: `Chapter ${chapter.chapterIndex} ("${chapter.title}") contains ${kinds.join(
            ", ",
          )} presented without a code fence in a publication that does not request code.`,
          excerpt: unfenced[0].excerpt,
        });
      }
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
