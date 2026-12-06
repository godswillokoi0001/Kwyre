import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";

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
  if (!project) return errorResponse("Side hustle project not found.", 404);
  return okResponse({ project });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = await readJsonBody<{ title?: unknown }>(request);
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
  if (!title) return errorResponse("Provide a package title.", 400);

  try {
    const storeLookup2 = apiStore();
    if ("response" in storeLookup2) return storeLookup2.response;
    const project = await storeLookup2.store.updateSideHustle(auth.viewer.userId, id, { title });
    return okResponse({ project });
  } catch (error) {
    return errorResponse(messageOf(error), 400);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  try {
    const storeLookup3 = apiStore();
    if ("response" in storeLookup3) return storeLookup3.response;
    const deleted = await storeLookup3.store.deleteSideHustle(auth.viewer.userId, id);
    if (!deleted) return errorResponse("Side hustle project not found.", 404);
    return okResponse({ deletedId: id, deleted: id });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
