import { apiViewer, errorResponse, apiStore } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  if (!project || project.moduleType !== "shorts") {
    return errorResponse("Shorts project not found.", 404);
  }
  const srt = project.output?.srt;
  if (typeof srt !== "string" || !srt.trim()) {
    return errorResponse("Assemble the scene visuals first to generate captions.", 400);
  }

  return new Response(srt, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="captions-${project.id.slice(0, 8)}.srt"`,
      "Cache-Control": "no-store",
    },
  });
}
