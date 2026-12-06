import { apiViewer, errorResponse, messageOf, okResponse, readJsonBody, apiStore } from "@/lib/api";
import { discoverCreators, type CreatorPlatformFilter } from "@/lib/creators/discover";
import { searchYouTubeChannels } from "@/lib/creators/youtube";
import { isCreatorPlatform } from "@/lib/types";
import { runApifySearch } from "@/lib/search/apify";
import { emptySearchWarning, mergeWarnings } from "@/lib/search/warnings";
import { cascadeSearch } from "@/lib/search/webSearch";
import { getSearchKeys, resolveCredential } from "@/lib/settings";
import { clampInt } from "@/lib/text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface DiscoverBody {
  niche?: unknown;
  platform?: unknown;
  minFollowers?: unknown;
  maxFollowers?: unknown;
  limit?: unknown;
  projectId?: unknown;
}

function optionalCount(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(100_000_000, Math.round(num));
}

export async function POST(request: Request) {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const body = (await readJsonBody<DiscoverBody>(request)) ?? {};
  const niche = typeof body.niche === "string" ? body.niche.trim().slice(0, 160) : "";
  if (niche.length < 2) return errorResponse("Add a niche or topic to search.", 400);

  let platform: CreatorPlatformFilter = "any";
  if (typeof body.platform === "string" && body.platform !== "any") {
    if (!isCreatorPlatform(body.platform)) return errorResponse("Unknown platform.", 400);
    platform = body.platform;
  }

  const minFollowers = optionalCount(body.minFollowers);
  const maxFollowers = optionalCount(body.maxFollowers);
  if (minFollowers !== null && maxFollowers !== null && minFollowers > maxFollowers) {
    return errorResponse("The follower minimum is higher than the maximum.", 400);
  }

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  let projectId: string | null = null;
  if (typeof body.projectId === "string" && body.projectId.trim()) {
    const project = await store.getProject(auth.viewer.userId, body.projectId.trim());
    if (!project) return errorResponse("That ebook project was not found.", 400);
    projectId = project.id;
  }

  const limit = clampInt(body.limit, 1, 40, 24);

  const [searchKeys, youtubeCredential] = await Promise.all([
    getSearchKeys(auth.viewer.userId),
    resolveCredential(auth.viewer.userId, "youtube"),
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
        // Apify is optional; a failure is just a miss.
      }
    }
    return results;
  };

  try {
    const outcome = await discoverCreators(
      { niche, platform, minFollowers, maxFollowers, limit, projectId },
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

    const saved = await store.upsertCreators(auth.viewer.userId, outcome.creators);
    const byUrl = new Map(saved.map((lead) => [lead.profileUrl, lead]));
    const ordered = outcome.creators
      .map((seed) => byUrl.get(seed.profileUrl))
      .filter((lead): lead is NonNullable<typeof lead> => Boolean(lead));

    return okResponse({
      creators: ordered,
      warning: emptySearchWarning(searchKeys, ordered.length),
      meta: {
        queries: outcome.queries,
        providersUsed: outcome.providersUsed,
        warnings: mergeWarnings(
          ...outcome.warnings,
          emptySearchWarning(searchKeys, ordered.length),
        ),
        youtube: Boolean(youtubeCredential),
        apify: Boolean(searchKeys.apify),
        niche,
        platform,
      },
    });
  } catch (error) {
    return errorResponse(`Creator discovery failed. ${messageOf(error)}`, 502);
  }
}
