import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { requestFluxImage } from "@/lib/cover/cover";
import {
  AD_SYSTEM,
  buildAdOutreach,
  buildAdPrompt,
  buildAdSvg,
  buildAdTitle,
  fallbackAdCreative,
  normalizeAdCreative,
  type AdCreativeInput,
} from "@/lib/sideHustles/ads";
import { LLMGateway } from "@/lib/llm/gateway";
import { getCloudflareCredential, getGatewayKeys } from "@/lib/settings";
import type { SideHustleProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface RemakeBody {
  business?: unknown;
  niche?: unknown;
  offer?: unknown;
  weakAd?: unknown;
  projectId?: unknown;
}

function inputOf(body: RemakeBody): AdCreativeInput {
  return {
    business: typeof body.business === "string" ? body.business.trim().slice(0, 80) : "",
    niche: typeof body.niche === "string" ? body.niche.trim().slice(0, 80) : "",
    offer: typeof body.offer === "string" ? body.offer.trim().slice(0, 60) : "",
    weakAd: typeof body.weakAd === "string" ? body.weakAd.trim().slice(0, 500) : "",
  };
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<RemakeBody>(request)) ?? {};
  const input = inputOf(body);
  if (!input.business && !input.niche) {
    return errorResponse("Add the business name or the local service niche.", 400);
  }

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const existing =
    typeof body.projectId === "string" && body.projectId.trim()
      ? await store.getSideHustle(auth.viewer.userId, body.projectId.trim())
      : null;
  if (existing && existing.moduleType !== "ads") {
    return errorResponse("That project belongs to a different studio.", 400);
  }

  let creative = fallbackAdCreative(input);
  let source: "ai" | "template" = "template";
  let note = "No AI key configured, so the ad was built from your inputs at $0.";

  const gateway = new LLMGateway({
    keys: await getGatewayKeys(auth.viewer.userId),
    log: (entry) => store.logExecution(auth.viewer.userId, entry),
    maxAttempts: 3,
    attemptTimeoutMs: 9_000,
  });

  if (gateway.configured) {
    try {
      const { data } = await gateway.completeJSON<unknown>({
        taskName: "write",
        system: AD_SYSTEM,
        prompt: buildAdPrompt(input),
        maxTokens: 900,
        timeoutMs: 10_000,
        projectId: existing?.id ?? null,
      });
      creative = normalizeAdCreative(data, input);
      source = "ai";
      note = "Ad copy written by your configured AI engine and sanitized for claims and placeholders.";
    } catch (error) {
      note = `AI copy was unavailable (${messageOf(error)}). The ad was built from your inputs instead.`;
    }
  }

  const cloudflare = await getCloudflareCredential(auth.viewer.userId);
  let backgroundDataUrl: string | null = null;
  let backgroundNote = "Clean vector background (no image key needed).";
  if (cloudflare) {
    try {
      const result = await requestFluxImage({
        prompt: `${creative.backgroundPrompt}. Absolutely no text, no letters, no numbers, no logos, no watermarks, no user interface.`,
        cloudflare,
        timeoutMs: 11_000,
      });
      if (result.imageUrl) {
        backgroundDataUrl = result.imageUrl;
        backgroundNote = "Background generated with Cloudflare FLUX, with no embedded text.";
      } else if (result.error) {
        backgroundNote = `FLUX unavailable: ${result.error} Using the vector background instead.`;
      }
    } catch (error) {
      backgroundNote = `FLUX unavailable: ${messageOf(error)}. Using the vector background instead.`;
    }
  }

  try {
    const frames = {
      square: buildAdSvg(creative, "square", backgroundDataUrl),
      story: buildAdSvg(creative, "story", backgroundDataUrl),
    };
    const title = existing?.title || buildAdTitle(input);
    const previousOutput = (existing?.output ?? {}) as Record<string, unknown>;
    const output: Record<string, unknown> = {
      ...previousOutput,
      creative,
      before: input.weakAd,
      source,
      note,
      background: {
        source: backgroundDataUrl ? "flux" : "svg",
        dataUrl: backgroundDataUrl,
        note: backgroundNote,
      },
      frames: {
        square: { format: frames.square.format, width: frames.square.width, height: frames.square.height, svg: frames.square.svg },
        story: { format: frames.story.format, width: frames.story.width, height: frames.story.height, svg: frames.story.svg },
      },
      generatedAt: new Date().toISOString(),
    };

    const outreachCopy = buildAdOutreach(creative);
    const project: SideHustleProject = existing
      ? await store.updateSideHustle(auth.viewer.userId, existing.id, {
          title,
          status: "ready",
          input: { ...input },
          output,
          outreachCopy,
        })
      : await store
          .createSideHustle(auth.viewer.userId, {
            moduleType: "ads",
            title,
            input: { ...input },
          })
          .then((created) =>
            store.updateSideHustle(auth.viewer.userId, created.id, {
              status: "ready",
              output,
              outreachCopy,
            }),
          );

    return okResponse({ project, source, note, background: output.background });
  } catch (error) {
    return errorResponse(`Ad remake failed. ${messageOf(error)}`, 502);
  }
}
