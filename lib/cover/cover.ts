import type { EditorialArchetypeId, ThemeId, VisualAssetSource } from "@/lib/types";
import {
  CLOUDFLARE_FLUX_MODEL,
  cleanStockQuery,
  generateImageFromPool,
  requestCloudflareFluxImage,
  type ImagePoolCredentials,
  type ImageProviderId,
} from "@/lib/media/imagePool";
import { buildImageContext, evaluateStockQuery } from "@/lib/media/relevance";
import type { CoverLayoutId } from "./layouts";

export interface CoverRequest {
  title: string;
  subtitle: string;
  theme: ThemeId;
  archetype?: EditorialArchetypeId;
  targetBuyer?: string;
  niche?: string;
  layout?: CoverLayoutId;
  cloudflare?: { accountId: string; apiToken: string } | null;
  pixabay?: string | null;
  unsplash?: string | null;
  pollinations?: string | null;
  providerOverride?: ImageProviderId | "auto" | null;
  includePollinations?: boolean;
  fetchImpl?: typeof fetch;
}

export interface CoverResult {
  imageUrl: string;
  source: VisualAssetSource;
  model: string;
  note?: string;
}

export const FLUX_MODEL = CLOUDFLARE_FLUX_MODEL;

const PALETTE_PROMPT: Record<ThemeId, string> = {
  editorial_serif:
    "warm cream, oatmeal and burnt sienna palette, soft window light, quiet still life on a worn wooden desk, 35mm film grain",
  modern_minimal:
    "off-white and deep forest green palette, clean architectural still life, crisp north-facing daylight, quiet Swiss composition, subtle film grain",
  bold_playbook:
    "deep green and mint palette, high-contrast documentary still life, directional daylight, tactile everyday materials, confident but unposed",
};

const ARCHETYPE_ART_DIRECTION: Record<EditorialArchetypeId, string> = {
  glossy_magazine:
    "Full-bleed Kinfolk and Monocle magazine cover photography, moody directional lighting, rich dark shadow gradient across the lower third as calm negative space for oversized serif masthead typography.",
  modern_playbook:
    "Architectural studio still life or refined geometric composition on deep obsidian and slate surfaces, crisp tactile precision, balanced lower-frame negative space, Stripe Press aesthetic.",
  editorial_monograph:
    "Museum-grade fine art still life on warm stone and alabaster surfaces, soft diffused natural gallery light, timeless calm composition with generous breathing room.",
  bold_bestseller:
    "High-impact vivid editorial poster photography, dramatic contrast and striking single focal subject built to read clearly even at small store thumbnail sizes, calm negative space for bold display headlines.",
  visual_zine:
    "Dynamic contemporary creative studio photography, rich tactile colors and strong asymmetric focal subject framed cleanly on the left side with negative space for modern editorial contrast.",
};

export function buildCoverArtPrompt(
  title: string,
  theme: ThemeId,
  niche?: string,
  layout: CoverLayoutId = "stripe_press",
  targetBuyer?: string,
  archetype?: EditorialArchetypeId,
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
  const compositionDirection = archetype
    ? ARCHETYPE_ART_DIRECTION[archetype]
    : artDirection[layout];
  const nicheDirection = niche
    ? `Ground the visual story in authentic objects, tools, materials, and working environments specific to ${niche}; avoid generic symbols and clichés.`
    : "Ground the visual story in authentic working materials and specific tactile details, not generic business iconography.";
  const audienceDirection = targetBuyer
    ? `Make the visual feel credible and useful to ${targetBuyer}, not aspirational stock photography.`
    : "Make the visual feel credible, practical, and human, not aspirational stock photography.";
  return `Create the original photographic artwork only for a premium publication titled "${title}". ${nicheDirection} ${audienceDirection} ${compositionDirection} Quiet editorial art direction, one intentional focal subject, nuanced natural light, tactile material detail, considered negative space. ${PALETTE_PROMPT[theme]}. Publication-ready color and tonal range. Absolutely no text, no typography, and no symbols of any kind: no words, letters, glyphs, numbers, labels, signage, marks, logos, watermarks, or interface elements. No book imagery and no book edges: do not depict a book, book cover, book spine, page, paper stack, open book, publication, or printed sheet. No fake lettering or pseudo-type. Photographic only: no cartoon, no illustration, no 3D render, no flat vector graphic.`;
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
  const result = await requestCloudflareFluxImage(input);
  return { imageUrl: result.imageUrl, error: result.error };
}

/**
 * Cover art chain: Cloudflare FLUX -> Pixabay -> Unsplash -> Pollinations ->
 * typographic cover fallback.
 */
export async function generateCover(request: CoverRequest): Promise<CoverResult> {
  const fallback = (note?: string): CoverResult => ({
    imageUrl: "",
    source: "typographic",
    model: "typographic-cover",
    note:
      note ??
      "No image was generated, so the cover uses clean typography on the matched palette.",
  });

  const credentials: ImagePoolCredentials = {
    cloudflare: request.cloudflare,
    pixabay: request.pixabay,
    unsplash: request.unsplash,
    pollinations: request.pollinations,
  };

  // Stock cover photography must belong to the subject. The subject words come
  // from the title and niche; a query that only names generic objects is not
  // sent to a stock library at all.
  const subjectText = `${request.title} ${request.niche ?? ""} ${request.subtitle}`.trim();
  const stockQuery = `${request.niche || request.title} ${request.title}`.trim();
  const stockVerdict = evaluateStockQuery(
    stockQuery,
    buildImageContext({
      subject: subjectText,
      niche: request.niche,
      audience: request.targetBuyer,
      chapterTitle: request.title,
      purpose: "cover",
    }),
  );

  const result = await generateImageFromPool({
    prompt: buildCoverArtPrompt(
      request.title,
      request.theme,
      request.niche,
      request.layout,
      request.targetBuyer,
      request.archetype,
    ),
    stockQuery: stockVerdict.accepted ? cleanStockQuery(stockVerdict.query) : "",
    allowStock: stockVerdict.accepted,
    imageType: "photo",
    orientation: "vertical",
    width: 1024,
    height: 1280,
    credentials,
    providerOverride: request.providerOverride,
    includePollinations: request.includePollinations,
    fetchImpl: request.fetchImpl,
  });

  if (result.imageUrl && result.source) {
    return {
      imageUrl: result.imageUrl,
      source: result.source,
      model: result.model ?? "image-pool",
      note:
        result.note ??
        (result.errors.length > 0
          ? `Recovered via failover (${result.errors.join("; ")}).`
          : undefined),
    };
  }

  return fallback(result.errors.join(" ") || undefined);
}
