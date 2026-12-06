import { apiViewer, errorResponse, messageOf, apiStore } from "@/lib/api";
import { renderAdFramePng, type AdFormat } from "@/lib/sideHustles/ads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface StoredFrame {
  svg?: unknown;
  width?: unknown;
  height?: unknown;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  const storeLookup1 = apiStore();

  if ("response" in storeLookup1) return storeLookup1.response;

  const project = await storeLookup1.store.getSideHustle(auth.viewer.userId, id);
  if (!project || project.moduleType !== "ads") {
    return errorResponse("Ad project not found.", 404);
  }

  const url = new URL(request.url);
  const format: AdFormat = url.searchParams.get("format") === "story" ? "story" : "square";
  const frames = (project.output?.frames ?? {}) as Record<string, StoredFrame | undefined>;
  const stored = frames[format];
  const svg = typeof stored?.svg === "string" ? stored.svg : "";
  if (!svg) {
    return errorResponse(`No ${format} frame exists yet. Remake the ad first.`, 404);
  }

  const frame = {
    format,
    width: Number(stored?.width ?? 1_080) || 1_080,
    height: Number(stored?.height ?? (format === "square" ? 1_080 : 1_920)) || 1_080,
    svg,
  };

  try {
    const png = await renderAdFramePng(frame);
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": `attachment; filename="ad-${format}-${project.id.slice(0, 8)}.png"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    // SVG is still a clean, downloadable vector frame when rasterizing fails.
    return new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Disposition": `attachment; filename="ad-${format}-${project.id.slice(0, 8)}.svg"`,
        "X-Render-Note": messageOf(error).slice(0, 160),
        "Cache-Control": "no-store",
      },
    });
  }
}
