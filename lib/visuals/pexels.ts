export interface PexelsPhotoResult {
  imageUrl: string | null;
  photographer: string | null;
  error?: string;
}

const PEXELS_SEARCH = "https://api.pexels.com/v1/search";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = /^image\/(?:jpeg|jpg|png|webp)$/i;

interface PexelsPhoto {
  photographer?: string;
  src?: { large2x?: string; large?: string; original?: string; landscape?: string };
}

async function downloadImage(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ dataUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "image/jpeg,image/png,image/webp,image/*" },
    });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (type && !ALLOWED_TYPES.test(type)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
    const mime = ALLOWED_TYPES.test(type) ? type.toLowerCase() : "image/jpeg";
    return { dataUrl: `data:${mime};base64,${bytes.toString("base64")}` };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Free Pexels fallback for editorial photography. The photo is downloaded and
 * embedded as a data URL so the PDF never depends on a live image host.
 */
export async function searchPexelsPhoto(input: {
  apiKey: string;
  query: string;
  orientation?: "landscape" | "portrait" | "squarish";
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<PexelsPhotoResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) {
    return { imageUrl: null, photographer: null, error: "No Pexels API key is configured." };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 9_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const params = new URLSearchParams({
      query: input.query.replace(/\s+/g, " ").trim().slice(0, 120) || "editorial still life",
      per_page: "5",
      orientation: input.orientation ?? "landscape",
      size: "large",
    });
    const res = await fetchImpl(`${PEXELS_SEARCH}?${params.toString()}`, {
      method: "GET",
      headers: { Authorization: apiKey, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        imageUrl: null,
        photographer: null,
        error: `Pexels search failed (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as { photos?: PexelsPhoto[] };
    const photo = (data.photos ?? []).find((item) => {
      const src = item?.src;
      return Boolean(src?.large2x || src?.large || src?.original);
    });
    if (!photo) {
      return { imageUrl: null, photographer: null, error: "Pexels returned no usable photo." };
    }

    const candidate = photo.src?.large2x ?? photo.src?.large ?? photo.src?.original ?? "";
    if (!/^https?:\/\//i.test(candidate)) {
      return { imageUrl: null, photographer: null, error: "Pexels returned an invalid photo URL." };
    }

    const downloaded = await downloadImage(candidate, fetchImpl, timeoutMs);
    if (!downloaded) {
      return {
        imageUrl: null,
        photographer: photo.photographer ?? null,
        error: "Pexels photo could not be downloaded.",
      };
    }
    return { imageUrl: downloaded.dataUrl, photographer: photo.photographer ?? null };
  } catch (error) {
    return {
      imageUrl: null,
      photographer: null,
      error: `Pexels failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
