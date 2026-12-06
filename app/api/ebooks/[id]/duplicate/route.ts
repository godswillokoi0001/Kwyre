import { apiViewer, errorResponse, okResponse, apiStore } from "@/lib/api";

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
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const project = await storeLookup1.store.duplicateProject(auth.viewer.userId, id);
    return okResponse({ project }, 201);
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Duplicate failed.", 404);
  }
}