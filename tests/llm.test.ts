import { beforeEach, describe, expect, it } from "vitest";
import {
  buildGeminiGenerationConfig,
  findForbiddenGeminiKeys,
  sanitizeGeminiPayload,
} from "@/lib/llm/sanitize";
import {
  isDeprecatedModelId,
  isGemini3Model,
  normalizeModelId,
  parseJsonLoose,
  stripThinkTags,
} from "@/lib/llm/normalize";
import {
  BURST_COOLDOWN_MAX_MS,
  BURST_COOLDOWN_MIN_MS,
  DAILY_COOLDOWN_MS,
  classifyFailure,
} from "@/lib/llm/errors";
import {
  buildCandidateOrder,
  clearGatewayRuntimeState,
  getGatewayRuntimeState,
  LLMGateway,
  type GatewayKey,
} from "@/lib/llm/gateway";
import { GatewayUnavailableError } from "@/lib/llm/errors";

describe("Gemini 3.x payload sanitization", () => {
  it("strips every forbidden sampling and penalty field", () => {
    const payload = {
      contents: [{ role: "user", parts: [{ text: "hello" }] }],
      generationConfig: {
        temperature: 0.7,
        topP: 0.9,
        topK: 40,
        frequencyPenalty: 0.2,
        presencePenalty: 0.3,
        candidateCount: 2,
        thinkingBudget: 512,
        maxOutputTokens: 900,
      },
    };

    const clean = sanitizeGeminiPayload(payload);
    expect(findForbiddenGeminiKeys(clean)).toEqual([]);
    const config = (clean as { generationConfig: Record<string, unknown> }).generationConfig;
    expect(config.maxOutputTokens).toBe(900);
    expect(config.temperature).toBeUndefined();
    expect(config.topP).toBeUndefined();
    expect(config.candidateCount).toBeUndefined();
    expect(config.thinkingBudget).toBeUndefined();
  });

  it("never emits forbidden keys from the generation-config builder", () => {
    const config = buildGeminiGenerationConfig({
      maxOutputTokens: 1200,
      json: true,
      thinkingLevel: "MEDIUM",
    });

    expect(findForbiddenGeminiKeys(config)).toEqual([]);
    expect(config).toEqual({
      maxOutputTokens: 1200,
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "MEDIUM" },
    });
  });

  it("adds a response schema only in JSON mode", () => {
    const schema = { type: "OBJECT", required: ["answer"] };
    expect(buildGeminiGenerationConfig({
      json: true,
      responseSchema: schema,
      thinkingLevel: "LOW",
    })).toMatchObject({
      responseMimeType: "application/json",
      responseSchema: schema,
    });
  });

  it("rewrites an illegal minimal thinking level to LOW", () => {
    const clean = sanitizeGeminiPayload({
      generationConfig: { thinkingConfig: { thinkingLevel: "minimal" } },
    });
    expect(
      (clean as { generationConfig: { thinkingConfig: { thinkingLevel: string } } })
        .generationConfig.thinkingConfig.thinkingLevel,
    ).toBe("LOW");
  });

  it("uses LOW for writing and MEDIUM for planning", () => {
    expect(buildGeminiGenerationConfig({ thinkingLevel: "LOW" })).toEqual({
      thinkingConfig: { thinkingLevel: "LOW" },
    });
  });
});

describe("live model normalizer", () => {
  it("upgrades retired Gemini ids instead of calling them", () => {
    expect(normalizeModelId("google", "gemini-2.5-flash")).toBe("gemini-3.5-flash-lite");
    expect(normalizeModelId("google", "models/gemini-2.5-pro")).toBe("gemini-3.8-flash");
    expect(normalizeModelId("google", "gemini-1.5-flash")).toBe("gemini-3.1-flash-lite");
    expect(isDeprecatedModelId("gemini-2.5-pro")).toBe(true);
  });

  it("upgrades retired Groq Llama ids", () => {
    expect(normalizeModelId("groq", "llama-3.3-70b-versatile")).toBe("openai/gpt-oss-120b");
    expect(normalizeModelId("groq", "llama-3.1-8b-instant")).toBe("openai/gpt-oss-20b");
  });

  it("detects Gemini 3 and keeps media ids out of the chat upgrade path", () => {
    expect(isGemini3Model("gemini-3.8-flash")).toBe(true);
    expect(isGemini3Model("gemini-2.5-flash")).toBe(false);
    expect(normalizeModelId("google", "gemini-2.5-flash-image")).toBe("gemini-2.5-flash-image");
  });

  it("strips reasoning channels and parses fenced JSON", () => {
    expect(stripThinkTags("<|channel|>analysis secret<|channel|>final {\"ok\":true}")).toBe(
      '{"ok":true}',
    );
    expect(parseJsonLoose<{ ok: boolean }>('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(parseJsonLoose<{ a: number }>('Here you go: {"a": 2} — done')).toEqual({ a: 2 });
  });
});

describe("failure classification and cooldowns", () => {
  it("separates a burst 429 from daily exhaustion", () => {
    const burst = classifyFailure({
      status: 429,
      message: "Rate limit reached for requests per minute. Please retry in 12s.",
    });
    expect(burst.kind).toBe("rate_limit");
    expect(burst.cooldownMs).toBeGreaterThanOrEqual(BURST_COOLDOWN_MIN_MS);
    expect(burst.cooldownMs).toBeLessThanOrEqual(BURST_COOLDOWN_MAX_MS);

    const daily = classifyFailure({
      status: 429,
      message: "You exceeded your current quota for this model: free tier requests per day.",
    });
    expect(daily.kind).toBe("quota_exhausted");
    expect(daily.cooldownMs).toBe(DAILY_COOLDOWN_MS);
  });

  it("quarantines a retired model on 404 and never benches the key", () => {
    const missing = classifyFailure({ status: 404, message: "model not found" });
    expect(missing.kind).toBe("model_missing");
    expect(missing.quarantinesModel).toBe(true);
  });

  it("does not cooldown a whole key for an unsupported request shape", () => {
    const unsupported = classifyFailure({ status: 400, message: "max_tokens too large" });
    expect(unsupported.kind).toBe("model_unsupported");
    expect(unsupported.cooldownMs).toBeNull();
  });

  it("treats 401 as an invalid credential", () => {
    expect(classifyFailure({ status: 401, message: "invalid key" }).kind).toBe("auth");
  });
});

const GOOGLE: GatewayKey = { id: "test-google", provider: "google", apiKey: "AIza-test" };
const CEREBRAS: GatewayKey = { id: "test-cerebras", provider: "cerebras", apiKey: "csk-test" };
const GROQ: GatewayKey = { id: "test-groq", provider: "groq", apiKey: "gsk_test" };
const NVIDIA: GatewayKey = { id: "test-nvidia", provider: "nvidia", apiKey: "nvapi-test" };
const OPENROUTER: GatewayKey = { id: "test-openrouter", provider: "openrouter", apiKey: "sk-or-test" };
const CLOUDFLARE: GatewayKey = {
  id: "test-cloudflare",
  provider: "cloudflare",
  apiKey: "cf-token",
  accountId: "acct",
};

describe("gateway candidate routing", () => {
  beforeEach(() => clearGatewayRuntimeState());

  it("interleaves providers so one burst cannot consume every attempt", () => {
    const order = buildCandidateOrder([GOOGLE, CEREBRAS, GROQ], "balanced", 500);
    expect(order.length).toBeGreaterThanOrEqual(3);
    expect(order.slice(0, 3).map((candidate) => candidate.provider)).toEqual([
      "google",
      "cerebras",
      "groq",
    ]);
  });

  it("demotes Groq behind the other providers for payloads above 2,000 tokens", () => {
    const order = buildCandidateOrder(
      [GOOGLE, CEREBRAS, GROQ, NVIDIA, OPENROUTER, CLOUDFLARE],
      "balanced",
      3_500,
    );
    const groqIndex = order.findIndex((candidate) => candidate.provider === "groq");
    const cloudflareIndex = order.findIndex((candidate) => candidate.provider === "cloudflare");
    expect(order[0].provider).toBe("google");
    expect(groqIndex).toBeGreaterThan(cloudflareIndex);
  });

  it("benches only the failing model for a burst 429", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({ error: { message: "Rate limit reached. Please retry in 9s." } }),
        { status: 429, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const gateway = new LLMGateway({
      keys: [GOOGLE],
      maxAttempts: 1,
      fetchImpl,
    });

    await expect(
      gateway.complete({ taskName: "write", prompt: "hello", json: false }),
    ).rejects.toBeInstanceOf(GatewayUnavailableError);

    const state = getGatewayRuntimeState();
    const entries = Object.values(state.modelCooldowns);
    expect(entries.length).toBe(1);
    const remaining = entries[0] - Date.now();
    expect(remaining).toBeGreaterThan(BURST_COOLDOWN_MIN_MS - 5_000);
    expect(remaining).toBeLessThanOrEqual(BURST_COOLDOWN_MAX_MS + 1_000);
    expect(Object.keys(state.keyCooldowns)).toHaveLength(0);
  });

  it("benches the whole key for explicit daily exhaustion", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          error: { message: "Quota exceeded: free tier requests per day for this project." },
        }),
        { status: 429, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const gateway = new LLMGateway({ keys: [GOOGLE], maxAttempts: 1, fetchImpl });
    await expect(gateway.complete({ taskName: "plan", prompt: "hello" })).rejects.toBeInstanceOf(
      GatewayUnavailableError,
    );

    const state = getGatewayRuntimeState();
    expect(Object.keys(state.keyCooldowns)).toEqual(["test-google"]);
  });

  it("quarantines a 404 model so it is not retried on the next call", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: { message: "model not found" } }), {
        status: 404,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    const gateway = new LLMGateway({ keys: [GOOGLE], maxAttempts: 1, fetchImpl });
    await expect(gateway.complete({ taskName: "write", prompt: "hello" })).rejects.toBeInstanceOf(
      GatewayUnavailableError,
    );

    const state = getGatewayRuntimeState();
    expect(state.quarantinedModels).toContain("google:gemini-3.5-flash-lite");
  });

  it("returns the successful provider and logs a receipt", async () => {
    const logs: string[] = [];
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Written chapter." }] } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const gateway = new LLMGateway({
      keys: [GOOGLE],
      fetchImpl,
      log: (entry) => {
        logs.push(`${entry.provider}:${entry.status}`);
      },
    });

    const result = await gateway.complete({ taskName: "write", prompt: "hello" });
    expect(result.provider).toBe("google");
    expect(result.text).toBe("Written chapter.");
    expect(logs).toEqual(["google:success"]);
  });

  it("fails over to another provider when a JSON response is malformed", async () => {
    const calls: string[] = [];
    const receipts: { status: string; errorMessage?: string | null }[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"broken":' }] }, finishReason: "STOP" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '```json\n{"ok":true}\n```' }, finish_reason: "stop" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;
    const gateway = new LLMGateway({
      keys: [GOOGLE, CEREBRAS],
      fetchImpl,
      enableLiveDiscovery: false,
      log: (entry) => {
        receipts.push(entry);
      },
    });

    const result = await gateway.completeJSON<{ ok: boolean }>({
      taskName: "plan",
      prompt: "Return an object.",
      maxJsonProviderAttempts: 3,
    });

    expect(result.data).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
    expect(receipts.some((receipt) =>
      receipt.status === "failed" && receipt.errorMessage?.includes('{"broken":'),
    )).toBe(true);
  });

  it("treats a length finish reason as retryable and logs the truncated tail", async () => {
    const receipts: { provider: string; status: string; errorMessage?: string | null }[] = [];
    const outputTail = "tail-marker".repeat(15);
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{
              content: { parts: [{ text: `{"partial":"${outputTail}` }] },
              finishReason: "MAX_TOKENS",
            }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;
    const gateway = new LLMGateway({
      keys: [GOOGLE, CEREBRAS],
      fetchImpl,
      log: (entry) => {
        receipts.push(entry);
      },
    });

    const result = await gateway.completeJSON<{ ok: boolean }>({
      taskName: "plan",
      prompt: "Return an object.",
      maxJsonProviderAttempts: 3,
    });

    expect(result.data).toEqual({ ok: true });
    const failure = receipts.find((receipt) => receipt.provider === "google" && receipt.status === "failed");
    expect(failure?.errorMessage).toContain("finish_reason=MAX_TOKENS");
    expect(failure?.errorMessage).toContain("tail-marker");
  });

  it("retries OpenAI-compatible JSON without response_format after HTTP 400", async () => {
    const requestBodies: Record<string, unknown>[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (requestBodies.length === 1) {
        return new Response(JSON.stringify({ error: { message: "response_format unsupported" } }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;
    const gateway = new LLMGateway({ keys: [CEREBRAS], fetchImpl });

    const result = await gateway.completeJSON<{ ok: boolean }>({
      taskName: "plan",
      prompt: "Return an object.",
    });

    expect(result.data).toEqual({ ok: true });
    expect(requestBodies).toHaveLength(2);
    expect(requestBodies[0].response_format).toEqual({ type: "json_object" });
    expect(requestBodies[1].response_format).toBeUndefined();
  });
});
