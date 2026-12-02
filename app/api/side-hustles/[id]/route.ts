import { apiViewer, errorResponse, okResponse } from "@/lib/api";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const project = await getStore().getSideHustle(auth.viewer.userId, id);
  if (!project) return errorResponse("Side hustle project not found.", 404);
  return okResponse({ project });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const store = getStore();
  const project = await store.getSideHustle(auth.viewer.userId, id);
  if (!project) return errorResponse("Side hustle project not found.", 404);
  await store.deleteSideHustle(auth.viewer.userId, id);
  return okResponse({ deleted: id });
}
