import sharp from "sharp";
import type { VisualAssetSource } from "@/lib/types";

export const runtime = "nodejs";

export type ImageProviderId = "cloudflare" | "pixabay" | "unsplash" | "pollinations";

export type PixabayImageType = "all" | "photo" | "illustration" | "vector";

export const IMAGE_POOL_ORDER: ImageProviderId[] = [
  "cloudflare",
  "pixabay",
  "unsplash",
  "pollinations",
];

export const CLOUDFLARE_FLUX_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const PIXABAY_API_URL = "https://pixabay.com/api/";

const MIN_POLLINATIONS_BYTES = 5 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export interface ImagePoolCredentials {
  cloudflare?: { accountId: string; apiToken: string } | null;
  pixabay?: string | null;
  unsplash?: string | null;
  pollinations?: string | null;
}

export interface ProviderAttemptResult {
  imageUrl: string | null;
  model?: string;
  note?: string;
  error?: string;
}

export interface ImagePoolRequest {
  prompt: string;
  /** Short keyword query for Pixabay / Unsplash stock fallback. */
  stockQuery?: string;
  /** Pixabay image_type: photo | illustration | vector | all. */
  imageType?: PixabayImageType;
  orientation?: "horizontal" | "vertical";
  width?: number;
  height?: number;
  credentials?: ImagePoolCredentials;
  providerOverride?: ImageProviderId | "auto" | null;
  /** Default true in production; set false in unit tests simulating offline fallback. */
  includePollinations?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ImagePoolResult {
  imageUrl: string | null;
  source: VisualAssetSource | null;
  provider: ImageProviderId | null;
  model: string | null;
  note?: string;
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
    case "flux":
    case "cloudflare":
      return "Cloudflare FLUX";
    case "pixabay":
      return "Pixabay";
    case "unsplash":
      return "Unsplash";
    case "pollinations":
      return "Pollinations";
    case "upload":
      return "Uploaded";
    default:
      return "Typographic Only";
  }
}

export function cleanImagePrompt(prompt: string, maxChars = 2_000): string {
  return (prompt ?? "").replace(/\s+/g, " ").trim().slice(0, maxChars);
}

export function cleanStockQuery(raw: string, maxChars = 100): string {
  const words = (raw ?? "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (words || "editorial workspace natural light").slice(0, maxChars);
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

export const IMAGE_COMPRESSION_PRESETS = {
  cover: { width: 800, height: 1120, quality: 82 },
  chapter_wide: { width: 900, height: 540, quality: 80 },
  chapter_split: { width: 720, height: 540, quality: 80 },
} as const;

export type ImageCompressionPreset = keyof typeof IMAGE_COMPRESSION_PRESETS;

/** Compresses any raster base64 data URI to book-safe JPEG dimensions via sharp. */
export async function compressImageDataUri(
  dataUrl: string,
  preset: ImageCompressionPreset = "chapter_wide",
): Promise<string> {
  const clean = (dataUrl ?? "").trim();
  const match = clean.match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return clean;
  const spec = IMAGE_COMPRESSION_PRESETS[preset];
  try {
    const raw = Buffer.from(match[1], "base64");
    if (raw.byteLength === 0) return clean;
    const out = await sharp(raw, { failOn: "none" })
      .rotate()
      .resize({
        width: spec.width,
        height: spec.height,
        fit: "cover",
        position: "attention",
        withoutEnlargement: false,
      })
      .jpeg({ quality: spec.quality, mozjpeg: true })
      .toBuffer();
    if (out.byteLength === 0) return clean;
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  } catch {
    return clean;
  }
}

async function toEmbeddedImageDataUri(bytes: Buffer, fallbackMime = "image/jpeg"): Promise<string> {
  try {
    const out = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width: 1_800, height: 1_800, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  } catch {
    return `data:${fallbackMime};base64,${bytes.toString("base64")}`;
  }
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

/**
 * Provider 1: Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell).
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

export function isPixabayImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value.trim());
    return (
      url.protocol === "https:" &&
      (url.hostname === "pixabay.com" || url.hostname.endsWith(".pixabay.com"))
    );
  } catch {
    return false;
  }
}

export function isPixabayImageType(value: unknown): value is PixabayImageType {
  return (
    value === "all" ||
    value === "photo" ||
    value === "illustration" ||
    value === "vector"
  );
}

export interface PixabayChoice {
  id: string;
  thumbUrl: string;
  imageUrl: string;
  photographer: string | null;
  alt: string;
  imageType: string;
}

interface PixabayApiHit {
  id?: number | string;
  type?: string;
  tags?: string;
  user?: string;
  previewURL?: string;
  webformatURL?: string;
  largeImageURL?: string;
}

/** Searches Pixabay (photos, illustrations, vectors) and returns up to 6 choices. */
export async function searchPixabayChoices(input: {
  apiKey: string | null;
  query: string;
  imageType?: PixabayImageType;
  orientation?: "horizontal" | "vertical";
  limit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ configured: boolean; photos: PixabayChoice[]; error?: string }> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) {
    return {
      configured: false,
      photos: [],
      error: "Add a Pixabay API key in Settings → Media & PDF to browse commercial-free photos & illustrations.",
    };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const timer = withTimeout(input.timeoutMs ?? 10_000);
  try {
    const params = new URLSearchParams({
      key: apiKey,
      q: cleanStockQuery(input.query, 100),
      image_type: input.imageType ?? "all",
      orientation: input.orientation ?? "horizontal",
      safesearch: "true",
      per_page: String(Math.min(10, Math.max(3, input.limit ?? 6))),
    });
    const res = await fetchImpl(`${PIXABAY_API_URL}?${params.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: timer.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        configured: true,
        photos: [],
        error: `Pixabay search failed (HTTP ${res.status}). Check your Pixabay API key.`,
      };
    }
    const data = (await res.json()) as { hits?: PixabayApiHit[] };
    const photos: PixabayChoice[] = [];
    for (const hit of data.hits ?? []) {
      const full = hit.largeImageURL ?? hit.webformatURL ?? "";
      const thumb = hit.webformatURL ?? hit.previewURL ?? full;
      if (!isPixabayImageUrl(full) || !isPixabayImageUrl(thumb)) continue;
      photos.push({
        id: String(hit.id ?? photos.length),
        thumbUrl: thumb,
        imageUrl: full,
        photographer: hit.user?.trim().slice(0, 80) || null,
        alt: hit.tags?.trim().slice(0, 140) || "Pixabay editorial artwork",
        imageType: hit.type?.trim() || (input.imageType ?? "photo"),
      });
      if (photos.length >= 6) break;
    }
    if (photos.length === 0) {
      return {
        configured: true,
        photos,
        error: "Pixabay returned no usable images for that search. Try a broader query.",
      };
    }
    return { configured: true, photos };
  } catch (error) {
    return {
      configured: true,
      photos: [],
      error: `Pixabay search failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    timer.clear();
  }
}

/** Downloads a Pixabay asset server-side and embeds it as a base64 data URI. */
export async function downloadPixabayImage(
  imageUrl: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!isPixabayImageUrl(imageUrl)) {
    throw new Error("Choose an image from the Pixabay results.");
  }
  const timer = withTimeout(15_000);
  try {
    const res = await fetchImpl(imageUrl, {
      method: "GET",
      headers: { Accept: "image/jpeg,image/png,image/webp,image/*" },
      signal: timer.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`That Pixabay image could not be downloaded (HTTP ${res.status}).`);
    const mime = normalizeImageMime(res.headers.get("content-type"));
    if (res.headers.get("content-type") && !mime) {
      throw new Error("That Pixabay file is not a print-ready raster image.");
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error("That Pixabay image is empty or too large to print cleanly.");
    }
    return toEmbeddedImageDataUri(bytes, mime ?? "image/jpeg");
  } finally {
    timer.clear();
  }
}

/** Provider 2: Pixabay commercial-free photos, illustrations & vectors (embedded base64). */
export async function requestPixabayImage(input: {
  apiKey: string;
  query: string;
  imageType?: PixabayImageType;
  orientation?: "horizontal" | "vertical";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const search = await searchPixabayChoices({
    apiKey: input.apiKey,
    query: input.query,
    imageType: input.imageType ?? "all",
    orientation: input.orientation ?? "horizontal",
    limit: 3,
    timeoutMs: input.timeoutMs,
    fetchImpl: input.fetchImpl,
  });
  if (search.photos.length === 0) {
    return { imageUrl: null, error: search.error ?? "Pixabay returned no images." };
  }
  const first = search.photos[0];
  try {
    const dataUrl = await downloadPixabayImage(first.imageUrl, input.fetchImpl);
    return {
      imageUrl: dataUrl,
      model: `pixabay-${first.imageType || input.imageType || "photo"}`,
      note: first.photographer
        ? `Pixabay ${first.imageType} by ${first.photographer}.`
        : "Pixabay commercial-free image.",
    };
  } catch (error) {
    return {
      imageUrl: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function isUnsplashHost(host: string): boolean {
  return host === "images.unsplash.com" || host === "plus.unsplash.com" || host.endsWith(".unsplash.com");
}

export function isUnsplashImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && isUnsplashHost(url.hostname);
  } catch {
    return false;
  }
}

/** Provider 3: Unsplash stock photography (downloaded and embedded as base64). */
export async function requestUnsplashImage(input: {
  apiKey: string;
  query: string;
  orientation?: "landscape" | "portrait";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<ProviderAttemptResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) return { imageUrl: null, error: "Unsplash key is not configured." };
  const fetchImpl = input.fetchImpl ?? fetch;
  const timer = withTimeout(input.timeoutMs ?? 12_000);
  try {
    const params = new URLSearchParams({
      query: cleanStockQuery(input.query, 100),
      per_page: "1",
      orientation: input.orientation ?? "landscape",
    });
    const res = await fetchImpl(`https://api.unsplash.com/search/photos?${params.toString()}`, {
      method: "GET",
      headers: {
        Authorization: `Client-ID ${apiKey}`,
        "Accept-Version": "v1",
        Accept: "application/json",
      },
      signal: timer.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return { imageUrl: null, error: `Unsplash search failed (HTTP ${res.status}).` };
    }
    const data = (await res.json()) as {
      results?: { urls?: { regular?: string; full?: string }; user?: { name?: string } }[];
    };
    const first = data.results?.[0];
    const imageUrl = first?.urls?.regular ?? first?.urls?.full ?? "";
    if (!isUnsplashImageUrl(imageUrl)) {
      return { imageUrl: null, error: "Unsplash returned no usable photo." };
    }
    const dlRes = await fetchImpl(imageUrl, {
      method: "GET",
      headers: { Accept: "image/jpeg,image/png,image/webp,image/*" },
      signal: timer.signal,
      cache: "no-store",
    });
    if (!dlRes.ok) {
      return { imageUrl: null, error: `Unsplash photo download failed (HTTP ${dlRes.status}).` };
    }
    const mime = normalizeImageMime(dlRes.headers.get("content-type"));
    const bytes = Buffer.from(await dlRes.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      return { imageUrl: null, error: "Unsplash photo was empty or oversized." };
    }
    return {
      imageUrl: await toEmbeddedImageDataUri(bytes, mime ?? "image/jpeg"),
      model: "unsplash-editorial-photo",
      note: first?.user?.name
        ? `Unsplash photo by ${first.user.name}.`
        : "Unsplash editorial photo.",
    };
  } catch (error) {
    return {
      imageUrl: null,
      error: `Unsplash failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    timer.clear();
  }
}

/** Provider 4: Pollinations.ai (works keyless or with free enter.pollinations.ai key). */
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

/**
 * Free Media & AI Image Cascade:
 * 1. Cloudflare Workers AI (flux-1-schnell)
 * 2. Keyed Pollinations (if saved)
 * 3. Pixabay (photos + illustrations + vectors, embedded base64)
 * 4. Unsplash (stock photos, embedded base64)
 * 5. Keyless Pollinations fallback
 */
export async function generateImageFromPool(
  input: ImagePoolRequest,
): Promise<ImagePoolResult> {
  const credentials = input.credentials ?? {};
  const errors: string[] = [];
  const includePollinations = input.includePollinations !== false;
  const stockQuery = input.stockQuery || input.prompt;
  const orientation = input.orientation ?? "horizontal";

  const order: ImageProviderId[] =
    input.providerOverride && input.providerOverride !== "auto" && isImageProviderId(input.providerOverride)
      ? [
          input.providerOverride,
          ...IMAGE_POOL_ORDER.filter((id) => id !== input.providerOverride),
        ]
      : credentials.pollinations?.trim()
        ? ["cloudflare", "pollinations", "pixabay", "unsplash"]
        : ["cloudflare", "pixabay", "unsplash", "pollinations"];

  for (const provider of order) {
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

    if (provider === "pixabay") {
      const key = credentials.pixabay?.trim();
      if (!key) continue;
      const result = await requestPixabayImage({
        apiKey: key,
        query: stockQuery,
        imageType: input.imageType ?? "all",
        orientation,
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("pixabay"),
          provider: "pixabay",
          model: result.model ?? "pixabay",
          note: result.note,
          errors,
        };
      }
      if (result.error) errors.push(result.error);
      continue;
    }

    if (provider === "unsplash") {
      const key = credentials.unsplash?.trim();
      if (!key) continue;
      const result = await requestUnsplashImage({
        apiKey: key,
        query: stockQuery,
        orientation: orientation === "vertical" ? "portrait" : "landscape",
        fetchImpl: input.fetchImpl,
        timeoutMs: input.timeoutMs,
      });
      if (result.imageUrl) {
        return {
          imageUrl: result.imageUrl,
          source: sourceForImageProvider("unsplash"),
          provider: "unsplash",
          model: result.model ?? "unsplash-editorial-photo",
          note: result.note,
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
