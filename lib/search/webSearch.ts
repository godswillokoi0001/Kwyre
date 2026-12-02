import type { SearchProviderId } from "@/lib/types";

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36 DigitalProductSuite/1.0";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  domain: string;
  provider: SearchProviderId | "duckduckgo" | "apify";
  publishedAt?: string;
}

export interface SearchOptions {
  publishedAfter?: Date;
  topic?: "general" | "news";
  days?: number;
}

export interface SearchKeys {
  tavily?: string;
  exa?: string;
  serper?: string;
  firecrawl?: string;
  apify?: string;
}

export interface CascadeOutcome {
  results: SearchResult[];
  providersTried: string[];
  errors: string[];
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
  return (value ?? "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return HTML_ENTITIES[entity.toLowerCase()] ?? match;
  });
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

/** A real, public, clickable source URL — never a placeholder. */
export function isRealSourceUrl(url: string): boolean {
  const clean = cleanResultUrl(url);
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local")) return false;
    if (host === "example.com" || host.endsWith(".example.com")) return false;
    if (host.endsWith("duckduckgo.com") && parsed.pathname.startsWith("/l/")) return false;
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
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

async function searchTavily(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: limit,
        search_depth: "basic",
        ...(options.topic ? { topic: options.topic } : {}),
        ...(options.topic === "news" && options.days ? { days: options.days } : {}),
      }),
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

async function searchExa(
  query: string,
  apiKey: string,
  limit: number,
  fetchImpl: typeof fetch,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const raw = await fetchText(
    "https://api.exa.ai/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({
        query,
        numResults: limit,
        contents: { text: { maxCharacters: 600 } },
        ...(options.publishedAfter
          ? { startPublishedDate: options.publishedAfter.toISOString() }
          : {}),
      }),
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
    title: (item.title ?? "").trim(),
    url: cleanResultUrl(item.url ?? ""),
    snippet: (item.description ?? item.markdown ?? "").replace(/\s+/g, " ").trim().slice(0, 700),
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
      title: result.title || extractDomain(url),
      url,
      snippet: (result.snippet ?? "").replace(/\s+/g, " ").trim().slice(0, 900),
      domain: extractDomain(url),
      provider: result.provider,
      publishedAt: result.publishedAt,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Tavily → Exa → Serper → Firecrawl → DuckDuckGo. Configured keys are tried
 * first; the keyless DuckDuckGo layer guarantees $0 operation.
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

  const attempts: { id: SearchProviderId; key?: string; run: () => Promise<SearchResult[]> }[] = [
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

  for (const attempt of attempts) {
    if (!attempt.key?.trim()) continue;
    providersTried.push(attempt.id);
    try {
      collected.push(...(await attempt.run()));
    } catch (error) {
      errors.push(`${attempt.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (sanitizeResults(collected, limit).length >= limit) break;
  }

  if (sanitizeResults(collected, limit).length < Math.min(4, limit)) {
    providersTried.push("duckduckgo");
    try {
      collected.push(...(await searchDuckDuckGo(query, limit, fetchImpl)));
    } catch (error) {
      errors.push(`duckduckgo: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { results: sanitizeResults(collected, limit), providersTried, errors };
}
