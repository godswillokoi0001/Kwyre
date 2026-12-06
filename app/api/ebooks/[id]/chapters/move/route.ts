import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = await readJsonBody<{ chapterIndex?: unknown; direction?: unknown }>(request);
  const index = Number(body?.chapterIndex);
  const direction = body?.direction === "up" || body?.direction === "down" ? body.direction : null;
  if (!Number.isInteger(index) || index < 1 || !direction) {
    return errorResponse("Provide chapterIndex and direction (up/down).", 400);
  }
  try {
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const chapters = await storeLookup1.store.moveChapter(auth.viewer.userId, id, index, direction);
    return okResponse({ chapters });
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Move failed.", 400);
  }
}