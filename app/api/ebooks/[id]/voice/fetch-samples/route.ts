import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { cascadeSearch } from "@/lib/search/webSearch";
import { getSearchKeys } from "@/lib/settings";
import { fetchCreatorWritingSamples } from "@/lib/voice/fetchCreatorSamples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

interface FetchSamplesBody {
  handle?: unknown;
  name?: unknown;
  platform?: unknown;
  profileUrl?: unknown;
  bioSnippet?: unknown;
  niche?: unknown;
}

export async function POST(
  request: Request,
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

  const body = (await readJsonBody<FetchSamplesBody>(request)) ?? {};
  const searchKeys = await getSearchKeys(auth.viewer.userId);

  try {
    const result = await fetchCreatorWritingSamples(
      {
        handle: typeof body.handle === "string" ? body.handle : "",
        name: typeof body.name === "string" ? body.name : "",
        platform: typeof body.platform === "string" ? body.platform : "",
        profileUrl: typeof body.profileUrl === "string" ? body.profileUrl : "",
        bioSnippet: typeof body.bioSnippet === "string" ? body.bioSnippet : "",
        niche:
          typeof body.niche === "string" && body.niche.trim()
            ? body.niche.trim()
            : project.selectedTopic ?? project.nicheQuery ?? project.outline?.title ?? "",
      },
      {
        searchWeb: (query, count) =>
          cascadeSearch(query, searchKeys, count).then((outcome) => outcome.results),
      },
    );

    return okResponse({ ...result });
  } catch (error) {
    return errorResponse(messageOf(error) || "Could not load public creator samples.", 502);
  }
}
