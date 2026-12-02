import { cascadeSearch, type SearchKeys, type SearchResult } from "@/lib/search/webSearch";

export interface PublicIdea {
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

function toIdeas(results: SearchResult[], limit: number): PublicIdea[] {
  return results.slice(0, limit).map((result) => ({
    title: result.title,
    url: result.url,
    domain: result.domain,
    snippet: result.snippet.slice(0, 240),
  }));
}

/**
 * Public search results for a city — patterns and examples only.
 * This never claims to read private Airbnb listing data.
 */
export async function searchListingIdeas(
  location: string,
  keys: SearchKeys,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ideas: PublicIdea[]; providers: string[]; note: string }> {
  const query = `Airbnb listing photos ${location} interior photography guest complaints`;
  const outcome = await cascadeSearch(query, keys, 5, fetchImpl);
  const ideas = toIdeas(outcome.results, 5);
  return {
    ideas,
    providers: outcome.providersTried,
    note: ideas.length
      ? "Public search results. Open a few to see how strong listings frame and light their rooms."
      : "Search returned no public results. Upload listing photos instead — analysis works without search keys.",
  };
}

/** Real search results used as angle signals, not as performance claims. */
export async function searchAngleSignals(
  topic: string,
  audience: string,
  keys: SearchKeys,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ideas: PublicIdea[]; providers: string[] }> {
  const query = `${topic} ${audience} short form video angle`.replace(/\s+/g, " ").trim();
  const outcome = await cascadeSearch(query, keys, 4, fetchImpl);
  return { ideas: toIdeas(outcome.results, 4), providers: outcome.providersTried };
}

export function ideaTitles(ideas: PublicIdea[]): string[] {
  return ideas.map((idea) => idea.title).filter(Boolean).slice(0, 4);
}
