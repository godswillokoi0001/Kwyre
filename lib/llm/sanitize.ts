/**
 * Gemini 3.x rejects the sampling/penalty knobs that older Gemini builds
 * accepted. Sending any of them makes the whole request fail, so every payload
 * passes through this sanitizer immediately before dispatch.
 */
export const GEMINI_FORBIDDEN_KEYS = [
  "temperature",
  "top_p",
  "topP",
  "top_k",
  "topK",
  "frequency_penalty",
  "frequencyPenalty",
  "presence_penalty",
  "presencePenalty",
  "candidate_count",
  "candidateCount",
  "thinkingBudget",
  "thinking_budget",
] as const;

const FORBIDDEN = new Set<string>(GEMINI_FORBIDDEN_KEYS);
const MINIMAL_THINKING = new Set(["minimal", "none", "off", "disabled", "zero"]);

function sanitizeNode(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitizeNode);
  if (!node || typeof node !== "object") return node;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (FORBIDDEN.has(key)) continue;

    if (key === "thinkingLevel") {
      const level = typeof value === "string" ? value.trim().toLowerCase() : "";
      out[key] = MINIMAL_THINKING.has(level) ? "LOW" : value;
      continue;
    }

    // Gemini expects camelCase; accept snake_case callers without leaking it.
    const normalizedKey =
      key === "thinking_config"
        ? "thinkingConfig"
        : key === "generation_config"
          ? "generationConfig"
          : key === "system_instruction"
            ? "systemInstruction"
            : key === "response_mime_type"
              ? "responseMimeType"
              : key === "max_output_tokens"
                ? "maxOutputTokens"
                : key;

    out[normalizedKey] = sanitizeNode(value);
  }
  return out;
}

/** Deep-clones a payload with every forbidden Gemini field removed. */
export function sanitizeGeminiPayload<T>(payload: T): T {
  return sanitizeNode(payload) as T;
}

export interface GeminiGenerationInput {
  maxOutputTokens?: number;
  json?: boolean;
  thinkingLevel?: "LOW" | "MEDIUM";
  responseSchema?: Record<string, unknown>;
}

/**
 * Builds a generationConfig containing only fields Gemini 3.x accepts. There
 * is deliberately no temperature/top_p/candidate_count path here at all.
 */
export function buildGeminiGenerationConfig(
  input: GeminiGenerationInput = {},
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  if (typeof input.maxOutputTokens === "number" && input.maxOutputTokens > 0) {
    config.maxOutputTokens = Math.round(input.maxOutputTokens);
  }
  if (input.json) config.responseMimeType = "application/json";
  if (input.json && input.responseSchema) config.responseSchema = input.responseSchema;
  config.thinkingConfig = { thinkingLevel: input.thinkingLevel ?? "LOW" };
  return sanitizeGeminiPayload(config);
}

/** Guard used by tests and callers who build payloads by hand. */
export function findForbiddenGeminiKeys(payload: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (FORBIDDEN.has(key)) found.push(key);
      walk(value);
    }
  };
  walk(payload);
  return Array.from(new Set(found));
}
