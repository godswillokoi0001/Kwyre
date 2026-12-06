import { apiViewer, errorResponse, okResponse, readJsonBody, apiStore } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const project = await store.getProject(auth.viewer.userId, id);
  if (!project) return errorResponse("Project not found.", 404);
  const chapters = await store.listChapters(auth.viewer.userId, id);
  return okResponse({ chapters });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const body = await readJsonBody<{ title?: unknown; summary?: unknown }>(request);
  const title = typeof body?.title === "string" ? body.title : "New Chapter";
  const summary = typeof body?.summary === "string" ? body.summary : "";
  try {
    const storeLookup1 = apiStore();
    if ("response" in storeLookup1) return storeLookup1.response;
    const chapter = await storeLookup1.store.addChapter(auth.viewer.userId, id, title, summary);
    return okResponse({ chapter }, 201);
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Add chapter failed.", 400);
  }
}