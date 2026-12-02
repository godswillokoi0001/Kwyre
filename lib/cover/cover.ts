import type { ThemeId } from "@/lib/types";
import { searchPexelsPhoto } from "@/lib/visuals/pexels";
import type { CoverLayoutId } from "./layouts";

export interface CoverRequest {
  title: string;
  subtitle: string;
  theme: ThemeId;
  targetBuyer?: string;
  niche?: string;
  layout?: CoverLayoutId;
  cloudflare?: { accountId: string; apiToken: string } | null;
  pexels?: string | null;
  fetchImpl?: typeof fetch;
}

export interface CoverResult {
  imageUrl: string;
  source: "flux" | "pexels" | "typographic";
  model: string;
  note?: string;
}

export const FLUX_MODEL = "@cf/black-forest-labs/flux-1-schnell";

const PALETTE_PROMPT: Record<ThemeId, string> = {
  editorial_serif:
    "warm cream, oatmeal and burnt sienna palette, soft window light, quiet still life on a worn wooden desk, 35mm film grain",
  modern_minimal:
    "off-white and deep forest green palette, clean architectural still life, crisp north-facing daylight, quiet Swiss composition, subtle film grain",
  bold_playbook:
    "deep green and mint palette, high-contrast documentary still life, directional daylight, tactile everyday materials, confident but unposed",
};

export function buildCoverArtPrompt(
  title: string,
  theme: ThemeId,
  niche?: string,
  layout: CoverLayoutId = "stripe_press",
  targetBuyer?: string,
): string {
  const artDirection: Record<CoverLayoutId, string> = {
    stripe_press:
      "Vertical 3:4 editorial still life, image weight in the upper half, calm low-detail negative space near the lower third for quiet title typography.",
    magazine_hero:
      "Vertical 3:4 cinematic hero image, a single vivid but natural focal detail slightly right of center, preserve a calm darker region across the lower quarter for restrained title typography.",
    bestseller_split:
      "Vertical 3:4 composed for a split cover: keep the left third visually quiet and low-detail for title typography, place the tactile subject on the right half.",
    dark_obsidian_playbook:
      "Vertical 3:4 sophisticated dark editorial still life, low-key charcoal shadows, a sculptural subject in the upper-right quadrant, generous calm negative space below.",
  };
  const nicheDirection = niche
    ? `Ground the visual story in authentic objects, tools, materials, and working environments specific to ${niche}; avoid generic symbols and clichés.`
    : "Ground the visual story in authentic working materials and specific tactile details, not generic business iconography.";
  const audienceDirection = targetBuyer
    ? `Make the visual feel credible and useful to ${targetBuyer}, not aspirational stock photography.`
    : "Make the visual feel credible, practical, and human, not aspirational stock photography.";
  return `Create the original photographic artwork only for a premium practical guide titled "${title}". ${nicheDirection} ${audienceDirection} ${artDirection[layout]} Quiet editorial art direction, one intentional focal subject, nuanced natural light, tactile material detail, considered negative space. ${PALETTE_PROMPT[theme]}. Publication-ready color and tonal range. Absolutely no text, no typography, and no symbols of any kind: no words, letters, glyphs, numbers, labels, signage, marks, logos, watermarks, or interface elements. No book imagery and no book edges: do not depict a book, book cover, book spine, page, paper stack, open book, publication, or printed sheet. No fake lettering or pseudo-type. Photographic only: no cartoon, no illustration, no 3D render, no flat vector graphic.`;
}

export interface FluxImageResult {
  imageUrl: string | null;
  error?: string;
}

/** Shared Workers AI call for covers and chapter feature art. */
export async function requestFluxImage(input: {
  prompt: string;
  cloudflare: { accountId: string; apiToken: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<FluxImageResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 25_000);

  try {
    // flux-1-schnell accepts only prompt + steps over the REST API. Anything
    // else (width, height, seed) is rejected as invalid input, and a prompt past
    // the model window loses its trailing "no text" guard, so both are clamped
    // here instead of being trusted from callers.
    const prompt = input.prompt.replace(/\s+/g, " ").trim().slice(0, 2_000);
    const res = await fetchImpl(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        input.cloudflare.accountId,
      )}/ai/run/${FLUX_MODEL}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.cloudflare.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt, steps: 4 }),
        signal: controller.signal,
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return { imageUrl: null, error: `FLUX unavailable (HTTP ${res.status}).` };
    }

    // Workers AI can answer 200 with { success: false, errors: [...] }: the
    // reason used to be swallowed as "returned no image", which hid expired
    // tokens and neuron quota errors from the Design tab.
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
    return { imageUrl: `data:image/jpeg;base64,${base64}` };
  } catch (error) {
    return {
      imageUrl: null,
      error: `FLUX failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

function pexelsCoverQuery(request: CoverRequest): string {
  const niche = (request.niche ?? "").replace(/[^\p{L}\p{N}\s]/gu, " ").trim();
  const layout = request.layout ?? "stripe_press";
  const mood =
    layout === "dark_obsidian_playbook"
      ? "low key dark editorial still life"
      : layout === "bestseller_split"
        ? "quiet desk editorial still life"
        : "natural light editorial still life";
  return `${niche || request.title} ${mood}`.replace(/\s+/g, " ").trim().slice(0, 110);
}

/**
 * Cover art chain: Cloudflare FLUX → Pexels editorial photo → a deliberately
 * typographic cover. Nothing here draws clip-art SVG into the PDF.
 */
export async function generateCover(request: CoverRequest): Promise<CoverResult> {
  const fallback = (note?: string): CoverResult => ({
    imageUrl: "",
    source: "typographic",
    model: "typographic-cover",
    note:
      note ??
      "No photo was generated, so the cover uses clean typography on the matched palette.",
  });

  let fluxError: string | undefined;
  if (request.cloudflare?.accountId && request.cloudflare.apiToken) {
    const result = await requestFluxImage({
      prompt: buildCoverArtPrompt(
        request.title,
        request.theme,
        request.niche,
        request.layout,
        request.targetBuyer,
      ),
      cloudflare: request.cloudflare,
      fetchImpl: request.fetchImpl,
    });
    if (result.imageUrl) {
      return { imageUrl: result.imageUrl, source: "flux", model: FLUX_MODEL };
    }
    fluxError = result.error;
  }

  if (request.pexels?.trim()) {
    const photo = await searchPexelsPhoto({
      apiKey: request.pexels,
      query: pexelsCoverQuery(request),
      orientation: "portrait",
      fetchImpl: request.fetchImpl,
    });
    if (photo.imageUrl) {
      return {
        imageUrl: photo.imageUrl,
        source: "pexels",
        model: "pexels-editorial-photo",
        note: photo.photographer
          ? `Pexels editorial photo by ${photo.photographer}. Title and type stay live HTML.`
          : "Pexels editorial photo. Title and type stay live HTML.",
      };
    }
    return fallback(
      [fluxError, photo.error].filter(Boolean).join(" ") || undefined,
    );
  }

  return fallback(fluxError);
}
