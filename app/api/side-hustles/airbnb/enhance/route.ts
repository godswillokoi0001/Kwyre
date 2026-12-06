import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import {
  buildAirbnbOutreach,
  buildAirbnbTitle,
  decodePhoto,
  enhanceListingPhoto,
} from "@/lib/sideHustles/airbnb";
import { getCloudflareCredential } from "@/lib/settings";
import type { SideHustleProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface EnhanceBody {
  photos?: unknown;
  location?: unknown;
  projectId?: unknown;
  useCloudflare?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<EnhanceBody>(request)) ?? {};
  const raw = Array.isArray(body.photos) ? body.photos.slice(0, 10) : [];
  const buffers = raw.map(decodePhoto);
  const valid = buffers.filter((buffer): buffer is Buffer => Boolean(buffer));

  if (valid.length === 0) {
    return errorResponse(
      "Add 1–10 JPG, PNG, or WebP listing photos. Each photo must be under 8 MB.",
      400,
    );
  }

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const existing =
    typeof body.projectId === "string" && body.projectId.trim()
      ? await store.getSideHustle(auth.viewer.userId, body.projectId.trim())
      : null;
  if (existing && existing.moduleType !== "airbnb") {
    return errorResponse("That project belongs to a different studio.", 400);
  }

  const useCloudflare = body.useCloudflare === true;
  const cloudflare = useCloudflare ? await getCloudflareCredential(auth.viewer.userId) : null;

  try {
    const enhanced: Awaited<ReturnType<typeof enhanceListingPhoto>>[] = [];
    for (let offset = 0; offset < valid.length; offset += 4) {
      const batch = valid.slice(offset, offset + 4);
      const results = await Promise.all(
        batch.map((buffer) =>
          enhanceListingPhoto(buffer, {
            cloudflare,
            useCloudflare: Boolean(cloudflare),
            timeoutMs: 4_500,
          }),
        ),
      );
      enhanced.push(...results);
    }

    const photos = enhanced.map((photo, index) => ({
      index: index + 1,
      before: photo.beforeDataUrl,
      after: photo.afterDataUrl,
      analysis: photo.analysis,
      recipe: photo.recipe,
      source: photo.source,
      note: photo.note,
    }));

    const issues = Array.from(
      new Set(enhanced.flatMap((photo) => photo.analysis.issues)),
    ).slice(0, 4);
    const averageScore = Math.round(
      enhanced.reduce((sum, photo) => sum + photo.analysis.score, 0) / enhanced.length,
    );

    const location = typeof body.location === "string" ? body.location.trim().slice(0, 120) : "";
    const title = existing?.title || buildAirbnbTitle(location);
    const previousOutput = (existing?.output ?? {}) as Record<string, unknown>;
    const output: Record<string, unknown> = {
      ...previousOutput,
      location,
      photos,
      summary: {
        count: photos.length,
        averageScore,
        issues,
        enhancedAt: new Date().toISOString(),
        cloudflare: enhanced.some((photo) => photo.source === "cloudflare"),
      },
    };

    const outreachCopy = buildAirbnbOutreach({
      location,
      photoCount: photos.length,
      issues,
    });

    const input = { location, photoCount: photos.length, useCloudflare };

    const project: SideHustleProject = existing
      ? await store.updateSideHustle(auth.viewer.userId, existing.id, {
          title,
          status: "ready",
          input,
          output,
          outreachCopy,
        })
      : await store.createSideHustle(auth.viewer.userId, {
          moduleType: "airbnb",
          title,
          input,
        }).then((created) =>
          store.updateSideHustle(auth.viewer.userId, created.id, {
            status: "ready",
            output,
            outreachCopy,
          }),
        );

    return okResponse({
      project,
      cloudflare: Boolean(cloudflare),
      skipped: raw.length - valid.length,
    });
  } catch (error) {
    return errorResponse(`Photo enhancement failed. ${messageOf(error)}`, 502);
  }
}
