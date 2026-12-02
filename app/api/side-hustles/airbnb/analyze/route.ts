import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody } from "@/lib/api";
import { analyzePhotoBuffer, decodePhoto, type PhotoAnalysis } from "@/lib/sideHustles/airbnb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface AnalyzeBody {
  photos?: unknown;
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<AnalyzeBody>(request)) ?? {};
  const raw = Array.isArray(body.photos) ? body.photos.slice(0, 10) : [];
  const decoded = raw
    .map((value, index) => ({ index, buffer: decodePhoto(value) }))
    .filter((item): item is { index: number; buffer: Buffer } => Boolean(item.buffer));

  if (decoded.length === 0) {
    return errorResponse(
      "Add 1–10 JPG, PNG, or WebP listing photos. Each photo must be under 8 MB.",
      400,
    );
  }

  try {
    const analyses: { index: number; analysis: PhotoAnalysis }[] = [];
    for (let offset = 0; offset < decoded.length; offset += 3) {
      const batch = decoded.slice(offset, offset + 3);
      const results = await Promise.all(
        batch.map(async (item) => ({
          index: item.index,
          analysis: await analyzePhotoBuffer(item.buffer),
        })),
      );
      analyses.push(...results);
    }

    return okResponse({
      analyses,
      analyzed: analyses.length,
      skipped: raw.length - decoded.length,
    });
  } catch (error) {
    return errorResponse(`Photo analysis failed. ${messageOf(error)}`, 502);
  }
}
