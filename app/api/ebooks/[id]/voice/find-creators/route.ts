import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { discoverCreators, type CreatorPlatformFilter } from "@/lib/creators/discover";
import { searchYouTubeChannels } from "@/lib/creators/youtube";
import { runApifySearch } from "@/lib/search/apify";
import { emptySearchWarning, mergeWarnings } from "@/lib/search/warnings";
import { cascadeSearch } from "@/lib/search/webSearch";
import { getSearchKeys, resolveCredential } from "@/lib/settings";
import { isCreatorPlatform } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface FindCreatorsBody {
  niche?: unknown;
  platform?: unknown;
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

  const body = (await readJsonBody<FindCreatorsBody>(request)) ?? {};
  const fallbackNiche =
    project.nicheQuery ||
    project.selectedTopic ||
    project.outline?.title ||
    "";
  const niche =
    typeof body.niche === "string" && body.niche.trim().length >= 2
      ? body.niche.trim().slice(0, 140)
      : fallbackNiche.trim().slice(0, 140);

  if (niche.length < 2) {
    return errorResponse("Add a niche or topic to discover matching creators.", 400);
  }

  let platform: CreatorPlatformFilter = "any";
  if (typeof body.platform === "string" && body.platform !== "any") {
    if (!isCreatorPlatform(body.platform)) return errorResponse("Unknown platform.", 400);
    platform = body.platform;
  }

  const [searchKeys, youtubeCredential, savedCreators] = await Promise.all([
    getSearchKeys(auth.viewer.userId),
    resolveCredential(auth.viewer.userId, "youtube"),
    store.listCreators(auth.viewer.userId),
  ]);

  const searchWeb = async (query: string, count: number) => {
    const { results } = await cascadeSearch(query, searchKeys, count);
    if (searchKeys.apify && results.length < count) {
      try {
        const deeper = await runApifySearch(searchKeys.apify, query, Math.min(6, count), fetch, 5_000);
        const seen = new Set(results.map((item) => item.url));
        for (const result of deeper) {
          if (!seen.has(result.url)) {
            results.push(result);
            seen.add(result.url);
          }
        }
      } catch {
        // Apify is optional; ignore failures cleanly
      }
    }
    return results;
  };

  try {
    const outcome = await discoverCreators(
      {
        niche,
        platform,
        limit: 6,
        projectId: project.id,
      },
      {
        searchWeb,
        searchYouTube: youtubeCredential
          ? (query, count) =>
              searchYouTubeChannels({
                apiKey: youtubeCredential.apiKey,
                query,
                maxResults: count,
                timeoutMs: 9_000,
              })
          : undefined,
      },
    );

    const warnings = mergeWarnings(
      ...outcome.warnings,
      emptySearchWarning(searchKeys, outcome.creators.length),
    );

    return okResponse({
      niche,
      creators: outcome.creators.slice(0, 6),
      savedCreators: savedCreators.slice(0, 25),
      providersUsed: outcome.providersUsed,
      warnings,
    });
  } catch (error) {
    return errorResponse(messageOf(error) || "Creator discovery failed.", 502);
  }
}
