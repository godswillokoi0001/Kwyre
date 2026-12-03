import { apiViewer, errorResponse, okResponse, readJsonBody } from "@/lib/api";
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
  const store = getStore();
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
    const chapter = await getStore().addChapter(auth.viewer.userId, id, title, summary);
    return okResponse({ chapter }, 201);
  } catch (error) {
    return errorResponse(error instanceof Error ? error.message : "Add chapter failed.", 400);
  }
}