import type { VisualAssetSource } from "@/lib/types";

export const runtime = "nodejs";

export type ImageProviderId = "nvidia" | "cloudflare" | "huggingface" | "pollinations";

export const IMAGE_POOL_ORDER: ImageProviderId[] = [
  "nvidia",
  "cloudflare",
  "huggingface",
  "pollinations",
];

export const NVIDIA_FLUX_SCHNELL_URL =
  "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell";
export const NVIDIA_FLUX_DEV_URL =
  "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-dev";
export const CLOUDFLARE_FLUX_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const HUGGINGFACE_FLUX_URL =
  "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell";

const MIN_POLLINATIONS_BYTES = 5 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export interface ImagePoolCredentials {
  nvidia?: string | null;
  cloudflare?: { accountId: string; apiToken: string } | null;
  huggingface?: string | null;
  pollinations?: string | null;
}

export interface ProviderAttemptResult {
  imageUrl: string | null;
  model?: string;
  error?: string;
}

export interface ImagePoolRequest {
  prompt: string;
  width?: number;
  height?: number;
  credentials?: ImagePoolCredentials;
  providerOverride?: ImageProviderId | "auto" | null;
  /** Default true in production; set false only in unit tests simulating zero-network fallback. */
  includePollinations?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ImagePoolResult {
  imageUrl: string | null;
  source: VisualAssetSource | null;
  provider: ImageProviderId | null;
  model: string | null;
  errors: string[];
}

export function isImageProviderId(value: unknown): value is ImageProviderId {
  return (
    typeof value === "string" &&
    (IMAGE_POOL_ORDER as readonly string[]).includes(value)
  );
}

export function sourceForImageProvider(provider: ImageProviderId): VisualAssetSource {
  if (provider === "cloudflare") return "flux";
  return provider;
}

export function imageProviderLabel(source: VisualAssetSource | ImageProviderId): string {
  switch (source) {
    case "nvidia":
      return "NVIDIA NIM";
    case "flux":
    case "cloudflare":
      return "Cloudflare FLUX";
    case "huggingface":
      return "Hugging Face";
    case "pollinations":
      return "Pollinations";
    case "unsplash":
      return "Unsplash";
    case "upload":
      return "Uploaded";
    default:
      return "Typographic Only";
  }
}

export function cleanImagePrompt(prompt: string, maxChars = 2_000): string {
  return (prompt ?? "").replace(/\s+/g, " ").trim().slice(0, maxChars);
}

function clampDim(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(256, Math.min(1536, Math.round(value)));
}

function normalizeImageMime(header: string | null): string | null {
  const clean = (header ?? "").split(";")[0].trim().toLowerCase();
  if (!clean.startsWith("image/")) return null;
  if (clean === "image/jpg") return "image/jpeg";
  if (clean === "image/svg+xml") return null;
  return clean;
}

async function readErrorSnippet(res: Response): Promise<string> {
  const raw = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const detail =
      typeof parsed.detail === "string"
        ? parsed.detail
        : typeof parsed.message === "string"
          ? parsed.message
          : typeof (parsed.error as { message?: unknown } | undefined)?.message === "string"
            ? String((parsed.error as { message?: unknown }).message)
            : typeof parsed.error === "string"
              ? parsed.error
              : Array.isArray(parsed.errors) &&
                  typeof (parsed.errors[0] as { message?: unknown } | undefined)?.message === "string"
                ? String((parsed.errors[0] as { message?: unknown }).message)
                : "";
    if (detail) return detail.replace(/\s+/g, " ").trim().slice(0, 180);
  } catch {
    /* ignore */
  }
  return raw.replace(/\s+/g, " ").trim().slice(0, 180) || res.statusText || `HTTP ${res.status}`;
}

function withTimeout(timeoutMs: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer),
  };
}

/** Provider 1: NVIDIA NIM Image Gen (uses existing NVIDIA_API_KEY). */
export async function requestNvidiaImage(input: {
  prompt: string;
  apiKey: string;
  width?: number;
  height?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) return { imageUrl: null, error: "NVIDIA NIM key is not configured." };
  const fetchImpl = input.fetchImpl ?? fetch;
  const prompt = cleanImagePrompt(input.prompt, 2_000);
  const width = clampDim(input.width, 1024);
  const height = clampDim(input.height, 1024);

  const attempts = [
    {
      url: NVIDIA_FLUX_SCHNELL_URL,
      model: "black-forest-labs/flux.1-schnell",
      body: { prompt, width, height, seed: 0, steps: 4, cfg_scale: 0 },
    },
    {
      url: NVIDIA_FLUX_DEV_URL,
      model: "black-forest-labs/flux.1-dev",
      body: { prompt, width, height, seed: 0, steps: 25, cfg_scale: 3.5 },
    },
  ];

  let lastError = "NVIDIA NIM returned no image.";
  for (const attempt of attempts) {
    const timer = withTimeout(input.timeoutMs ?? 28_000);
    try {
      const res = await fetchImpl(attempt.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(attempt.body),
        signal: timer.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        const snippet = await readErrorSnippet(res);
        lastError = `NVIDIA NIM unavailable (HTTP ${res.status}): ${snippet}`;
        continue;
      }

      const contentType = normalizeImageMime(res.headers.get("content-type"));
      if (contentType) {
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES) {
          return {
            imageUrl: `data:${contentType};base64,${bytes.toString("base64")}`,
            model: attempt.model,
          };
        }
      }

      const data = (await res.json().catch(() => null)) as {
        artifacts?: { base64?: string }[];
        data?: { b64_json?: string }[];
        image?: string;
      } | null;
      const base64 =
        data?.artifacts?.[0]?.base64 ??
        data?.data?.[0]?.b64_json ??
        data?.image ??
        null;
      if (base64 && typeof base64 === "string") {
        const cleanB64 = base64.replace(/^data:image\/[^;]+;base64,/i, "").trim();
        if (cleanB64) {
          return {
            imageUrl: `data:image/jpeg;base64,${cleanB64}`,
            model: attempt.model,
          };
        }
      }
      lastError = "NVIDIA NIM returned an empty image payload.";
    } catch (error) {
      lastError = `NVIDIA NIM failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      timer.clear();
    }
  }

  return { imageUrl: null, error: lastError };
}

/**
 * Provider 2: Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell).
 * Strict body: ONLY { prompt, steps: 4 } (never unsupported width/height/seed).
 */
export async function requestCloudflareFluxImage(input: {
  prompt: string;
  cloudflare: { accountId: string; apiToken: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const accountId = (input.cloudflare?.accountId ?? "").trim();
  const apiToken = (input.cloudflare?.apiToken ?? "").trim();
  if (!accountId || !apiToken) {
    return { imageUrl: null, error: "Cloudflare Workers AI credentials are incomplete." };
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  const timer = withTimeout(input.timeoutMs ?? 25_000);
  try {
    const prompt = cleanImagePrompt(input.prompt, 2_000);
    const res = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId,
      )}/ai/run/${CLOUDFLARE_FLUX_MODEL}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, image/*",
        },
        body: JSON.stringify({ prompt, steps: 4 }),
        signal: timer.signal,
        cache: "no-store",
      },
    );

    if (!res.ok) {
      const snippet = await readErrorSnippet(res);
      if (res.status === 401 || res.status === 403) {
        return {
          imageUrl: null,
          error: `FLUX unavailable (HTTP ${res.status}): Token needs Account → Workers AI: Edit + Browser Rendering: Edit scoped to Account ID ${accountId}. (${snippet})`,
        };
      }
      return { imageUrl: null, error: `FLUX unavailable (HTTP ${res.status}).` };
    }

    const mime = normalizeImageMime(res.headers.get("content-type"));
    if (mime) {
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
        return { imageUrl: null, error: "FLUX returned an empty or oversized binary image." };
      }
      return {
        imageUrl: `data:${mime};base64,${bytes.toString("base64")}`,
        model: CLOUDFLARE_FLUX_MODEL,
      };
    }

    const data = (await res.json().catch(() => null)) as {
      result?: { image?: string };
      success?: boolean;
      errors?: { message?: string }[];
    } | null;
    const base64 = data?.result?.image;
    if (!base64 || typeof base64 !== "string") {
      const detail = data?.errors?.find((item) => item?.message)?.message;
      return {
        imageUrl: null,
        error: detail
          ? `FLUX error: ${detail.replace(/\s+/g, " ").slice(0, 200)}`
          : "FLUX returned no image.",
      };
    }
    return {
      imageUrl: `data:image/jpeg;base64,${base64}`,
      model: CLOUDFLARE_FLUX_MODEL,
    };
  } catch (error) {
    return {
      imageUrl: null,
      error: `FLUX failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    timer.clear();
  }
}

/** Provider 3: Pollinations.ai (works keyless or with free enter.pollinations.ai key). */
export async function requestPollinationsImage(input: {
  prompt: string;
  apiKey?: string | null;
  width?: number;
  height?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const prompt = cleanImagePrompt(input.prompt, 1_400);
  const w = clampDim(input.width, 1024);
  const h = clampDim(input.height, 1024);
  const encoded = encodeURIComponent(prompt);
  const key = (input.apiKey ?? "").trim();

  const endpoints: { url: string; headers?: Record<string, string>; model: string }[] = [];
  if (key) {
    endpoints.push({
      url: `https://gen.pollinations.ai/image/${encoded}?model=flux&width=${w}&height=${h}&nologo=true`,
      headers: { Authorization: `Bearer ${key}`, Accept: "image/*" },
      model: "pollinations-flux",
    });
    endpoints.push({
      url: `https://gen.pollinations.ai/image/${encoded}?model=zimage&width=${w}&height=${h}&nologo=true`,
      headers: { Authorization: `Bearer ${key}`, Accept: "image/*" },
      model: "pollinations-zimage",
    });
  } else {
    endpoints.push({
      url: `https://image.pollinations.ai/prompt/${encoded}?width=${w}&height=${h}&nologo=true`,
      headers: { Accept: "image/*" },
      model: "pollinations-flux-keyless",
    });
    endpoints.push({
      url: `https://gen.pollinations.ai/image/${encoded}?model=flux&width=${w}&height=${h}&nologo=true`,
      headers: { Accept: "image/*" },
      model: "pollinations-flux",
    });
  }

  let lastError = "Pollinations returned no image.";
  for (const endpoint of endpoints) {
    const timer = withTimeout(input.timeoutMs ?? 28_000);
    try {
      const res = await fetchImpl(endpoint.url, {
        method: "GET",
        headers: endpoint.headers,
        signal: timer.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        lastError = `Pollinations unavailable (HTTP ${res.status}).`;
        continue;
      }
      const mime = normalizeImageMime(res.headers.get("content-type"));
      if (!mime) {
        lastError = "Pollinations did not return an image content-type.";
        continue;
      }
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.byteLength <= MIN_POLLINATIONS_BYTES || bytes.byteLength > MAX_IMAGE_BYTES) {
        lastError = `Pollinations returned an invalid image size (${bytes.byteLength} bytes).`;
        continue;
      }
      return {
        imageUrl: `data:${mime};base64,${bytes.toString("base64")}`,
        model: endpoint.model,
      };
    } catch (error) {
      lastError = `Pollinations failed: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      timer.clear();
    }
  }

  return { imageUrl: null, error: lastError };
}

/** Provider 4: Hugging Face Inference Providers (hf_ free monthly credits). */
export async function requestHuggingFaceImage(input: {
  prompt: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) return { imageUrl: null, error: "Hugging Face token is not configured." };
  const fetchImpl = input.fetchImpl ?? fetch;
  const prompt = cleanImagePrompt(input.prompt, 2_000);
  const timer = withTimeout(input.timeoutMs ?? 30_000);

  try {
    const res = await fetchImpl(HUGGINGFACE_FLUX_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "image/jpeg, image/png, image/*",
      },
      body: JSON.stringify({ inputs: prompt }),
      signal: timer.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const snippet = await readErrorSnippet(res);
      return {
        imageUrl: null,
        error: `Hugging Face unavailable (HTTP ${res.status}): ${snippet}`,
      };
    }

    const mime = normalizeImageMime(res.headers.get("content-type"));
    if (!mime) {
      const snippet = await readErrorSnippet(res);
      return {
        imageUrl: null,
        error: `Hugging Face returned non-image response: ${snippet}`,
      };
    }

    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      return { imageUrl: null, error: "Hugging Face returned an empty or oversized image." };
    }

    return {
      imageUrl: `data:${mime};base64,${bytes.toString("base64")}`,
      model: "black-forest-labs/FLUX.1-schnell",
    };
  } catch (error) {
    return {
      imageUrl: null,
      error: `Hugging Face failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    timer.clear();
  }
}

/**
 * 4-Provider Free Image Generation Cascade:
 * NVIDIA NIM -> Cloudflare FLUX -> Hugging Face -> Pollinations.
 * When `providerOverride` is set to a specific provider, that provider is tried
 * first (and exclusively if it is the only one requested; or we try it first).
 * Wait: when the user explicitly selects a provider override in the Studio,
 * trying that provider first and falling back through the remaining healthy
 * providers (or reporting the exact provider error) gives the cleanest UX;
 * let's try the overridden provider first and then the remaining cascade if it fails!
 */
export async function generateImageFromPool(
  input: ImagePoolRequest,
): Promise<ImagePoolResult> {
  const credentials = input.credentials ?? {};
  const errors: string[] = [];
  const includePollinations = input.includePollinations !== false;

  const order: ImageProviderId[] =
    input.providerOverride && input.providerOverride !== "auto" && isImageProviderId(input.providerOverride)
      ? [
          input.providerOverride,
          ...IMAGE_POOL_ORDER.filter((id) => id !== input.providerOverride),
        ]
      : [...IMAGE_POOL_ORDER];

  for (const provider of order) {
    if (provider === "nvidia") {
      const key = credentials.nvidia?.trim();
      if (!key) continue;
      const result = await requestNvidiaImage({
        prompt: input.prompt,
        apiKey: key,
        width: input.width,
        height: input.height,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("nvidia"),
          provider: "nvidia",
          model: result.model ?? "black-forest-labs/flux.1-schnell",
          errors,
        };
      }
      if (result.error) errors.push(result.error);
      continue;
    }

    if (provider === "cloudflare") {
      const cf = credentials.cloudflare;
      if (!cf?.accountId?.trim() || !cf?.apiToken?.trim()) continue;
      const result = await requestCloudflareFluxImage({
        prompt: input.prompt,
        cloudflare: cf,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("cloudflare"),
          provider: "cloudflare",
          model: result.model ?? CLOUDFLARE_FLUX_MODEL,
          errors,
        };
      }
      if (result.error) errors.push(result.error);
      continue;
    }

    if (provider === "huggingface") {
      const key = credentials.huggingface?.trim();
      if (!key) continue;
      const result = await requestHuggingFaceImage({
        prompt: input.prompt,
        apiKey: key,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("huggingface"),
          provider: "huggingface",
          model: result.model ?? "black-forest-labs/FLUX.1-schnell",
          errors,
        };
      }
      if (result.error) errors.push(result.error);
      continue;
    }

    if (provider === "pollinations") {
      const key = credentials.pollinations?.trim() || null;
      const forcedPollinations = input.providerOverride === "pollinations";
      if (!key && !includePollinations && !forcedPollinations) continue;
      const result = await requestPollinationsImage({
        prompt: input.prompt,
        apiKey: key,
        width: input.width,
        height: input.height,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("pollinations"),
          provider: "pollinations",
          model: result.model ?? "pollinations-flux",
          errors,
        };
      }
      if (result.error) errors.push(result.error);
    }
  }

  return {
    imageUrl: null,
    source: null,
    provider: null,
    model: null,
    errors,
  };
}
