import type { ThemeId } from "@/lib/types";
import { editorialArtworkDataUrl } from "./editorialArtwork";

export interface CoverRequest {
  title: string;
  subtitle: string;
  theme: ThemeId;
  targetBuyer?: string;
  niche?: string;
  cloudflare?: { accountId: string; apiToken: string } | null;
  fetchImpl?: typeof fetch;
}

export interface CoverResult {
  imageUrl: string;
  source: "flux" | "svg";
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

export function buildCoverArtPrompt(title: string, theme: ThemeId, niche?: string): string {
  return `Natural editorial cover photograph for a practical guide titled "${title}"${
    niche ? `, for people doing real work in ${niche}` : ""
  }. A quiet, tactile real-world scene: hands, tools, paper, a desk, or everyday objects that suggest focused work — no recognizable faces, no staged corporate stock photo. ${PALETTE_PROMPT[theme]}. Shot on 35mm film with natural imperfections, shallow depth of field, one strong focal subject in the upper right, calm negative space in the lower left for a title overlay, sophisticated magazine art direction, premium print quality. Absolutely no text, no letters, no numbers, no words, no typography, no logos, no watermarks, no user interface, no charts.`;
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
        body: JSON.stringify({ prompt: input.prompt, steps: 4 }),
        signal: controller.signal,
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return { imageUrl: null, error: `FLUX unavailable (HTTP ${res.status}).` };
    }

    const data = (await res.json()) as { result?: { image?: string } };
    const base64 = data.result?.image;
    if (!base64 || typeof base64 !== "string") {
      return { imageUrl: null, error: "FLUX returned no image." };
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

/**
 * Cover art with a guaranteed bespoke fallback. The fallback is deliberately
 * text-free geometric artwork: the print template overlays HTML typography.
 */
export async function generateCover(request: CoverRequest): Promise<CoverResult> {
  const fallback = (note?: string): CoverResult => ({
    imageUrl: editorialArtworkDataUrl({
      seed: `${request.title}:${request.theme}:cover`,
      theme: request.theme,
      aspect: "cover",
    }),
    source: "svg",
    model: "geometric-editorial-svg",
    note: note ?? "Bespoke geometric cover artwork generated at $0.",
  });

  if (!request.cloudflare?.accountId || !request.cloudflare.apiToken) return fallback();

  const result = await requestFluxImage({
    prompt: buildCoverArtPrompt(request.title, request.theme, request.niche),
    cloudflare: request.cloudflare,
    fetchImpl: request.fetchImpl,
  });

  if (!result.imageUrl) return fallback(result.error);

  return {
    imageUrl: result.imageUrl,
    source: "flux",
    model: FLUX_MODEL,
  };
}
