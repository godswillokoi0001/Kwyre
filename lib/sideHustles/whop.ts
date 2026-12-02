import type {
  SideHustleModule,
  SideHustleProject,
  SideHustleWhopState,
} from "@/lib/types";
import {
  clampPrice,
  normalizeCurrency,
  publishWhopProduct,
  type WhopProductDraft,
} from "@/lib/whop/listing";

export const SIDE_HUSTLE_DEFAULT_PRICES: Record<SideHustleModule, number> = {
  airbnb: 49,
  ads: 99,
  shorts: 149,
};

function outputRecord(project: SideHustleProject): Record<string, unknown> {
  return project.output ?? {};
}

function photoCount(project: SideHustleProject): number {
  const photos = outputRecord(project).photos;
  return Array.isArray(photos) ? photos.length : 0;
}

export function buildSideHustleDraft(
  project: SideHustleProject,
  priceInput?: unknown,
  currencyInput?: unknown,
): WhopProductDraft {
  const price = clampPrice(priceInput, SIDE_HUSTLE_DEFAULT_PRICES[project.moduleType]);
  const currency = normalizeCurrency(currencyInput);
  const output = outputRecord(project);
  const script = output.script as Record<string, unknown> | undefined;

  if (project.moduleType === "airbnb") {
    const count = photoCount(project);
    return {
      title: project.title.slice(0, 80),
      description: `A ${count || "complete"} photo before/after pack for a short-term rental listing.

Each enhanced photo is brightened, white-balanced, and sharpened for listing grids, with the actual room layout preserved. The pack also includes a host outreach script and the editing recipe used.

No staged furniture, no invented views, no claims about occupancy or revenue.`,
      accessNote: "Instant digital download: enhanced JPEGs, original references, and the outreach script.",
      price,
      currency,
    };
  }

  if (project.moduleType === "ads") {
    return {
      title: project.title.slice(0, 80),
      description: `A local-service static ad package built from a real offer.

Includes a square 1080×1080 frame, a 1080×1920 story frame, the primary social caption, and the source copy. Typography is rendered as clean vector text, not baked into AI art.

No invented reviews, prices, guarantees, or business claims.`,
      accessNote: "Instant download: square PNG, story PNG, caption, and the source copy.",
      price,
      currency,
    };
  }

  return {
    title: project.title.slice(0, 80),
    description: `A faceless vertical Short package for "${String(script?.title ?? project.title)}".

Includes the 30–45 second retention script, six scene visuals (Cloudflare FLUX, Pixabay, Unsplash, Pollinations, or clean storyboard art), a production sheet, and a standard .srt caption file.

No invented statistics or promises about reach.`,
    accessNote: "Instant download: script, scene stills, .srt captions, and the production sheet.",
    price,
    currency,
  };
}

export function readWhopState(output: Record<string, unknown> | null): SideHustleWhopState | null {
  const value = output?.whop;
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  return {
    mode: record.mode === "live" ? "live" : "preview",
    status:
      record.status === "published"
        ? "published"
        : record.status === "needs_attention"
          ? "needs_attention"
          : "preview",
    price: Number(record.price ?? 0) || 0,
    currency: typeof record.currency === "string" ? record.currency : "usd",
    productId: typeof record.productId === "string" ? record.productId : null,
    storeUrl: typeof record.storeUrl === "string" ? record.storeUrl : null,
    checkoutUrl: typeof record.checkoutUrl === "string" ? record.checkoutUrl : null,
    note: typeof record.note === "string" ? record.note : null,
    pushedAt: typeof record.pushedAt === "string" ? record.pushedAt : null,
  };
}

export function previewWhopState(draft: WhopProductDraft, note: string): SideHustleWhopState {
  return {
    mode: "preview",
    status: "preview",
    price: draft.price,
    currency: draft.currency,
    productId: null,
    storeUrl: null,
    checkoutUrl: null,
    note,
    pushedAt: new Date().toISOString(),
  };
}

/**
 * Pushes a side-hustle package to Whop when a key exists. Without a key it saves
 * an honest staged preview: no product id, no invented store or checkout URL.
 */
export async function pushSideHustleToWhop(input: {
  project: SideHustleProject;
  apiKey: string | null;
  price?: unknown;
  currency?: unknown;
  fetchImpl?: typeof fetch;
}): Promise<{ state: SideHustleWhopState; published: boolean }> {
  const draft = buildSideHustleDraft(input.project, input.price, input.currency);

  if (!input.apiKey) {
    return {
      state: previewWhopState(
        draft,
        "Staged preview only. Add a Whop API key in Settings → Whop Store, then push again to publish.",
      ),
      published: false,
    };
  }

  try {
    const result = await publishWhopProduct({
      apiKey: input.apiKey,
      draft,
      timeoutMs: 10_000,
      fetchImpl: input.fetchImpl,
    });
    if (!result.ok) {
      return {
        state: {
          mode: "preview",
          status: "needs_attention",
          price: draft.price,
          currency: draft.currency,
          productId: null,
          storeUrl: null,
          checkoutUrl: null,
          note: `${result.error} The package is saved locally; nothing was published.`,
          pushedAt: new Date().toISOString(),
        },
        published: false,
      };
    }
    return {
      state: {
        mode: "live",
        status: "published",
        price: draft.price,
        currency: draft.currency,
        productId: result.productId || null,
        storeUrl: result.storeUrl,
        checkoutUrl: result.checkoutUrl,
        note: result.note,
        pushedAt: new Date().toISOString(),
      },
      published: true,
    };
  } catch (error) {
    return {
      state: {
        mode: "preview",
        status: "needs_attention",
        price: draft.price,
        currency: draft.currency,
        productId: null,
        storeUrl: null,
        checkoutUrl: null,
        note: `Whop push failed: ${error instanceof Error ? error.message : String(error)}. Saved locally only.`,
        pushedAt: new Date().toISOString(),
      },
      published: false,
    };
  }
}
