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
  modelsPath?: string;
  keyPrefix?: string;
  requiresAccountId?: boolean;
  /** Seed priority list — live /models discovery augments & validates this at runtime. */
  models: ModelSpec[];
}

export const AI_PROVIDERS: AiProviderMeta[] = [
  {
    id: "google",
    label: "Google AI Studio",
    blurb: "Gemini Flash / Flash-Lite free tier.",
    docsUrl: "https://aistudio.google.com/apikey",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    modelsPath: "/models",
    keyPrefix: "AIza",
    models: [
      {
        id: "gemini-3.5-flash-lite",
        displayName: "Gemini 3.5 Flash Lite",
        seats: ["fast", "balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "gemini-3.8-flash",
        displayName: "Gemini 3.8 Flash",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "gemini-3.1-flash-lite",
        displayName: "Gemini 3.1 Flash Lite",
        seats: ["fast", "balanced"],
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
    modelsPath: "/models",
    keyPrefix: "csk-",
    models: [
      {
        id: "gpt-oss-120b",
        displayName: "GPT-OSS 120B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "qwen-3.8-27b",
        displayName: "Qwen 3.8 27B",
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
    modelsPath: "/models",
    keyPrefix: "gsk_",
    models: [
      {
        id: "openai/gpt-oss-120b",
        displayName: "GPT-OSS 120B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "qwen/qwen3.8-27b",
        displayName: "Qwen 3.8 27B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "openai/gpt-oss-20b",
        displayName: "GPT-OSS 20B",
        seats: ["fast", "balanced"],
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
    modelsPath: "/models",
    keyPrefix: "nvapi-",
    models: [
      {
        id: "nvidia/nemotron-3.5-super-vl-120b-a12b",
        displayName: "Nemotron 3.5 Super 120B",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "minimaxai/minimax-m3.1-flash",
        displayName: "MiniMax M3.1 Flash",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "nvidia/nemotron-3.5-lightning-30b-a3b",
        displayName: "Nemotron 3.5 Lightning 30B",
        seats: ["fast", "balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "deepseek-ai/deepseek-v4-flash",
        displayName: "DeepSeek V4 Flash",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    blurb: "Free `:free` models and `openrouter/free` auto-router — never paid.",
    docsUrl: "https://openrouter.ai/keys",
    baseUrl: "https://openrouter.ai/api/v1",
    modelsPath: "/models",
    keyPrefix: "sk-or-",
    models: [
      {
        id: "openrouter/free",
        displayName: "OpenRouter Free Auto-Router",
        seats: ["fast", "balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "google/gemma-4-31b-it:free",
        displayName: "Gemma 4 31B (:free)",
        seats: ["balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "nvidia/nemotron-3.5-lightning:free",
        displayName: "Nemotron 3.5 Lightning (:free)",
        seats: ["fast", "balanced", "smart"],
        supportsJson: true,
      },
      {
        id: "google/gemma-4-26b-a4b-it:free",
        displayName: "Gemma 4 26B A4B (:free)",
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
        seats: ["balanced", "smart"],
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

/** Reject non-chat, audio, vision-gen, guard, embedding, or giant 400B+/1T+ models during live discovery. */
const UNIVERSAL_BANNED =
  /(?:^|[-/_])(?:embed|embedding|rerank|whisper|tts|stt|transcribe|live|audio|speech|voice|orpheus|parakeet|image|flux|veo|lyria|robotics|guard|safeguard|moderation|parse|ocr|translate|proteina|pose|calibration|ising|1t|550b|480b|405b|675b)(?:[-/_.:]|$)/i;

export function isNvidiaModelAllowed(modelId: string): boolean {
  return !UNIVERSAL_BANNED.test(modelId.trim());
}

/** OpenRouter must strictly stay on `openrouter/free` or `:free` variants. */
export function isOpenRouterFreeModel(modelId: string): boolean {
  const clean = modelId.trim();
  return clean === "openrouter/free" || /:free$/i.test(clean);
}

/** Validates both static seed models and live-discovered models from /models. */
export function isDiscoveredModelEligible(provider: AiProviderId, modelId: string): boolean {
  const clean = modelId.trim();
  if (!clean || UNIVERSAL_BANNED.test(clean)) return false;
  if (provider === "openrouter") return isOpenRouterFreeModel(clean);
  if (provider === "google") return /^gemini-(?:3|4)[.\-a-z0-9]*(?:flash|hydrogen)/i.test(clean);
  if (provider === "nvidia") return isNvidiaModelAllowed(clean);
  return true;
}

export function isModelAllowed(provider: AiProviderId, modelId: string): boolean {
  if (getModelSpec(provider, modelId)) {
    if (provider === "nvidia" && !isNvidiaModelAllowed(modelId)) return false;
    if (provider === "openrouter" && !isOpenRouterFreeModel(modelId)) return false;
    return true;
  }
  return isDiscoveredModelEligible(provider, modelId);
}

export type TaskName = "research" | "plan" | "write" | "score" | "cover" | "illustrate";

export function seatForTask(task: TaskName): ModelSeat {
  if (task === "illustrate") return "fast";
  if (task === "plan" || task === "score" || task === "research") return "smart";
  return "balanced";
}

export function thinkingLevelForTask(task: TaskName): "LOW" | "MEDIUM" {
  return task === "plan" || task === "score" || task === "research" ? "MEDIUM" : "LOW";
}