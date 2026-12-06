import { apiViewer, okResponse, readJsonBody, apiStore } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;
  const storeLookup = apiStore();
  if ("response" in storeLookup) return storeLookup.response;
  const store = storeLookup.store;
  const projects = await store.listProjects(auth.viewer.userId);
  return okResponse({ projects, mode: store.mode });
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = await readJsonBody<{ nicheQuery?: unknown }>(request);
  const nicheQuery =
    typeof body?.nicheQuery === "string" ? body.nicheQuery.trim().slice(0, 160) : null;

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const project = await store.createProject(auth.viewer.userId, { nicheQuery });
  return okResponse({ project, mode: store.mode }, 201);
}
