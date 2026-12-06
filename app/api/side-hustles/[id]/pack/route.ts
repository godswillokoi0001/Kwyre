import { apiViewer, errorResponse, messageOf, apiStore } from "@/lib/api";
import { buildSideHustlePack } from "@/lib/sideHustles/pack";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;

  const storeLookup1 = apiStore();

  if ("response" in storeLookup1) return storeLookup1.response;

  const project = await storeLookup1.store.getSideHustle(auth.viewer.userId, id);
  if (!project) return errorResponse("Side hustle project not found.", 404);

  try {
    const pack = await buildSideHustlePack(project);
    return new Response(new Uint8Array(pack.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${pack.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(`Could not build the download pack. ${messageOf(error)}`, 502);
  }
}
