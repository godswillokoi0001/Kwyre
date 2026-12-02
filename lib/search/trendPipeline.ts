import { LLMGateway } from "@/lib/llm/gateway";
import { parseJsonLoose } from "@/lib/llm/normalize";
import { clampInt, slugify, truncate, uniqueBy } from "@/lib/text";
import type { ResearchIdea, VerifiedSource } from "@/lib/types";
import { buildRedditSearchUrl, parseRedditListing } from "./reddit";
import {
  canonicalizeUrl,
  cascadeSearch,
  extractDomain,
  isRealSourceUrl,
  stripHtml,
  type SearchKeys,
  type SearchResult,
} from "./webSearch";

const RECENCY_DAYS = 90;
const WIDENED_RECENCY_DAYS = 365;

/** Clusters needed before a scan is treated as fully populated. */
export const FULL_SCAN_CLUSTERS = 4;
/** Below this a scan cannot produce a usable research batch. */
export const MIN_ACCEPTED_CLUSTERS = 2;

/**
 * Category-level trend queries used by blank auto-discovery. One query per
 * vertical keeps the scan broad instead of betting on a single generic phrase.
 */
const AUTO_DISCOVERY_CATEGORIES = [
  "freelancers late payments and cash flow",
  "meal prep and nutrition tracking energy",
  "small business invoicing inventory admin",
  "creators AI content workflow burnout",
  "working parents home routines planning",
] as const;

const MARKETPLACES = [
  { host: "etsy.com", label: "Etsy" },
  { host: "gumroad.com", label: "Gumroad" },
  { host: "amazon.com", label: "Amazon" },
  { host: "whop.com", label: "Whop" },
] as const;

const URGENCY_SIGNALS = [
  '"fed up with"',
  '"wish there was a guide"',
  '"how do I fix"',
  '"willing to pay"',
  '"anyone have a template for"',
  '"struggling with"',
];

export interface PainEvidence {
  title: string;
  url: string;
  quote: string;
  source: string;
  publishedAt: string;
  engagement: number;
}

export interface PainCluster {
  id: string;
  micro_problem: string;
  evidence: PainEvidence[];
  demand_score: number;
}

export interface TrendScan {
  seed: string;
  auto_discovered: boolean;
  scanned_at: string;
  /** Days of history the returned clusters were verified against. */
  window_days?: number;
  clusters: PainCluster[];
  queries: string[];
  providers_used: string[];
  errors: string[];
}

export interface CompetitorAudit {
  candidate_id: string;
  micro_problem: string;
  demand_score: number;
  competition_score: number;
  blue_ocean_score: number;
  saturated: boolean;
  direct_product_count: number;
  marketplace_coverage: number;
  products: { title: string; price_hint: string; platform: string; url: string }[];
  competitor_queries: string[];
}

export interface AuditedCandidate extends PainCluster {
  competition_score: number;
  blue_ocean_score: number;
  saturated: boolean;
  marketplace_coverage: number;
  products: CompetitorAudit["products"];
  competitor_queries: string[];
  marketplace_providers_used: string[];
  audit_errors: string[];
}

export interface RecentSourceRecord {
  title: string;
  url: string;
  text: string;
  source: string;
  publishedAt: string;
  engagement: number;
}

export function discoveryCategories(): string[] {
  return [...AUTO_DISCOVERY_CATEGORIES];
}

export function recentQueries(seed: string): string[] {
  const clean = seed.trim();
  if (!clean) {
    return AUTO_DISCOVERY_CATEGORIES.map(
      (category, index) => `${category} ${URGENCY_SIGNALS[index % URGENCY_SIGNALS.length]}`,
    );
  }
  return URGENCY_SIGNALS.map((signal) => `${clean} ${signal}`);
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit<T, R>(
  values: T[],
  limit: number,
  worker: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, async () => {
      while (cursor < values.length) {
        const index = cursor++;
        results[index] = await worker(values[index]);
      }
    }),
  );
  return results;
}

function withinRecency(value: string, cutoff: number): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= Date.now() + 60_000;
}

export function parseGoogleNewsRss(
  xml: string,
  windowDays: number = RECENCY_DAYS,
): RecentSourceRecord[] {
  const records: RecentSourceRecord[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const item = match[1] ?? "";
    const field = (name: string) => {
      const value = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"))?.[1] ?? "";
      return stripHtml(value.replace(/<!\[CDATA\[|\]\]>/g, ""));
    };
    const title = field("title");
    const url = field("link");
    const text = field("description");
    const publishedAt = field("pubDate");
    if (title && text && isRealSourceUrl(url) && withinRecency(publishedAt, Date.now() - windowDays * 86_400_000)) {
      records.push({
        title,
        url,
        text: truncate(text, 700),
        source: "Google News",
        publishedAt: new Date(publishedAt).toISOString(),
        engagement: 0,
      });
    }
  }
  return records;
}

function parseHackerNewsSearch(json: unknown, cutoffSeconds: number): RecentSourceRecord[] {
  const root = json as {
    hits?: {
      objectID?: string;
      title?: string;
      story_text?: string | null;
      url?: string | null;
      created_at?: string;
      created_at_i?: number;
      points?: number;
      num_comments?: number;
    }[];
  } | null;
  return (root?.hits ?? []).flatMap((hit) => {
    const timestamp = Number(hit.created_at_i ?? 0);
    const title = (hit.title ?? "").trim();
    // Ask HN and link submissions often carry no self-text; the title itself is
    // the pain signal, so fall back to it instead of discarding the thread.
    const text = stripHtml(hit.story_text ?? "").trim() || title;
    const url = hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : "");
    if (!title || !text || timestamp < cutoffSeconds || !isRealSourceUrl(url)) return [];
    return [{
      title,
      url,
      text: truncate(text, 700),
      source: "Hacker News",
      publishedAt: new Date(timestamp * 1000).toISOString(),
      engagement: Math.max(0, Number(hit.points ?? 0)) + Math.max(0, Number(hit.num_comments ?? 0)) * 2,
    }];
  });
}

async function searchRecentReddit(
  query: string,
  cutoffSeconds: number,
  fetchImpl: typeof fetch,
): Promise<RecentSourceRecord[]> {
  const url = buildRedditSearchUrl(query, 20).replace("sort=relevance", "sort=new");
  const response = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json", "User-Agent": "KwyreResearch/1.0" } },
    5_000,
    fetchImpl,
  );
  if (!response.ok) throw new Error(`Reddit returned HTTP ${response.status}`);
  return parseRedditListing(await response.json()).flatMap((post) => {
    if (post.createdUtc < cutoffSeconds || !post.selftext.trim()) return [];
    return [{
      title: post.title,
      url: post.url,
      text: truncate(post.selftext, 700),
      source: `Reddit · r/${post.subreddit}`,
      publishedAt: new Date(post.createdUtc * 1000).toISOString(),
      engagement: Math.max(0, post.score) + Math.max(0, post.numComments) * 2,
    }];
  });
}

function toPainEvidence(record: RecentSourceRecord): PainEvidence {
  return {
    title: truncate(record.title, 180),
    url: record.url,
    quote: truncate(record.text, 500),
    source: record.source,
    publishedAt: record.publishedAt,
    engagement: record.engagement,
  };
}

const PROBLEM_PATTERNS: { key: string; pattern: RegExp; label: string }[] = [
  { key: "late-payments", pattern: /\b(late|overdue|unpaid|slow[- ]pay\w*|invoice\w*|cash flow|cashflow)\b/i, label: "Cash-flow gaps caused by late client payments" },
  { key: "receipts", pattern: /\b(receipts?|expenses?|reconcil\w*|transaction categor\w*|bookkeep\w*)\b/i, label: "Receipt capture and transaction reconciliation" },
  { key: "tax", pattern: /\b(taxes|tax|quarterly payment|estimated payment|deductions?)\b/i, label: "Quarterly tax prep for irregular business income" },
  { key: "payroll", pattern: /\b(payroll|payroll|employee|contractor pay|wage)\b/i, label: "Payroll planning when revenue fluctuates" },
  { key: "leads", pattern: /\b(lead|prospect|follow[- ]?up|customer acquisition|client acquisition)\b/i, label: "Lead follow-up when prospects go quiet" },
  { key: "pricing", pattern: /\b(pric(e|ing)|undercharg|margin|profit)\b/i, label: "Pricing offers without eroding margins" },
  { key: "inventory", pattern: /\b(inventory|stock|supplier|reorder|fulfillment)\b/i, label: "Inventory and reordering under volatile demand" },
  { key: "automation", pattern: /\b(automat|spreadsheet|integrat|workflow|software|manual entry)\b/i, label: "Repairing repetitive cross-tool admin workflows" },
  { key: "compliance", pattern: /\b(compliance|license|permit|regulation|audit|paperwork)\b/i, label: "Reducing recurring compliance paperwork" },
  { key: "marketing", pattern: /\b(marketing|content|social media|advertis|campaign)\b/i, label: "Consistent customer acquisition on a small budget" },
];

function problemCategory(text: string): { key: string; label: string } {
  const match = PROBLEM_PATTERNS.find((item) => item.pattern.test(text));
  if (match) return { key: match.key, label: match.label };
  const words = text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? [];
  const stopWords = new Set(["this", "that", "with", "from", "have", "when", "what", "about", "just", "into", "your", "they", "need", "help", "wish", "struggling"]);
  const terms = uniqueBy(words.filter((word) => !stopWords.has(word)), (word) => word).slice(0, 3);
  const key = terms.join("-");
  return {
    key: key || "specific-workflow",
    label: terms.length ? `Workflow friction around ${terms.join(" ")}` : "A specific recurring workflow bottleneck",
  };
}

function demandScore(evidence: PainEvidence[], windowDays: number = RECENCY_DAYS): number {
  const now = Date.now();
  const recency = evidence.reduce((sum, item) => {
    const ageDays = Math.max(0, (now - Date.parse(item.publishedAt)) / 86_400_000);
    return sum + Math.max(0, 100 - (ageDays / windowDays) * 100);
  }, 0) / evidence.length;
  const text = evidence.map((item) => item.quote).join(" ");
  const frustrationHits = (text.match(/\b(fed up|frustrat|struggl|urgent|can't|cannot|waste|pain|broken|overwhelm|desperate|pay for|willing to pay)\b/gi) ?? []).length;
  const volume = Math.min(100, evidence.length * 22);
  const engagement = Math.min(100, evidence.reduce((sum, item) => sum + item.engagement, 0) / Math.max(1, evidence.length * 4));
  const intensity = Math.min(100, frustrationHits * 18);
  return clampInt(Math.round(recency * 0.35 + volume * 0.3 + intensity * 0.2 + engagement * 0.15), 1, 100, 1);
}

export function clusterRecentPain(
  records: RecentSourceRecord[],
  seed: string,
  autoDiscovered: boolean,
  windowDays: number = RECENCY_DAYS,
): PainCluster[] {
  const groups = new Map<string, PainEvidence[]>();
  const cutoff = Date.now() - windowDays * 86_400_000;
  for (const record of records) {
    if (!record.text.trim() || !withinRecency(record.publishedAt, cutoff)) continue;
    const host = extractDomain(record.url).toLowerCase();
    if (!host.includes("reddit.com") && host !== "news.ycombinator.com") continue;
    const category = problemCategory(record.text);
    const evidence = toPainEvidence(record);
    const list = groups.get(category.key) ?? [];
    if (!list.some((item) => canonicalizeUrl(item.url) === canonicalizeUrl(evidence.url))) {
      list.push(evidence);
      groups.set(category.key, list);
    }
  }

  for (const record of records) {
    if (!record.text.trim() || !withinRecency(record.publishedAt, cutoff)) continue;
    const host = extractDomain(record.url).toLowerCase();
    if (host.includes("reddit.com") || host === "news.ycombinator.com") continue;
    if (!/google news|google-news|hacker-news|wikipedia|tavily|exa|serper|firecrawl/i.test(record.source)) continue;
    const category = problemCategory(record.text);
    const list = groups.get(category.key);
    if (!list) continue;
    const evidence = toPainEvidence(record);
    if (!list.some((item) => canonicalizeUrl(item.url) === canonicalizeUrl(evidence.url))) {
      list.push(evidence);
    }
  }

  return Array.from(groups.entries())
    .map(([key, evidence]) => {
      const label = problemCategory(evidence[0]?.quote ?? "").label;
      const niche = seed.trim() ? ` for ${truncate(seed.trim(), 70)}` : "";
      return {
        id: slugify(`${key}-${seed}`) || key,
        micro_problem: `${label}${niche}`,
        evidence: evidence.slice(0, 8),
        demand_score: demandScore(evidence, windowDays),
      };
    })
    .filter((cluster) => cluster.evidence.length > 0)
    .sort((a, b) => b.demand_score - a.demand_score)
    .slice(0, autoDiscovered ? 6 : 8);
}

interface ScanWindow {
  windowDays: number;
  timeRange: "month" | "year";
}

async function collectRecentSources(
  queries: string[],
  keys: SearchKeys,
  fetchImpl: typeof fetch,
  window: ScanWindow,
): Promise<{ records: RecentSourceRecord[]; providers: string[]; errors: string[] }> {
  const cutoff = Date.now() - window.windowDays * 86_400_000;
  const cutoffSeconds = Math.floor(cutoff / 1000);
  const errors: string[] = [];
  const providers = new Set<string>();

  const [redditOutcomes, newsOutcomes, hnOutcomes, webOutcomes] = await Promise.all([
    mapLimit(queries, 3, async (query) => {
      try {
        return await searchRecentReddit(query, cutoffSeconds, fetchImpl);
      } catch (error) {
        errors.push(`reddit: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    }),
    mapLimit(queries, 2, async (query) => {
      try {
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} after:${new Date(cutoff).toISOString().slice(0, 10)}`)}&hl=en-US&gl=US&ceid=US:en`;
        const response = await fetchWithTimeout(url, { headers: { Accept: "application/rss+xml, application/xml" } }, 5_000, fetchImpl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return parseGoogleNewsRss(await response.text(), window.windowDays);
      } catch (error) {
        errors.push(`google-news: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    }),
    mapLimit(queries, 3, async (query) => {
      try {
        const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query.replace(/"/g, ""))}&tags=story&numericFilters=created_at_i>${cutoffSeconds}`;
        const response = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 5_000, fetchImpl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return parseHackerNewsSearch(await response.json(), cutoffSeconds);
      } catch (error) {
        errors.push(`hacker-news: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    }),
    mapLimit(queries, 3, async (query) => {
      try {
        // General topic plus an explicit time_range keeps forum threads that
        // carry no published-date metadata in the pool.
        const outcome = await cascadeSearch(query, keys, 5, fetchImpl, {
          publishedAfter: new Date(cutoff),
          topic: "general",
          timeRange: window.timeRange,
        });
        outcome.providersTried.forEach((provider) => providers.add(provider));
        errors.push(...outcome.errors);
        return outcome.results.flatMap((result: SearchResult) => {
          if (!result.publishedAt || !withinRecency(result.publishedAt, cutoff)) return [];
          return [{
            title: result.title,
            url: result.url,
            text: result.snippet,
            source: result.provider,
            publishedAt: result.publishedAt,
            engagement: 0,
          }];
        });
      } catch (error) {
        errors.push(`web-search: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    }),
  ]);

  if (redditOutcomes.some((items) => items.length > 0)) providers.add("reddit");
  if (newsOutcomes.some((items) => items.length > 0)) providers.add("google-news");
  if (hnOutcomes.some((items) => items.length > 0)) providers.add("hacker-news");

  const records = uniqueBy(
    [...redditOutcomes, ...newsOutcomes, ...hnOutcomes, ...webOutcomes]
      .flat()
      .filter((item) => item.text.trim() && isRealSourceUrl(item.url)),
    (item) => canonicalizeUrl(item.url),
  );
  return { records, providers: [...providers], errors };
}

/**
 * One scan is accepted when it verifies at least two distinct pain clusters;
 * anything below four is returned with an honest warning instead of failing.
 */
export function scanAcceptance(clusterCount: number): { ok: boolean; warning: string | null } {
  if (clusterCount < MIN_ACCEPTED_CLUSTERS) return { ok: false, warning: null };
  if (clusterCount < FULL_SCAN_CLUSTERS) {
    return {
      ok: true,
      warning: `Live search verified ${clusterCount} distinct pain clusters instead of four. Showing the strongest verified angles — broaden the niche or retry for a wider scan.`,
    };
  }
  return { ok: true, warning: null };
}

export async function scanRecentPain(
  seed: string,
  keys: SearchKeys,
  fetchImpl: typeof fetch = fetch,
): Promise<TrendScan> {
  const cleanSeed = seed.trim().slice(0, 160);
  const autoDiscovered = !cleanSeed;
  const queries = recentQueries(cleanSeed);
  const errors: string[] = [];
  const providers = new Set<string>();

  const collect = async (window: ScanWindow) => {
    const pass = await collectRecentSources(queries, keys, fetchImpl, window);
    pass.providers.forEach((provider) => providers.add(provider));
    errors.push(...pass.errors);
    return pass.records;
  };

  let windowDays = RECENCY_DAYS;
  let records = await collect({ windowDays, timeRange: "month" });
  let clusters = clusterRecentPain(records, cleanSeed, autoDiscovered, windowDays);

  // Progressive widening: when the recent window is too thin, retry exactly
  // once over a full year (Tavily time_range "year" plus wider keyless Hacker
  // News and Google News cutoffs) before returning fewer than four clusters.
  if (clusters.length < FULL_SCAN_CLUSTERS) {
    windowDays = WIDENED_RECENCY_DAYS;
    const widened = await collect({ windowDays, timeRange: "year" });
    records = uniqueBy([...records, ...widened], (item) => canonicalizeUrl(item.url));
    clusters = clusterRecentPain(records, cleanSeed, autoDiscovered, windowDays);
  }

  return {
    seed: cleanSeed,
    auto_discovered: autoDiscovered,
    scanned_at: new Date().toISOString(),
    window_days: windowDays,
    clusters,
    queries,
    providers_used: [...providers],
    errors: uniqueBy(errors, (item) => item).slice(0, 12),
  };
}

function marketplaceFor(url: string): (typeof MARKETPLACES)[number] | undefined {
  const host = extractDomain(url).toLowerCase();
  return MARKETPLACES.find((marketplace) =>
    host === marketplace.host || host.endsWith(`.${marketplace.host}`),
  );
}

export function blueOceanScore(demand: number, competition: number): number {
  return clampInt(Math.round((demand * (100 - competition)) / 100), 0, 100, 0);
}

export async function auditCandidates(
  scan: TrendScan,
  keys: SearchKeys,
  fetchImpl: typeof fetch = fetch,
): Promise<AuditedCandidate[]> {
  const candidates = scan.clusters.slice(0, 6);
  const tasks = candidates.flatMap((candidate) =>
    MARKETPLACES.map((marketplace) => ({
      candidate,
      marketplace,
      query: `site:${marketplace.host} ${candidate.micro_problem}`,
    })),
  );
  const results = await mapLimit(tasks, 8, async ({ candidate, marketplace, query }) => {
    try {
      const outcome = await cascadeSearch(query, keys, 5, fetchImpl);
      const products = outcome.results.flatMap((item) => {
        const foundMarketplace = marketplaceFor(item.url);
        if (!foundMarketplace || foundMarketplace.host !== marketplace.host) return [];
        return [{
          title: truncate(item.title, 140),
          price_hint: "Listing surfaced in a live marketplace search; price and reviews were not verified.",
          platform: foundMarketplace.label,
          url: item.url,
        }];
      });
      return {
        id: candidate.id,
        query,
        products,
        providers: outcome.providersTried,
        errors: outcome.errors,
        succeeded: outcome.results.length > 0 || outcome.errors.length === 0,
      };
    } catch (error) {
      return {
        id: candidate.id,
        query,
        products: [],
        providers: [],
        errors: [error instanceof Error ? error.message : String(error)],
        succeeded: false,
      };
    }
  });

  const usedProducts = new Set<string>();
  return candidates.map((candidate) => {
    const candidateResults = results.filter((result) => result.id === candidate.id);
    const products = uniqueBy(
      candidateResults.flatMap((result) => result.products),
      (product) => canonicalizeUrl(product.url),
    ).filter((product) => {
      const key = canonicalizeUrl(product.url);
      if (!key || usedProducts.has(key)) return false;
      usedProducts.add(key);
      return true;
    }).slice(0, 8);
    const coverage = new Set(products.map((product) => product.platform)).size;
    const competition = clampInt(10 + products.length * 12 + coverage * 4, 1, 100, 10);
    return {
      ...candidate,
      competition_score: competition,
      blue_ocean_score: blueOceanScore(candidate.demand_score, competition),
      saturated: competition > 65,
      marketplace_coverage: candidateResults.filter((item) => item.succeeded).length,
      products,
      competitor_queries: candidateResults.map((item) => item.query),
      marketplace_providers_used: uniqueBy(
        candidateResults.flatMap((item) => item.providers),
        (provider) => provider,
      ),
      audit_errors: candidateResults.flatMap((item) => item.errors).slice(0, 8),
    };
  }).sort((a, b) => b.blue_ocean_score - a.blue_ocean_score || b.demand_score - a.demand_score);
}

export function validateAudits(
  scan: TrendScan,
  value: unknown,
): AuditedCandidate[] | null {
  if (!Array.isArray(value)) return null;
  const scanById = new Map(scan.clusters.map((candidate) => [candidate.id, candidate]));
  const seenCandidates = new Set<string>();
  const seenProducts = new Set<string>();
  const result: AuditedCandidate[] = [];

  for (const raw of value.slice(0, 8)) {
    if (!raw || typeof raw !== "object") return null;
    const audit = raw as Partial<AuditedCandidate>;
    if (typeof audit.id !== "string" || seenCandidates.has(audit.id)) return null;
    const source = scanById.get(audit.id);
    if (!source || !Array.isArray(audit.products)) return null;
    const products = audit.products.flatMap((rawProduct) => {
      if (!rawProduct || typeof rawProduct !== "object") return [];
      const product = rawProduct as Partial<CompetitorAudit["products"][number]>;
      if (
        typeof product.title !== "string" ||
        typeof product.url !== "string" ||
        !isRealSourceUrl(product.url) ||
        !marketplaceFor(product.url)
      ) return [];
      const url = canonicalizeUrl(product.url);
      if (!url || seenProducts.has(url)) return [];
      seenProducts.add(url);
      return [{
        title: cleanString(product.title, 140),
        price_hint: cleanString(product.price_hint, 180),
        platform: marketplaceFor(product.url)?.label ?? extractDomain(product.url),
        url: product.url,
      }];
    });
    const competition = clampInt(10 + products.length * 12 + new Set(products.map((item) => item.platform)).size * 4, 1, 100, 10);
    const expectedQueries = MARKETPLACES.map(
      (marketplace) => `site:${marketplace.host} ${source.micro_problem}`,
    );
    const queries = Array.isArray(audit.competitor_queries)
      ? audit.competitor_queries.filter((item): item is string => typeof item === "string").slice(0, 4)
      : [];
    if (
      queries.length !== expectedQueries.length ||
      queries.some((query, index) => query !== expectedQueries[index])
    ) return null;
    const coverage = clampInt(audit.marketplace_coverage, 0, 4, 0);
    result.push({
      ...source,
      competition_score: competition,
      blue_ocean_score: blueOceanScore(source.demand_score, competition),
      saturated: competition > 65,
      marketplace_coverage: Math.min(coverage, queries.length),
      products: products.slice(0, 8),
      competitor_queries: queries,
      marketplace_providers_used: Array.isArray(audit.marketplace_providers_used)
        ? audit.marketplace_providers_used.filter((item): item is string => typeof item === "string").slice(0, 10)
        : [],
      audit_errors: Array.isArray(audit.audit_errors)
        ? audit.audit_errors.filter((item): item is string => typeof item === "string").slice(0, 8)
        : [],
    });
    seenCandidates.add(audit.id);
  }
  if (result.length < MIN_ACCEPTED_CLUSTERS) return null;
  return result.sort((a, b) => b.blue_ocean_score - a.blue_ocean_score || b.demand_score - a.demand_score);
}

function containsRawHeadline(topic: string, evidence: PainEvidence[]): boolean {
  if (/(?:^|\s):\s*r\/|(?:^|\s)-\s*reddit\b|\br\/[a-z0-9_]+\b/i.test(topic)) return true;
  const normalized = topic.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return evidence.some((item) => {
    const title = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return title.length > 20 && (normalized === title || normalized.includes(title));
  });
}

function normalizedText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function genericPromise(value: string): boolean {
  return /\b(the ultimate guide|mastering(?:\s+\w+)?|a practical step[- ]by[- ]step system|step by step|step-by-step|comprehensive handbook|unlock your potential)\b/i.test(value);
}

function genericTitle(value: string): boolean {
  return /\b(the ultimate guide|mastering(?:\s+\w+)?|a practical step[- ]by[- ]step system|step by step|step-by-step|comprehensive handbook|unlock your potential)\b/i.test(value);
}

function isNearDuplicate(first: string, second: string): boolean {
  const a = new Set(normalizedText(first).split(" ").filter(Boolean));
  const b = new Set(normalizedText(second).split(" ").filter(Boolean));
  if (!a.size || !b.size) return false;
  const overlap = [...a].filter((word) => b.has(word)).length;
  return overlap / Math.min(a.size, b.size) >= 0.8;
}

function cleanString(value: unknown, max: number): string {
  return typeof value === "string" ? truncate(value.replace(/\s+/g, " ").trim(), max) : "";
}

export function validateSynthesis(
  raw: unknown,
  candidates: AuditedCandidate[],
): ResearchIdea[] {
  const record = raw as { ideas?: unknown } | null;
  if (!Array.isArray(record?.ideas)) return [];
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const usedQuotes = new Set<string>();
  const usedProducts = new Set<string>();
  const seenTopics = new Set<string>();
  const seenPromises = new Set<string>();
  const seenGaps = new Set<string>();
  const seenBuyers = new Set<string>();
  const seenTitlePairs = new Set<string>();
  const priorPromises: string[] = [];
  const priorTopics: string[] = [];
  const evidenceTitles = candidates.flatMap((candidate) => candidate.evidence);
  const ideas: ResearchIdea[] = [];

  for (const item of record.ideas) {
    if (!item || typeof item !== "object") return [];
    const angle = item as Record<string, unknown>;
    const candidate = candidateById.get(cleanString(angle.candidate_id, 100));
    if (!candidate) return [];
    const topic = cleanString(angle.topic, 140);
    const promise = cleanString(angle.core_promise, 320);
    const marketGap = cleanString(angle.market_gap, 320);
    const targetBuyer = cleanString(angle.target_buyer, 320);
    const starterTitle = cleanString(angle.starter_title, 90);
    const starterSubtitle = cleanString(angle.starter_subtitle, 150);
    if (
      !topic ||
      !promise ||
      !marketGap ||
      !targetBuyer ||
      starterTitle.length < 6 ||
      !starterSubtitle ||
      !cleanString(angle.before_state, 260) ||
      !cleanString(angle.after_state, 260) ||
      containsRawHeadline(topic, evidenceTitles) ||
      genericPromise(promise) ||
      genericTitle(starterTitle) ||
      genericTitle(starterSubtitle)
    ) return [];

    const topicKey = normalizedText(topic);
    const promiseKey = normalizedText(promise);
    const gapKey = normalizedText(marketGap);
    const buyerKey = normalizedText(targetBuyer);
    const titlePairKey = `${normalizedText(starterTitle)}|${normalizedText(starterSubtitle)}`;
    if (
      seenTopics.has(topicKey) ||
      seenPromises.has(promiseKey) ||
      seenGaps.has(gapKey) ||
      seenBuyers.has(buyerKey) ||
      seenTitlePairs.has(titlePairKey) ||
      priorPromises.some((prior) => isNearDuplicate(prior, promise)) ||
      priorTopics.some((prior) => isNearDuplicate(prior, topic))
    ) return [];

    const quote = candidate.evidence.find((evidence) => {
      if (!/reddit|hacker news/i.test(evidence.source)) return false;
      const quoteKey = normalizedText(evidence.quote);
      const urlKey = canonicalizeUrl(evidence.url);
      if (!quoteKey || usedQuotes.has(quoteKey) || usedQuotes.has(urlKey)) return false;
      usedQuotes.add(quoteKey);
      usedQuotes.add(urlKey);
      return true;
    });
    if (!quote) return [];

    const products = candidate.products.filter((product) => {
      const key = canonicalizeUrl(product.url);
      if (!key || usedProducts.has(key)) return false;
      usedProducts.add(key);
      return true;
    });
    const sources: VerifiedSource[] = candidate.evidence.slice(0, 4).map((evidence) => ({
      title: evidence.title,
      url: evidence.url,
      summary: truncate(evidence.quote, 240),
    }));
    const baseId = slugify(topic) || `angle-${ideas.length + 1}`;
    seenTopics.add(topicKey);
    seenPromises.add(promiseKey);
    seenGaps.add(gapKey);
    seenBuyers.add(buyerKey);
    seenTitlePairs.add(titlePairKey);
    priorPromises.push(promise);
    priorTopics.push(topic);
    ideas.push({
      id: `${baseId}-${ideas.length + 1}`,
      topic,
      demand_score: candidate.demand_score,
      competition_score: candidate.competition_score,
      blue_ocean_score: candidate.blue_ocean_score,
      saturated: candidate.saturated,
      market_gap: marketGap,
      starter_title: starterTitle,
      starter_subtitle: starterSubtitle,
      opportunity_verdict: candidate.saturated
        ? "Saturated search results: proceed only with a sharply distinct mechanism."
        : "Potential blue-ocean gap based on recent pain evidence and the sampled marketplace results.",
      target_buyer: targetBuyer,
      core_pain: quote.quote,
      core_promise: promise,
      before_state: cleanString(angle.before_state, 260),
      after_state: cleanString(angle.after_state, 260),
      real_buyer_quotes: [{
        quote: quote.quote,
        source_url: quote.url,
        platform: quote.source,
      }],
      existing_paid_products: products,
      verified_sources: sources,
    });
  }
  return ideas.length >= Math.min(FULL_SCAN_CLUSTERS, candidates.length) ? ideas.slice(0, 6) : [];
}

function synthesisPrompt(candidates: AuditedCandidate[]): string {
  const count = Math.min(FULL_SCAN_CLUSTERS, candidates.length);
  return `Create exactly ${count} distinct digital-product angles from these verified recent pain clusters and their own marketplace audits.
Use only a candidate's supplied evidence and competitors. Never copy a source headline into a product angle or book title. Never invent or reuse quotes or product URLs.

${JSON.stringify(candidates.slice(0, 6).map((candidate) => ({
    candidate_id: candidate.id,
    micro_problem: candidate.micro_problem,
    recent_pain_quotes_and_sources: candidate.evidence.map(({ quote, url, source, publishedAt }) => ({ quote, url, source, publishedAt })),
    competitor_searches: candidate.competitor_queries,
    competitors: candidate.products,
    demand_score: candidate.demand_score,
    competition_score: candidate.competition_score,
    blue_ocean_score: candidate.blue_ocean_score,
    marketplace_coverage: candidate.marketplace_coverage,
  })))}

Return JSON only:
{"ideas":[{"candidate_id":"exact id","topic":"specific micro-niche product angle, not a source headline","market_gap":"what the audited alternatives fail to solve; qualify if no direct listing surfaced","target_buyer":"specific buyer and urgent situation","core_promise":"distinct, measurable outcome without generic step-by-step wording","before_state":"current evidence-grounded situation","after_state":"specific change","starter_title":"distinctive, specific ebook title","starter_subtitle":"clear outcome-led subtitle"}]}

Rules:
- No raw Reddit/forum headlines, no "r/...", " - Reddit", no search-result headlines as topics or book titles.
- Every promise must differ substantially from the others; no repeated template language.
- Do not create quotes, competitor titles, URLs, scores, reviews, or publication dates. Those are supplied and validated by the server.
- Select ${count} different candidate_id values and address ${count} different micro-problems.
- Provide one distinctive starter title and subtitle for each angle; avoid all listed clichés and do not invent facts or timeframes.
- Avoid clichés: "The Ultimate Guide", "Mastering X", "A Practical Step-by-Step System", "Unlock Your Potential", "Comprehensive Handbook".`;
}

export async function synthesizeAuditedCandidates(
  candidates: AuditedCandidate[],
  gatewayKeys: ConstructorParameters<typeof LLMGateway>[0]["keys"],
  projectId: string,
  log: ConstructorParameters<typeof LLMGateway>[0]["log"],
): Promise<ResearchIdea[]> {
  if (candidates.length < MIN_ACCEPTED_CLUSTERS || gatewayKeys.length === 0) {
    throw new Error("AI synthesis failed — check provider receipts in Settings");
  }

  let excludedProvider: string | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const keys = gatewayKeys.filter((key) => key.provider !== excludedProvider);
    const gateway = new LLMGateway({ keys, log, maxAttempts: 1 });
    if (!gateway.configured) break;
    try {
      const result = await gateway.complete({
        taskName: "research",
        system: "You synthesize evidence-bound market research into validated JSON. Never invent facts or citations.",
        prompt: synthesisPrompt(candidates),
        json: true,
        maxTokens: 3_500,
        projectId,
      });
      excludedProvider = result.provider;
      const data = parseJsonLoose<unknown>(result.text);
      const ideas = validateSynthesis(data, candidates);
      if (ideas.length >= Math.min(FULL_SCAN_CLUSTERS, candidates.length)) return ideas;
    } catch (error) {
      const failedProvider = (error as { attempts?: { provider?: string }[] })?.attempts?.[0]?.provider;
      if (failedProvider) excludedProvider = failedProvider;
    }
  }
  throw new Error("AI synthesis failed — check provider receipts in Settings");
}

export function validateTrendScan(value: unknown): TrendScan | null {
  if (!value || typeof value !== "object") return null;
  const scan = value as Partial<TrendScan>;
  if (
    typeof scan.seed !== "string" ||
    !Array.isArray(scan.clusters) ||
    scan.clusters.length < MIN_ACCEPTED_CLUSTERS
  ) return null;
  const windowDays = clampInt(scan.window_days ?? RECENCY_DAYS, RECENCY_DAYS, WIDENED_RECENCY_DAYS, RECENCY_DAYS);
  const clusters = scan.clusters.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const candidate = raw as Partial<PainCluster>;
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.micro_problem !== "string" ||
      !Array.isArray(candidate.evidence)
    ) return [];
    const evidence = candidate.evidence.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const source = item as Partial<PainEvidence>;
      if (
        typeof source.quote !== "string" ||
        typeof source.url !== "string" ||
        !isRealSourceUrl(source.url) ||
        typeof source.publishedAt !== "string" ||
        !withinRecency(source.publishedAt, Date.now() - windowDays * 86_400_000)
      ) return [];
      return [{
        title: cleanString(source.title, 180),
        url: source.url,
        quote: cleanString(source.quote, 500),
        source: cleanString(source.source, 80),
        publishedAt: source.publishedAt,
        engagement: clampInt(source.engagement, 0, 1_000_000, 0),
      }];
    });
    if (!evidence.length) return [];
    return [{
      id: candidate.id,
      micro_problem: cleanString(candidate.micro_problem, 180),
      evidence,
      demand_score: clampInt(candidate.demand_score, 1, 100, 1),
    }];
  }).slice(0, 8);
  if (clusters.length < MIN_ACCEPTED_CLUSTERS) return null;
  return {
    seed: scan.seed.slice(0, 160),
    auto_discovered: Boolean(scan.auto_discovered),
    scanned_at: typeof scan.scanned_at === "string" ? scan.scanned_at : new Date().toISOString(),
    window_days: windowDays,
    clusters,
    queries: Array.isArray(scan.queries) ? scan.queries.filter((item): item is string => typeof item === "string").slice(0, 12) : [],
    providers_used: Array.isArray(scan.providers_used) ? scan.providers_used.filter((item): item is string => typeof item === "string").slice(0, 10) : [],
    errors: Array.isArray(scan.errors) ? scan.errors.filter((item): item is string => typeof item === "string").slice(0, 12) : [],
  };
}
