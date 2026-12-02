import { apiViewer, errorResponse, messageOf, okResponse } from "@/lib/api";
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
  try {
    const deleted = await getStore().deleteSideHustle(auth.viewer.userId, id);
    if (!deleted) return errorResponse("Side hustle project not found.", 404);
    return okResponse({ deletedId: id, deleted: id });
  } catch (error) {
    return errorResponse(messageOf(error), 500);
  }
}
