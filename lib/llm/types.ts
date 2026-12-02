import type { AiProviderId } from "@/lib/types";

export type ModelSeat = "fast" | "balanced" | "smart";

export interface ModelSpec {
  id: string;
  displayName: string;
  seats: ModelSeat[];
  supportsJson: boolean;
}

export interface AiProviderMeta {
  id: AiProviderId;
  label: string;
  blurb: string;
  docsUrl: string;
  baseUrl: string;
  keyPrefix?: string;
  requiresAccountId?: boolean;
  models: ModelSpec[];
}

/**
 * Curated allowlist only. A model must be listed here to ever be called, so a
 * retired or paid id can never leak into the free pool.
 */
export const AI_PROVIDERS: AiProviderMeta[] = [
  {
    id: "google",
    label: "Google AI Studio",
    blurb: "Gemini 3.x Flash / Flash Lite free tier.",
    docsUrl: "https://aistudio.google.com/apikey",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyPrefix: "AIza",
    models: [
      {
        id: "gemini-3.8-flash",
        displayName: "Gemini 3.8 Flash",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "gemini-3.5-flash-lite",
        displayName: "Gemini 3.5 Flash Lite",
        seats: ["fast", "balanced"],
        supportsJson: true,
      },
      {
        id: "gemini-3.1-flash-lite",
        displayName: "Gemini 3.1 Flash Lite",
        seats: ["fast"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "cerebras",
    label: "Cerebras",
    blurb: "Sub-second wafer-scale inference, free developer tier.",
    docsUrl: "https://cloud.cerebras.ai/",
    baseUrl: "https://api.cerebras.ai/v1",
    keyPrefix: "csk-",
    models: [
      {
        id: "gpt-oss-120b",
        displayName: "GPT-OSS 120B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "qwen-3-32b",
        displayName: "Qwen 3 32B",
        seats: ["fast", "balanced"],
        supportsJson: true,
      },
      {
        id: "llama-3.3-70b",
        displayName: "Llama 3.3 70B",
        seats: ["fast", "balanced", "smart"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "groq",
    label: "Groq",
    blurb: "Ultra-fast LPU inference on the free developer tier.",
    docsUrl: "https://console.groq.com/keys",
    baseUrl: "https://api.groq.com/openai/v1",
    keyPrefix: "gsk_",
    models: [
      {
        id: "openai/gpt-oss-120b",
        displayName: "GPT-OSS 120B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "openai/gpt-oss-20b",
        displayName: "GPT-OSS 20B",
        seats: ["fast", "balanced"],
        supportsJson: true,
      },
      {
        id: "qwen/qwen3-32b",
        displayName: "Qwen 3 32B",
        seats: ["balanced"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    blurb: "Free NIM endpoints for fast general instruct models.",
    docsUrl: "https://build.nvidia.com/",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    keyPrefix: "nvapi-",
    models: [
      {
        id: "deepseek-ai/deepseek-v3.2",
        displayName: "DeepSeek V3.2",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "meta/llama-3.3-70b-instruct",
        displayName: "Llama 3.3 70B Instruct",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "qwen/qwen2.5-72b-instruct",
        displayName: "Qwen 2.5 72B Instruct",
        seats: ["fast", "balanced"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    blurb: "Free `:free` models only — never a paid route.",
    docsUrl: "https://openrouter.ai/keys",
    baseUrl: "https://openrouter.ai/api/v1",
    keyPrefix: "sk-or-",
    models: [
      {
        id: "meta-llama/llama-3.3-70b-instruct:free",
        displayName: "Llama 3.3 70B (:free)",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "deepseek/deepseek-chat-v3-0324:free",
        displayName: "DeepSeek V3 (:free)",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "qwen/qwen-2.5-72b-instruct:free",
        displayName: "Qwen 2.5 72B (:free)",
        seats: ["fast", "balanced"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    blurb: "Last-resort text fallback on the free daily neuron pool.",
    docsUrl: "https://dash.cloudflare.com/",
    baseUrl: "https://api.cloudflare.com/client/v4",
    requiresAccountId: true,
    models: [
      {
        id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        displayName: "Llama 3.3 70B FP8 Fast",
        seats: ["balanced"],
        supportsJson: false,
      },
      {
        id: "@cf/meta/llama-3.1-8b-instruct-fast",
        displayName: "Llama 3.1 8B Fast",
        seats: ["fast"],
        supportsJson: false,
      },
    ],
  },
];

export const AI_PROVIDER_IDS: AiProviderId[] = AI_PROVIDERS.map((provider) => provider.id);

/** Provider priority: Google and Cerebras first, Cloudflare last. */
export const PROVIDER_PRIORITY: Record<AiProviderId, number> = {
  google: 0,
  cerebras: 1,
  groq: 2,
  nvidia: 3,
  openrouter: 4,
  cloudflare: 5,
};

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === "string" && (AI_PROVIDER_IDS as string[]).includes(value);
}

export function getAiProviderMeta(id: AiProviderId): AiProviderMeta {
  return AI_PROVIDERS.find((provider) => provider.id === id) ?? AI_PROVIDERS[0];
}

export function getModelSpec(provider: AiProviderId, modelId: string): ModelSpec | null {
  const meta = getAiProviderMeta(provider);
  return meta.models.find((model) => model.id === modelId) ?? null;
}

/** NVIDIA must never route to giant, specialty, or embedding-style models. */
const NVIDIA_BANNED = /(?:^|[-/])(?:1t|550b|480b|405b|ising|calibration|embed|rerank|parse|ocr)(?:[-/]|$)/i;

export function isNvidiaModelAllowed(modelId: string): boolean {
  return !NVIDIA_BANNED.test(modelId.trim());
}

/** OpenRouter must stay on `:free` ids. */
export function isOpenRouterFreeModel(modelId: string): boolean {
  return /:free$/i.test(modelId.trim());
}

export function isModelAllowed(provider: AiProviderId, modelId: string): boolean {
  const spec = getModelSpec(provider, modelId);
  if (!spec) return false;
  if (provider === "nvidia" && !isNvidiaModelAllowed(modelId)) return false;
  if (provider === "openrouter" && !isOpenRouterFreeModel(modelId)) return false;
  return true;
}

export type TaskName = "research" | "plan" | "write" | "score" | "cover" | "illustrate";

export function seatForTask(task: TaskName): ModelSeat {
  if (task === "illustrate") return "fast";
  if (task === "plan" || task === "score" || task === "research") return "smart";
  return "balanced";
}

/** Gemini 3 thinking depth: LOW for writing/fast work, MEDIUM for planning. */
export function thinkingLevelForTask(task: TaskName): "LOW" | "MEDIUM" {
  return task === "plan" || task === "score" || task === "research" ? "MEDIUM" : "LOW";
}
