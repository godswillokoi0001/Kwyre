import type { SearchResult } from "./webSearch";
import { cleanResultUrl, extractDomain, isRealSourceUrl } from "./webSearch";
import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";

const GOOGLE_SEARCH_ACTOR = "apify~google-search-scraper";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apifyFetch(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const res = await fetchImpl(url, {
    ...init,
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Apify HTTP ${res.status}`);
  return res.json() as Promise<unknown>;
}

interface ApifyOrganic {
  title?: string;
  url?: string;
  description?: string;
  snippet?: string;
}

function parseApifyItems(items: unknown, limit: number): SearchResult[] {
  if (!Array.isArray(items)) return [];
  const results: SearchResult[] = [];

  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const organic = Array.isArray(record.organicResults)
      ? (record.organicResults as ApifyOrganic[])
      : [record as ApifyOrganic];

    for (const item of organic) {
      const url = cleanResultUrl(String(item.url ?? ""));
      if (!isRealSourceUrl(url)) continue;
      results.push({
        title: stripLoneSurrogatesAndNul(String(item.title ?? "").trim()) || extractDomain(url),
        url,
        snippet: stripLoneSurrogatesAndNul(
          String(item.description ?? item.snippet ?? "").replace(/\s+/g, " ").trim(),
        ),
        domain: extractDomain(url),
        provider: "apify",
      });
      if (results.length >= limit) return results;
    }
  }

  return results;
}

/**
 * Optional deeper scrape. Starts the Apify Google Search actor, polls its run
 * for a bounded window, then reads the dataset. Never required for Sprint 1;
 * callers treat an empty result or error as a normal miss.
 */
export async function runApifySearch(
  token: string,
  query: string,
  limit = 8,
  fetchImpl: typeof fetch = fetch,
  budgetMs = 12_000,
): Promise<SearchResult[]> {
  const cleanToken = token.trim();
  if (!cleanToken) return [];
  const tokenParam = encodeURIComponent(cleanToken);

  const start = (await apifyFetch(
    `https://api.apify.com/v2/actors/${GOOGLE_SEARCH_ACTOR}/runs?token=${tokenParam}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queries: query,
        maxPagesPerQuery: 1,
        resultsPerPage: limit,
        includeUnreachableResults: false,
      }),
    },
    fetchImpl,
  )) as { data?: { id?: string; defaultDatasetId?: string; status?: string } };

  const runId = start.data?.id;
  let datasetId = start.data?.defaultDatasetId;
  if (!runId) return [];

  const deadline = Date.now() + budgetMs;
  let status = start.data?.status ?? "READY";

  while (Date.now() < deadline && status !== "SUCCEEDED") {
    if (status === "FAILED" || status === "ABORTED" || status === "TIMED-OUT") return [];
    await sleep(1_500);
    const poll = (await apifyFetch(
      `https://api.apify.com/v2/actor-runs/${encodeURIComponent(runId)}?token=${tokenParam}`,
      { method: "GET" },
      fetchImpl,
    )) as { data?: { status?: string; defaultDatasetId?: string } };
    status = poll.data?.status ?? status;
    datasetId = poll.data?.defaultDatasetId ?? datasetId;
  }

  if (status !== "SUCCEEDED" || !datasetId) return [];

  const items = await apifyFetch(
    `https://api.apify.com/v2/datasets/${encodeURIComponent(
      datasetId,
    )}/items?token=${tokenParam}&clean=true&limit=${limit}`,
    { method: "GET" },
    fetchImpl,
  );

  return parseApifyItems(items, limit);
}
