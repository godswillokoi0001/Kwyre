import type { AiProviderId } from "@/lib/types";
import { detectSafetyRefusal } from "@/lib/ebooks/topicGuard";
import { classifyFailure, GatewayProviderError } from "./errors";
import { stripThinkTags } from "./normalize";
import { buildGeminiGenerationConfig, sanitizeGeminiPayload } from "./sanitize";
import { getAiProviderMeta } from "./types";

export interface ProviderCallInput {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  accountId?: string | null;
  system?: string;
  prompt: string;
  json?: boolean;
  maxTokens?: number;
  thinkingLevel?: "LOW" | "MEDIUM";
  responseSchema?: Record<string, unknown>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ProviderCallResult {
  text: string;
  finishReason?: string;
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const until = Date.parse(raw);
  if (!Number.isNaN(until)) return Math.max(0, until - Date.now());
  return undefined;
}

function extractErrorMessage(parsed: unknown, raw: string, status: number): string {
  const body = parsed as Record<string, unknown> | null;
  const error = body?.error as Record<string, unknown> | undefined;
  if (error && typeof error.message === "string" && error.message) return error.message;
  if (typeof body?.message === "string" && body.message) return body.message;
  const errors = body?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const first = errors[0] as Record<string, unknown>;
    if (typeof first?.message === "string" && first.message) return first.message;
  }
  const cleaned = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return cleaned || `Provider returned HTTP ${status}.`;
}

async function requestJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ parsed: Record<string, unknown> | null; raw: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
    const raw = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      throw new GatewayProviderError(
        classifyFailure({
          status: res.status,
          message: extractErrorMessage(parsed, raw, res.status),
          retryAfterMs: parseRetryAfter(res),
        }),
      );
    }

    return { parsed, raw };
  } catch (error) {
    if (error instanceof GatewayProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new GatewayProviderError(
        classifyFailure({ status: 504, message: "Provider timed out after 12 seconds." }),
      );
    }
    throw new GatewayProviderError(
      classifyFailure({
        status: 0,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  } finally {
    clearTimeout(timer);
  }
}

function emptyResponseError(provider: string, detail: string): GatewayProviderError {
  return new GatewayProviderError(
    classifyFailure({
      status: 422,
      message: `${provider} returned no usable text (${detail}).`,
    }),
  );
}

async function callGoogle(input: ProviderCallInput, fetchImpl: typeof fetch): Promise<ProviderCallResult> {
  const meta = getAiProviderMeta("google");
  const url = `${meta.baseUrl}/models/${encodeURIComponent(
    input.model,
  )}:generateContent?key=${encodeURIComponent(input.apiKey)}`;

  const payload = sanitizeGeminiPayload({
    contents: [{ role: "user", parts: [{ text: input.prompt }] }],
    ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
    generationConfig: buildGeminiGenerationConfig({
      maxOutputTokens: input.maxTokens,
      json: input.json,
      thinkingLevel: input.thinkingLevel,
      responseSchema: input.responseSchema,
    }),
  });

  const { parsed } = await requestJson(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    input.timeoutMs ?? 12_000,
    fetchImpl,
  );

  const candidates = parsed?.candidates as
    | { content?: { parts?: { text?: unknown; thought?: unknown }[] }; finishReason?: string }[]
    | undefined;
  const parts = candidates?.[0]?.content?.parts ?? [];
  const finishReason = candidates?.[0]?.finishReason;
  const feedback = parsed?.promptFeedback as Record<string, unknown> | undefined;
  const blockReason = typeof feedback?.blockReason === "string" ? feedback.blockReason : undefined;

  const safetyCheck = detectSafetyRefusal({ finishReason, blockReason });
  if (safetyCheck.refused) {
    throw new GatewayProviderError({
      kind: "safety_refusal",
      status: 422,
      cooldownMs: null,
      quarantinesModel: false,
      retryable: true,
      message: `Gemini safety filter blocked this prompt (${finishReason ?? blockReason ?? "safety"}).`,
    });
  }

  const text = parts
    .filter((part) => part && part.thought !== true && typeof part.text === "string")
    .map((part) => String(part.text))
    .join("\n")
    .trim();

  if (!text) {
    throw emptyResponseError(
      "Gemini",
      String(finishReason ?? blockReason ?? "empty candidate"),
    );
  }
  return { text, finishReason };
}

async function callOpenAiCompatible(
  input: ProviderCallInput,
  fetchImpl: typeof fetch,
): Promise<ProviderCallResult> {
  const meta = getAiProviderMeta(input.provider);
  const messages: { role: string; content: string }[] = [];
  if (input.system) messages.push({ role: "system", content: input.system });
  messages.push({ role: "user", content: input.prompt });

  const body: Record<string, unknown> = {
    model: input.model,
    messages,
    max_tokens: input.maxTokens ?? 2_400,
  };
  // Cloudflare and NVIDIA are stricter about response_format; the prompt
  // already demands JSON there, so only the OpenAI-native hosts get it.
  if (input.json && (input.provider === "cerebras" || input.provider === "groq" || input.provider === "openrouter")) {
    body.response_format = { type: "json_object" };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${input.apiKey}`,
  };
  if (input.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://digital-product-suite.local";
    headers["X-Title"] = "Digital Product Suite";
  }

  const url = `${meta.baseUrl}/chat/completions`;
  let response: { parsed: Record<string, unknown> | null; raw: string };
  try {
    response = await requestJson(
      url,
      { method: "POST", headers, body: JSON.stringify(body) },
      input.timeoutMs ?? 12_000,
      fetchImpl,
    );
  } catch (error) {
    const format = body.response_format;
    if (
      !format ||
      !(error instanceof GatewayProviderError) ||
      error.classification.status !== 400
    ) throw error;
    const compatibleBody = { ...body };
    delete compatibleBody.response_format;
    response = await requestJson(
      url,
      { method: "POST", headers, body: JSON.stringify(compatibleBody) },
      input.timeoutMs ?? 12_000,
      fetchImpl,
    );
  }

  const choices = response.parsed?.choices as
    | { message?: { content?: unknown }; finish_reason?: string }[]
    | undefined;
  const finishReason = choices?.[0]?.finish_reason;
  const safetyCheck = detectSafetyRefusal({ finishReason });
  if (safetyCheck.refused) {
    throw new GatewayProviderError({
      kind: "safety_refusal",
      status: 422,
      cooldownMs: null,
      quarantinesModel: false,
      retryable: true,
      message: `${meta.label} content filter triggered (finish_reason=${finishReason}).`,
    });
  }

  const content = choices?.[0]?.message?.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text?: unknown }).text ?? "") : ""))
      .join("");
  }

  text = stripThinkTags(text);
  if (!text) {
    throw emptyResponseError(meta.label, String(finishReason ?? "empty content"));
  }
  return { text, finishReason };
}

async function callCloudflare(input: ProviderCallInput, fetchImpl: typeof fetch): Promise<ProviderCallResult> {
  const meta = getAiProviderMeta("cloudflare");
  const accountId = (input.accountId ?? "").trim();
  if (!accountId) {
    throw new GatewayProviderError(
      classifyFailure({
        status: 401,
        message: "Cloudflare Workers AI needs an Account ID alongside the API token.",
      }),
    );
  }

  const messages: { role: string; content: string }[] = [];
  if (input.system) messages.push({ role: "system", content: input.system });
  messages.push({ role: "user", content: input.prompt });

  const { parsed } = await requestJson(
    `${meta.baseUrl}/accounts/${encodeURIComponent(accountId)}/ai/run/${input.model}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({ messages, max_tokens: input.maxTokens ?? 2_400 }),
    },
    input.timeoutMs ?? 12_000,
    fetchImpl,
  );

  const result = parsed?.result as Record<string, unknown> | string | undefined;
  const text =
    typeof result === "string"
      ? result
      : typeof result?.response === "string"
        ? result.response
        : "";

  if (!text.trim()) throw emptyResponseError("Cloudflare Workers AI", "empty result");
  return {
    text: stripThinkTags(text),
    finishReason:
      typeof result === "object" &&
      result !== null &&
      typeof result.finish_reason === "string"
        ? result.finish_reason
        : undefined,
  };
}

export async function callProvider(input: ProviderCallInput): Promise<ProviderCallResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  if (input.provider === "google") return callGoogle(input, fetchImpl);
  if (input.provider === "cloudflare") return callCloudflare(input, fetchImpl);
  return callOpenAiCompatible(input, fetchImpl);
}
