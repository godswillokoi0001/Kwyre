import type { SearchProviderId } from "@/lib/types";
import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36 DigitalProductSuite/1.0";

export type KeylessSearchProvider =
  | "duckduckgo"
  | "hackernews"
  | "googlenews"
  | "wikipedia";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  domain: string;
  provider: SearchProviderId | KeylessSearchProvider | "apify";
  publishedAt?: string;
}

export interface SearchOptions {
  publishedAfter?: Date;
  topic?: "general" | "news";
  days?: number;
  /** Tavily recency window; only used for `topic: "general"`. */
  timeRange?: "day" | "week" | "month" | "year";
  includeDomains?: string[];
}

export interface SearchKeys {
  tavily?: string;
  exa?: string;
  serper?: string;
  firecrawl?: string;
  apify?: string;
}

export interface ProviderStat {
  provider: string;
  configured: boolean;
  status: "ok" | "http_error" | "timeout" | "empty";
  httpStatus?: number;
  errorSnippet?: string;
  rawCount: number;
  keptCount: number;
}

export interface CascadeOutcome {
  results: SearchResult[];
  providersTried: string[];
  errors: string[];
  stats: ProviderStat[];
}

/** HTTP failure that keeps the provider status and body for retries/diagnostics. */
export class HttpError extends Error {
  status: number;
  bodySnippet: string;

  constructor(status: number, bodySnippet: string) {
    super(`HTTP ${status}${bodySnippet ? `: ${bodySnippet}` : ""}`);
    this.name = "HttpError";
    this.status = status;
    this.bodySnippet = bodySnippet;
  }
}

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeHtmlEntities(value: string): string {
  const decoded = (value ?? "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) {
        return String.fromCodePoint(code);
      }
      return "";
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) {
        return String.fromCodePoint(code);
      }
      return "";
    }
    return HTML_ENTITIES[entity.toLowerCase()] ?? match;
  });
  return stripLoneSurrogatesAndNul(decoded);
}

export function stripHtml(value: string): string {
  return decodeHtmlEntities(
    (value ?? "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Unwraps DuckDuckGo redirect links and rejects non-web URLs. */
export function cleanResultUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  const withProtocol = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.hostname.endsWith("duckduckgo.com") && parsed.pathname.startsWith("/l/")) {
      const target = parsed.searchParams.get("uddg");
      if (target) return decodeURIComponent(target);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

const JUNK_SOURCE_PATTERNS: RegExp[] = [
  /upwork\.com\/freelance-jobs\/apply\//i,
  /upwork\.com\/freelance-jobs\//i,
  /fiverr\.com\/categories\//i,
  /\/(?:login|signin|sign-in|signup|sign-up|register|oauth|auth\/login)(?:[/?#]|$)/i,
  /^accounts\.google\.com$/i,
  /^consent\.(?:google|yahoo)\.com$/i,
  /^t\.co$/i,
  /^bit\.ly$/i,
  /^tinyurl\.com$/i,
  /pinterest\.com\/pin\//i,
];

/** A real, public, clickable source URL — never a placeholder, job ad, or login wall. */
export function isRealSourceUrl(url: string): boolean {
  const clean = cleanResultUrl(url);
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local")) return false;
    if (host === "example.com" || host.endsWith(".example.com")) return false;
    if (host.endsWith("duckduckgo.com") && parsed.pathname.startsWith("/l/")) return false;
    if (JUNK_SOURCE_PATTERNS.some((pattern) => pattern.test(host) || pattern.test(clean))) {
      return false;
    }
    return Boolean(parsed.pathname) || Boolean(parsed.search);
  } catch {
    return false;
  }
}

/** Canonical form used for dedupe and source validation. */
export function canonicalizeUrl(url: string): string {
  const clean = cleanResultUrl(url);
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    parsed.hash = "";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (/^(utm_|fbclid|gclid|mc_cid|mc_eid|ref)$/i.test(key)) parsed.searchParams.delete(key);
    }
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    const query = parsed.searchParams.toString();
    return `${host}${path}${query ? `?${query}` : ""}`;
  } catch {
    return "";
  }
}

async function fetchText(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    if (!headers.has("User-Agent")) headers.set("User-Agent", BROWSER_UA);
    const res = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      headers,
    });
    if (!res.ok) {
      const snippet = stripLoneSurrogatesAndNul(
        (await res.text().catch(() => ""))
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 180),
      );
      throw new HttpError(res.status, snippet);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses both html.duckduckgo.com and lite.duckduckgo.com result markup.
 * Returns only real destination URLs (redirect wrappers are unwrapped).
 */
export function parseDuckDuckGoHtml(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  if (!html || /anomaly-modal|cc=botnet|Please verify you are human/i.test(html)) {
    return results;
  }

  const anchorRegex =
    /<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex =
    /<(?:a|div)[^>]+class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div)>/gi;

  const snippets: { index: number; text: string }[] = [];
  let snippetMatch: RegExpExecArray | null;
  while ((snippetMatch = snippetRegex.exec(html)) !== null) {
    snippets.push({ index: snippetMatch.index, text: stripHtml(snippetMatch[1] ?? "") });
  }

  const anchors: { url: string; title: string; index: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const url = cleanResultUrl(decodeHtmlEntities(match[1] ?? ""));
    const title = stripHtml(match[2] ?? "");
    if (!isRealSourceUrl(url) || !title) continue;
    anchors.push({ url, title, index: match.index });
  }

  anchors.forEach((anchor, index) => {
    const nextIndex = anchors[index + 1]?.index ?? Number.MAX_SAFE_INTEGER;
    const snippet =
      snippets.find((item) => item.index > anchor.index && item.index < nextIndex)?.text ?? "";
    results.push({
      title: anchor.title,
      url: anchor.url,
      snippet,
      domain: extractDomain(anchor.url),
      provider: "duckduckgo",
    });
  });

  if (results.length === 0) {
    const liteRegex =
      /<a[^>]+href=["']([^"']+)["'][^>]+class=["'][^"']*result-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((match = liteRegex.exec(html)) !== null) {
      const url = cleanResultUrl(decodeHtmlEntities(match[1] ?? ""));
      const title = stripHtml(match[2] ?? "");
      if (isRealSourceUrl(url) && title) {
        results.push({
          title,
          url,
          snippet: "",
          domain: extractDomain(url),
          provider: "duckduckgo",
        });
      }
    }
  }

  return results;
}

export async function searchDuckDuckGo(
  query: string,
  limit = 10,
  fetchImpl: typeof fetch = fetch,
): Promise<SearchResult[]> {
  const html = await fetchText(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    { method: "GET", headers: { Accept: "text/html,application/xhtml+xml" } },
    8_000,
    fetchImpl,
  );
  const parsed = parseDuckDuckGoHtml(html);
  if (parsed.length > 0) return parsed.slice(0, limit);

  const lite = await fetchText(
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`,
    { method: "GET", headers: { Accept: "text/html" } },
    7_000,
    fetchImpl,
  );
  return parseDuckDuckGoHtml(lite).slice(0, limit);
}

interface HackerNewsHit {
  objectID?: string;
  title?: string;
  story_text?: string | null;
  url?: string | null;
  created_at?: string;
}

/** Keyless Hacker News (Algolia) search: readable from cloud hosts. */
async function searchHackerNews(
  query: string,
  limit: number,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
      query,
    )}&tags=story&hitsPerPage=${Math.min(20, Math.max(1, limit))}`,
    { method: "GET", headers: { Accept: "application/json" } },
    6_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as { hits?: HackerNewsHit[] };
  const results: SearchResult[] = [];

  for (const hit of data.hits ?? []) {
    const objectId = typeof hit.objectID === "string" ? hit.objectID : "";
    const url = cleanResultUrl(
      hit.url || (objectId ? `https://news.ycombinator.com/item?id=${objectId}` : ""),
    );
    const title = stripHtml(hit.title ?? "");
    if (!title || !isRealSourceUrl(url)) continue;
    results.push({
      title,
      url,
      snippet: stripLoneSurrogatesAndNul(stripHtml(hit.story_text ?? "").slice(0, 600)),
      domain: extractDomain(url),
      provider: "hackernews" as const,
      publishedAt: typeof hit.created_at === "string" ? hit.created_at : undefined,
    });
    if (results.length >= limit) break;
  }

  return results;
}

/** Keyless Google News RSS search: cloud-friendly and dated. */
async function searchGoogleNewsRss(
  query: string,
  limit: number,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    `https://news.google.com/rss/search?q=${encodeURIComponent(
      query,
    )}&hl=en-US&gl=US&ceid=US:en`,
    { method: "GET", headers: { Accept: "application/rss+xml, application/xml" } },
    6_000,
    fetchImpl,
  );
  const results: SearchResult[] = [];

  for (const match of raw.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const item = match[1] ?? "";
    const field = (name: string) => {
      const value =
        new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i").exec(item)?.[1] ?? "";
      return stripHtml(value.replace(/<!\[CDATA\[|\]\]>/g, ""));
    };
    const title = field("title");
    const url = cleanResultUrl(field("link"));
    if (!title || !isRealSourceUrl(url)) continue;
    const publishedAt = field("pubDate");
    results.push({
      title,
      url,
      snippet: stripLoneSurrogatesAndNul(field("description").slice(0, 600)),
      domain: extractDomain(url),
      provider: "googlenews" as const,
      publishedAt: Number.isFinite(Date.parse(publishedAt))
        ? new Date(publishedAt).toISOString()
        : undefined,
    });
    if (results.length >= limit) break;
  }

  return results;
}

/** Keyless Wikipedia search: encyclopedic background links. */
async function searchWikipedia(
  query: string,
  limit: number,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&format=json&origin=*&srlimit=${Math.min(20, Math.max(1, limit))}`,
    { method: "GET", headers: { Accept: "application/json" } },
    6_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as {
    query?: { search?: { title?: string; snippet?: string; pageid?: number }[] };
  };
  const results: SearchResult[] = [];

  for (const hit of data.query?.search ?? []) {
    const title = stripHtml(hit.title ?? "");
    const pageId = Number(hit.pageid ?? 0);
    if (!title || !Number.isFinite(pageId) || pageId <= 0) continue;
    const url = `https://en.wikipedia.org/?curid=${pageId}`;
    if (!isRealSourceUrl(url)) continue;
    results.push({
      title,
      url,
      snippet: stripLoneSurrogatesAndNul(stripHtml(hit.snippet ?? "").slice(0, 600)),
      domain: "en.wikipedia.org",
      provider: "wikipedia" as const,
    });
    if (results.length >= limit) break;
  }

  return results;
}

/**
 * Tavily payload kept minimal: `days` only for the news topic, `time_range`
 * for general results, and no beta/extra flags that older plans reject.
 */
export function tavilyRequest(
  query: string,
  apiKey: string,
  limit: number,
  options: SearchOptions = {},
): Record<string, unknown> {
  const topic = options.topic ?? "general";
  return {
    api_key: apiKey,
    query,
    max_results: limit,
    search_depth: "basic",
    topic,
    ...(topic === "news"
      ? { days: options.days ?? 30 }
      : { time_range: options.timeRange ?? "month" }),
    ...(options.includeDomains?.length ? { include_domains: options.includeDomains } : {}),
  };
}

/** The retry shape: nothing a Tavily plan can reject. */
export function tavilyMinimalRequest(
  query: string,
  apiKey: string,
): Record<string, unknown> {
  return { api_key: apiKey, query, max_results: 8 };
}

/** Moves `site:` operators out of the query text so Exa can apply includeDomains. */
export function splitSiteOperators(query: string): { query: string; domains: string[] } {
  const domains: string[] = [];
  const cleaned = (query ?? "")
    .replace(/\bsite:([^\s]+)/gi, (_match, host: string) => {
      const domain = host
        .replace(/^https?:\/\//i, "")
        .replace(/[/?#].*$/, "")
        .replace(/^www\./i, "")
        .toLowerCase();
      if (domain) domains.push(domain);
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { query: cleaned, domains: Array.from(new Set(domains)) };
}

export function countQuotedPhrases(query: string): number {
  return ((query ?? "").match(/"[^"]+"/g) ?? []).length;
}

export function exaRequest(
  query: string,
  limit: number,
  options: SearchOptions = {},
): Record<string, unknown> {
  const split = splitSiteOperators(query);
  const includeDomains = Array.from(
    new Set([...(options.includeDomains ?? []), ...split.domains]),
  );
  return {
    type: "auto",
    query: split.query || query,
    numResults: limit,
    contents: { text: { maxCharacters: 1200 } },
    ...(includeDomains.length ? { includeDomains } : {}),
    ...(options.publishedAfter
      ? { startPublishedDate: options.publishedAfter.toISOString() }
      : {}),
  };
}

/** The retry shape when Exa rejects a field for this account or plan. */
export function exaMinimalRequest(query: string): Record<string, unknown> {
  return {
    query,
    numResults: 8,
    contents: { text: { maxCharacters: 1000 } },
  };
}

const EXA_DATE_RETRY_THRESHOLD = 6;

async function runTavilyRequest(
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    10_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as {
    results?: {
      title?: string;
      url?: string;
      content?: string;
      published_date?: string;
      publishedDate?: string;
    }[];
  };
  return (data.results ?? []).map((item) => ({
    title: (item.title ?? "").trim(),
    url: cleanResultUrl(item.url ?? ""),
    snippet: (item.content ?? "").replace(/\s+/g, " ").trim(),
    domain: extractDomain(item.url ?? ""),
    provider: "tavily" as const,
    publishedAt: item.published_date ?? item.publishedDate,
  }));
}

async function searchTavily(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  try {
    return await runTavilyRequest(tavilyRequest(query, apiKey, limit, options), fetchImpl);
  } catch (error) {
    // A rejected extra field must not disable an otherwise valid key: one
    // retry with the bare search shape is always attempted.
    if (error instanceof HttpError && (error.status === 400 || error.status === 422)) {
      return runTavilyRequest(tavilyMinimalRequest(query, apiKey), fetchImpl);
    }
    throw error;
  }
}

async function runExaRequest(
  body: Record<string, unknown>,
  apiKey: string,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://api.exa.ai/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify(body),
    },
    10_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as {
    results?: { title?: string; url?: string; text?: string; publishedDate?: string }[];
  };
  return (data.results ?? []).map((item) => ({
    title: (item.title ?? "").trim(),
    url: cleanResultUrl(item.url ?? ""),
    snippet: (item.text ?? "").replace(/\s+/g, " ").trim(),
    domain: extractDomain(item.url ?? ""),
    provider: "exa" as const,
    publishedAt: item.publishedDate,
  }));
}

async function searchExa(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const base = exaRequest(query, limit, options);
  const first: Record<string, unknown> = { ...base };
  // A strict start date stacked on several exact phrases starves the result
  // set, so the first pass of a quoted query runs without the date filter.
  if (countQuotedPhrases(query) > 1) delete first.startPublishedDate;

  let combined: SearchResult[];
  try {
    combined = await runExaRequest(first, apiKey, fetchImpl);
  } catch (error) {
    if (error instanceof HttpError && error.status === 400) {
      combined = await runExaRequest(exaMinimalRequest(String(base.query)), apiKey, fetchImpl);
    } else {
      throw error;
    }
  }
  if (
    combined.length < EXA_DATE_RETRY_THRESHOLD &&
    typeof first.startPublishedDate === "string"
  ) {
    const relaxed: Record<string, unknown> = { ...first };
    delete relaxed.startPublishedDate;
    combined = [...combined, ...(await runExaRequest(relaxed, apiKey, fetchImpl))];
  }

  const seen = new Set<string>();
  const deduped: SearchResult[] = [];
  for (const item of combined) {
    const key = canonicalizeUrl(item.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= limit) break;
  }
  return deduped;
}

async function searchSerper(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://google.serper.dev/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
      body: JSON.stringify({ q: query, num: Math.min(20, limit) }),
    },
    9_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as {
    organic?: { title?: string; link?: string; snippet?: string }[];
  };
  return (data.organic ?? []).map((item) => ({
    title: (item.title ?? "").trim(),
    url: cleanResultUrl(item.link ?? ""),
    snippet: (item.snippet ?? "").replace(/\s+/g, " ").trim(),
    domain: extractDomain(item.link ?? ""),
    provider: "serper" as const,
  }));
}

async function searchFirecrawl(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://api.firecrawl.dev/v1/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, limit }),
    },
    12_000,
    fetchImpl,
  );
  const data = JSON.parse(raw) as {
    data?: { title?: string; url?: string; description?: string; markdown?: string }[];
  };
  return (data.data ?? []).map((item) => ({
    title: stripLoneSurrogatesAndNul((item.title ?? "").trim()),
    url: cleanResultUrl(item.url ?? ""),
    snippet: stripLoneSurrogatesAndNul(
      (item.description ?? item.markdown ?? "").replace(/\s+/g, " ").trim().slice(0, 700),
    ),
    domain: extractDomain(item.url ?? ""),
    provider: "firecrawl" as const,
  }));
}

function sanitizeResults(results: SearchResult[], limit: number): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const result of results) {
    const url = cleanResultUrl(result.url);
    if (!isRealSourceUrl(url)) continue;
    const key = canonicalizeUrl(url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: stripLoneSurrogatesAndNul(result.title) || extractDomain(url),
      url,
      snippet: stripLoneSurrogatesAndNul((result.snippet ?? "").replace(/\s+/g, " ").trim().slice(0, 900)),
      domain: extractDomain(url),
      provider: result.provider,
      publishedAt: result.publishedAt,
    });
    if (out.length >= limit) break;
  }
  return out;
}

export function providerFailure(provider: string, error: unknown): ProviderStat {
  if (error instanceof HttpError) {
    return {
      provider,
      configured: true,
      status: "http_error",
      httpStatus: error.status,
      errorSnippet: stripLoneSurrogatesAndNul(error.bodySnippet.slice(0, 160)),
      rawCount: 0,
      keptCount: 0,
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  const timedOut =
    (error instanceof Error && error.name === "AbortError") || /timed out|aborted|timeout/i.test(message);
  return {
    provider,
    configured: true,
    status: timedOut ? "timeout" : "http_error",
    errorSnippet: stripLoneSurrogatesAndNul(message.slice(0, 160)),
    rawCount: 0,
    keptCount: 0,
  };
}

function paidAttempts(
  query: string,
  keys: SearchKeys,
  limit: number,
  fetchImpl: typeof fetch,
  options: SearchOptions,
): { id: SearchProviderId; key?: string; run: () => Promise<SearchResult[]> }[] {
  return [
    {
      id: "tavily",
      key: keys.tavily,
      run: () => searchTavily(query, keys.tavily ?? "", limit, fetchImpl, options),
    },
    {
      id: "exa",
      key: keys.exa,
      run: () => searchExa(query, keys.exa ?? "", limit, fetchImpl, options),
    },
    {
      id: "serper",
      key: keys.serper,
      run: () => searchSerper(query, keys.serper ?? "", limit, fetchImpl),
    },
    {
      id: "firecrawl",
      key: keys.firecrawl,
      run: () => searchFirecrawl(query, keys.firecrawl ?? "", limit, fetchImpl),
    },
  ];
}

/**
 * Keyed providers only (Tavily → Exa → Serper → Firecrawl), with per-provider
 * stats. The trend scan calls this directly so it can bound concurrency and
 * report diagnostics without also firing the free fallbacks.
 */
export async function searchConfiguredProviders(
  query: string,
  keys: SearchKeys,
  limit = 8,
  fetchImpl: typeof fetch = fetch,
  options: SearchOptions = {},
  settings: { stopWhenFull?: boolean } = {},
): Promise<CascadeOutcome> {
  const providersTried: string[] = [];
  const errors: string[] = [];
  const stats: ProviderStat[] = [];
  const collected: SearchResult[] = [];

  for (const attempt of paidAttempts(query, keys, limit, fetchImpl, options)) {
    if (!attempt.key?.trim()) continue;
    providersTried.push(attempt.id);
    try {
      const raw = await attempt.run();
      collected.push(...raw);
      stats.push({
        provider: attempt.id,
        configured: true,
        status: raw.length ? "ok" : "empty",
        rawCount: raw.length,
        keptCount: sanitizeResults(raw, limit).length,
      });
    } catch (error) {
      errors.push(`${attempt.id}: ${error instanceof Error ? error.message : String(error)}`);
      stats.push(providerFailure(attempt.id, error));
    }
    if (settings.stopWhenFull && sanitizeResults(collected, limit).length >= limit) break;
  }

  return { results: sanitizeResults(collected, limit), providersTried, errors, stats };
}

/**
 * Tavily → Exa → Serper → Firecrawl → DuckDuckGo → Hacker News Algolia →
 * Google News RSS → Wikipedia. Configured keys are tried first; the parallel
 * keyless layer keeps search working at $0 from cloud hosts that Reddit and
 * DuckDuckGo often block.
 */
export async function cascadeSearch(
  query: string,
  keys: SearchKeys,
  limit = 8,
  fetchImpl: typeof fetch = fetch,
  options: SearchOptions = {},
): Promise<CascadeOutcome> {
  const providersTried: string[] = [];
  const errors: string[] = [];
  const collected: SearchResult[] = [];
  const stats: ProviderStat[] = [];

  const paid = await searchConfiguredProviders(query, keys, limit, fetchImpl, options, {
    stopWhenFull: true,
  });
  collected.push(...paid.results);
  providersTried.push(...paid.providersTried);
  errors.push(...paid.errors);
  stats.push(...paid.stats);

  if (sanitizeResults(collected, limit).length < Math.min(4, limit)) {
    providersTried.push("duckduckgo");
    try {
      const raw = await searchDuckDuckGo(query, limit, fetchImpl);
      collected.push(...raw);
      stats.push({
        provider: "duckduckgo",
        configured: true,
        status: raw.length ? "ok" : "empty",
        rawCount: raw.length,
        keptCount: sanitizeResults(raw, limit).length,
      });
    } catch (error) {
      errors.push(`duckduckgo: ${error instanceof Error ? error.message : String(error)}`);
      stats.push(providerFailure("duckduckgo", error));
    }
  }

  // Cloud-safe keyless layer: HN Algolia, Google News RSS, and Wikipedia run in
  // parallel because DuckDuckGo and Reddit block some cloud provider IPs.
  if (sanitizeResults(collected, limit).length < limit) {
    const keyless: { id: KeylessSearchProvider; run: () => Promise<SearchResult[]> }[] = [
      { id: "hackernews", run: () => searchHackerNews(query, limit, fetchImpl) },
      { id: "googlenews", run: () => searchGoogleNewsRss(query, limit, fetchImpl) },
      { id: "wikipedia", run: () => searchWikipedia(query, limit, fetchImpl) },
    ];
    const settled = await Promise.allSettled(keyless.map((entry) => entry.run()));
    settled.forEach((outcome, index) => {
      const entry = keyless[index];
      providersTried.push(entry.id);
      if (outcome.status === "fulfilled") {
        collected.push(...outcome.value);
        stats.push({
          provider: entry.id,
          configured: true,
          status: outcome.value.length ? "ok" : "empty",
          rawCount: outcome.value.length,
          keptCount: sanitizeResults(outcome.value, limit).length,
        });
      } else {
        errors.push(
          `${entry.id}: ${
            outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)
          }`,
        );
        stats.push(providerFailure(entry.id, outcome.reason));
      }
    });
  }

  return { results: sanitizeResults(collected, limit), providersTried, errors, stats };
}
