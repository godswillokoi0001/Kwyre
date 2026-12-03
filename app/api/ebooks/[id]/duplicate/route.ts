import { apiViewer, errorResponse, okResponse } from "@/lib/api";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  try {
    const project = await getStore().duplicateProject(auth.viewer.userId, id);
    return okResponse({ project }, 201);
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Duplicate failed.", 404);
  }
}