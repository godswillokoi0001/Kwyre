import { BROWSER_UA, canonicalizeUrl, isRealSourceUrl } from "./webSearch";
import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";

export interface RedditPost {
  id: string;
  title: string;
  selftext: string;
  url: string;
  subreddit: string;
  score: number;
  numComments: number;
  createdUtc: number;
}

export function buildRedditSearchUrl(query: string, limit = 15): string {
  return `https://www.reddit.com/search.json?q=${encodeURIComponent(
    query,
  )}&sort=relevance&t=year&limit=${limit}`;
}

export function parseRedditListing(json: unknown): RedditPost[] {
  const root = json as { data?: { children?: { data?: Record<string, unknown> }[] } } | null;
  const children = root?.data?.children ?? [];
  const posts: RedditPost[] = [];

  for (const child of children) {
    const data = child?.data;
    if (!data) continue;
    const permalink = typeof data.permalink === "string" ? data.permalink : "";
    const url = permalink ? `https://www.reddit.com${permalink}` : "";
    const title = typeof data.title === "string" ? stripLoneSurrogatesAndNul(data.title.trim()) : "";
    if (!title || !isRealSourceUrl(url)) continue;

    posts.push({
      id: typeof data.id === "string" ? stripLoneSurrogatesAndNul(data.id) : canonicalizeUrl(url),
      title,
      selftext: typeof data.selftext === "string" ? stripLoneSurrogatesAndNul(data.selftext) : "",
      url,
      subreddit: typeof data.subreddit === "string" ? stripLoneSurrogatesAndNul(data.subreddit) : "",
      score: Number(data.score ?? 0) || 0,
      numComments: Number(data.num_comments ?? 0) || 0,
      createdUtc: Number(data.created_utc ?? 0) || 0,
    });
  }

  return posts;
}

/** Keyless Reddit JSON search. Never throws: a block or outage returns []. */
export async function fetchRedditSearch(
  query: string,
  limit = 15,
  fetchImpl: typeof fetch = fetch,
): Promise<{ posts: RedditPost[]; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetchImpl(buildRedditSearchUrl(query, limit), {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json",
      },
    });
    if (!res.ok) return { posts: [], error: `reddit: HTTP ${res.status}` };
    const json = (await res.json()) as unknown;
    return { posts: parseRedditListing(json).slice(0, limit) };
  } catch (error) {
    return {
      posts: [],
      error: `reddit: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
