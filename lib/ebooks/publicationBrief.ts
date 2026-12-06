import type { EbookOutline, EbookProject } from "@/lib/types";
import { publicationAllowsCode } from "./contentPolicy";

/**
 * A publication brief is the single source of truth every generation stage
 * reads: what the book is, who it is for, what it must cover, and what it must
 * never introduce. It is derived deterministically from the locked project and
 * outline so no stage can reinterpret the subject on its own.
 */
export interface PublicationBrief {
  title: string;
  subject: string;
  scope: string;
  audience: string;
  audienceLevel: string;
  purpose: string;
  outcome: string;
  format: string;
  voice: string;
  sections: string[];
  mustCover: string[];
  mustNotIntroduce: string[];
  allowsCode: boolean;
  depth: string;
}

export interface BriefSource {
  title?: string | null;
  subtitle?: string | null;
  niche?: string | null;
  selectedTopic?: string | null;
  targetBuyer?: string | null;
  corePromise?: string | null;
  outline?: EbookOutline | null;
}

const WORKBOOK_HINT = /\b(workbook|tracker|journal|planner|worksheet|checklist)\b/i;
const TECHNICAL_HINT = /\b(technical|engineering|architecture|api|systems? design)\b/i;

function pickFormat(source: BriefSource): string {
  const text = [source.title, source.subtitle, source.outline?.bonus]
    .filter(Boolean)
    .join(" ");
  if (WORKBOOK_HINT.test(text)) return "practical workbook with printable exercises";
  if (publicationAllowsCode(source)) return "technical guide with intentional code examples";
  if (TECHNICAL_HINT.test(text)) return "explanatory technical guide in plain language";
  return "practical nonfiction guide";
}

function audienceKnowledge(source: BriefSource): string {
  const buyer = (source.targetBuyer ?? source.outline?.target_buyer ?? "").toLowerCase();
  if (/\b(beginner|first[- ]time|new to|starting|no experience)\b/.test(buyer)) {
    return "Beginner: explain every term the first time it appears.";
  }
  if (/\b(expert|senior|advanced|specialist|engineer|practitioner)\b/.test(buyer)) {
    return "Experienced practitioner: skip fundamentals and go straight to decisions.";
  }
  return "Competent amateur: assumes general knowledge of the field, not specialist jargon.";
}

export function buildPublicationBrief(source: BriefSource): PublicationBrief {
  const outline = source.outline ?? null;
  const subject =
    source.selectedTopic?.trim() ||
    source.niche?.trim() ||
    outline?.title?.trim() ||
    source.title?.trim() ||
    "Untitled publication";
  const audience =
    source.targetBuyer?.trim() ||
    outline?.target_buyer?.trim() ||
    "A reader who already recognises the problem this publication solves";
  const outcome =
    source.corePromise?.trim() ||
    outline?.core_promise?.trim() ||
    "a concrete, repeatable result the reader can apply immediately";
  const allowsCode = publicationAllowsCode({
    title: outline?.title ?? source.title,
    subtitle: outline?.subtitle ?? source.subtitle,
    niche: subject,
    targetBuyer: audience,
    corePromise: outcome,
  });

  const sections = (outline?.chapters ?? [])
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((chapter) => `${chapter.index}. ${chapter.title}`);

  const mustCover = [
    `the concrete problem described in: ${subject}`,
    `the outcome promised to the reader: ${outcome}`,
    ...(outline?.chapters ?? [])
      .slice(0, 10)
      .map((chapter) => `${chapter.title}: ${chapter.summary}`),
  ];

  const mustNotIntroduce = [
    "unrelated industries, side businesses, or generic productivity advice",
    "material that does not support this publication's central promise",
  ];
  if (!allowsCode) {
    mustNotIntroduce.push(
      "source code, code fences, API payloads, JSON configuration, SQL, shell commands or developer implementation notes",
    );
  }

  return {
    title: outline?.title?.trim() || source.title?.trim() || subject,
    subject,
    scope: outline?.subtitle?.trim() || source.subtitle?.trim() || subject,
    audience,
    audienceLevel: audienceKnowledge(source),
    purpose: `Help ${audience} solve: ${subject}`,
    outcome,
    format: pickFormat(source),
    voice:
      "Direct, concrete, calm practitioner voice. Short paragraphs, specific examples, no marketing filler.",
    sections,
    mustCover,
    mustNotIntroduce,
    allowsCode,
    depth: allowsCode
      ? "Deep enough to implement: define interfaces, show intentional examples, explain trade-offs."
      : "Deep enough to act on: scenarios, worked examples and checklists in plain language — no code.",
  };
}

/** Prompt-ready rendering of the brief. */
export function briefToPrompt(brief: PublicationBrief): string {
  const lines = [
    `PUBLICATION BRIEF (source of truth — every section must serve it)`,
    `Title: ${brief.title}`,
    `Subject: ${brief.subject}`,
    `Scope: ${brief.scope}`,
    `Audience: ${brief.audience}`,
    `Audience level: ${brief.audienceLevel}`,
    `Purpose: ${brief.purpose}`,
    `Reader outcome: ${brief.outcome}`,
    `Format: ${brief.format}`,
    `Editorial voice: ${brief.voice}`,
    `Target depth: ${brief.depth}`,
    brief.sections.length > 0 ? `Planned sections:\n${brief.sections.map((s) => `- ${s}`).join("\n")}` : "",
    brief.mustNotIntroduce.length > 0
      ? `MUST NOT INTRODUCE:\n${brief.mustNotIntroduce.map((s) => `- ${s}`).join("\n")}`
      : "",
    brief.allowsCode
      ? "Code policy: code examples are permitted because this publication explicitly teaches programming."
      : "Code policy: NO code blocks, snippets, JSON payloads, commands or developer notes. Explain technical ideas in plain language.",
  ];
  return lines.filter(Boolean).join("\n");
}

export function briefForProject(project: EbookProject): PublicationBrief {
  return buildPublicationBrief({
    title: project.outline?.title,
    subtitle: project.outline?.subtitle,
    niche: project.nicheQuery,
    selectedTopic: project.selectedTopic,
    targetBuyer: project.targetBuyer,
    corePromise: project.corePromise,
    outline: project.outline,
  });
}
