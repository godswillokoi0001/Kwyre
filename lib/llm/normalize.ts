import type { AiProviderId } from "@/lib/types";

/** Gemini ids retired by Google; a saved one silently upgrades instead of 404ing. */
const GOOGLE_UPGRADES: { pattern: RegExp; replacement: string }[] = [
  { pattern: /^gemini-2\.5-pro(?:-[\w.]+)?$/i, replacement: "gemini-3.8-flash" },
  { pattern: /^gemini-2\.5-flash(?:-[\w.]+)?$/i, replacement: "gemini-3.5-flash-lite" },
  { pattern: /^gemini-2\.0-flash(?:-[\w.]+)?$/i, replacement: "gemini-3.8-flash" },
  { pattern: /^gemini-2\.0-flash-lite(?:-[\w.]+)?$/i, replacement: "gemini-3.1-flash-lite" },
  { pattern: /^gemini-1\.\d+-\w+(?:-[\w.]+)?$/i, replacement: "gemini-3.1-flash-lite" },
  { pattern: /^gemini-pro(?:-[\w.]+)?$/i, replacement: "gemini-3.8-flash" },
];

const PROVIDER_UPGRADES: Partial<Record<AiProviderId, { pattern: RegExp; replacement: string }[]>> =
  {
    groq: [
      {
        pattern: /^(?:meta-llama\/)?llama-?3\.?3-?70b(?:-versatile|-instruct)?$/i,
        replacement: "openai/gpt-oss-120b",
      },
      {
        pattern: /^(?:meta-llama\/)?llama-?3\.?1-?8b(?:-instant|-instruct)?$/i,
        replacement: "openai/gpt-oss-20b",
      },
      { pattern: /^llama3-70b-8192$/i, replacement: "openai/gpt-oss-120b" },
      { pattern: /^llama3-8b-8192$/i, replacement: "openai/gpt-oss-20b" },
    ],
    cerebras: [
      { pattern: /^llama3?\.?1-70b$/i, replacement: "llama-3.3-70b" },
      { pattern: /^qwen-3-235b-a22b-instruct$/i, replacement: "qwen-3-32b" },
    ],
  };

export function isGemini3Model(modelId: string): boolean {
  return /^(?:models\/)?gemini-3(?:\.\d+)?-(?:flash|pro|flash-lite)/i.test((modelId ?? "").trim());
}

export function isDeprecatedModelId(modelId: string): boolean {
  const clean = (modelId ?? "").trim().replace(/^models\//i, "");
  if (!clean) return false;
  if (/^gemini-(?:1\.\d|2\.0)(?:-|$)/i.test(clean)) return true;
  if (/^gemini-2\.5-(?:pro|flash)(?:-(?:\d{3}|latest|exp[\w.]*))?$/i.test(clean)) return true;
  if (/^(?:bison|chat-bison|text-(?:bison|unicorn))$/i.test(clean)) return true;
  return /^(?:llama-?3\.?1-?8b-instant|llama-?3\.?3-?70b-versatile|llama3-70b-8192|llama3-8b-8192|mixtral-8x7b-32768)$/i.test(
    clean,
  );
}

/**
 * Maps retired ids onto the current curated allowlist. Media variants are left
 * untouched so a banned media entry can never be upgraded into a chat model.
 */
export function normalizeModelId(provider: AiProviderId | string, modelId: string): string {
  const clean = (modelId ?? "").trim();
  if (!clean) return "";

  if (provider === "google") {
    const stripped = clean.replace(/^models\//i, "");
    if (/(?:^|[-/])(?:image|imagen|tts|audio|live|embedding|vision)(?:[-/]|$)/i.test(stripped)) {
      return stripped;
    }
    for (const rule of GOOGLE_UPGRADES) {
      if (rule.pattern.test(stripped)) return rule.replacement;
    }
    return stripped;
  }

  for (const rule of PROVIDER_UPGRADES[provider as AiProviderId] ?? []) {
    if (rule.pattern.test(clean)) return rule.replacement;
  }
  return clean;
}

/** Removes reasoning channels/tags so only the visible answer survives. */
export function stripThinkTags(text: string): string {
  return (text ?? "")
    .replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?>/gi, "")
    .replace(/<think(?:ing)?\b[^>]*>[\s\S]*$/gi, "")
    .replace(/<\|channel\|>\s*analysis[\s\S]*?(?=<\|channel\|>\s*final|$)/gi, "")
    .replace(/<\|channel\|>\s*final/gi, "")
    .replace(/<\|[^|]*\|>/g, "")
    .trim();
}

/** Parses JSON even when the model wraps it in prose or a code fence. */
export function parseJsonLoose<T>(raw: string): T {
  const cleaned = stripThinkTags(raw)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  if (!cleaned) throw new Error("Model returned an empty JSON response.");

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const objectStart = cleaned.indexOf("{");
    const objectEnd = cleaned.lastIndexOf("}");
    if (objectStart >= 0 && objectEnd > objectStart) {
      try {
        return JSON.parse(cleaned.slice(objectStart, objectEnd + 1)) as T;
      } catch {
        /* continue */
      }
    }
    const arrayStart = cleaned.indexOf("[");
    const arrayEnd = cleaned.lastIndexOf("]");
    if (arrayStart >= 0 && arrayEnd > arrayStart) {
      try {
        return JSON.parse(cleaned.slice(arrayStart, arrayEnd + 1)) as T;
      } catch {
        /* continue */
      }
    }
    throw new Error("Model output was not valid JSON.");
  }
}
