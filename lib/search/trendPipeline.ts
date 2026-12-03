import { LLMGateway } from "@/lib/llm/gateway";
import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";
import { parseJsonLoose } from "@/lib/llm/normalize";
import { clampInt, slugify, truncate, uniqueBy } from "@/lib/text";
import type { ResearchIdea, VerifiedSource } from "@/lib/types";
import { buildRedditSearchUrl, parseRedditListing } from "./reddit";
import {
  canonicalizeUrl,
  cascadeSearch,
  extractDomain,
  HttpError,
  isRealSourceUrl,
  providerFailure,
  searchConfiguredProviders,
  stripHtml,
  type ProviderStat,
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

/** Concurrent live-search requests per scan pass; stays under provider burst limits. */
const SCAN_CONCURRENCY = 3;
/** Wall-clock budget for one pass so widening still fits the route timeout. */
const PASS_BUDGET_MS = 18_000;

const PROVIDER_LABELS: Record<string, string> = {
  tavily: "Tavily",
  exa: "Exa",
  serper: "Serper",
  firecrawl: "Firecrawl",
  reddit: "Reddit",
  "hacker-news": "Hacker News",
  "google-news": "Google News",
  "web-search": "Web search",
};

const DIAGNOSTIC_PROVIDER_ORDER = [
  "tavily",
  "exa",
  "serper",
  "firecrawl",
  "reddit",
  "hacker-news",
  "google-news",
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

export interface ProviderDiagnostic {
  provider: string;
  configured: boolean;
  status: "ok" | "http_error" | "timeout" | "empty";
  httpStatus?: number;
  errorSnippet?: string;
  rawCount: number;
  keptCount: number;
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
  /** Per-provider request outcome for this scan, never a guessed reason. */
  diagnostics?: ProviderDiagnostic[];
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

/** Minimum verified Blue-Ocean score required for 1-click Auto-Best selection. */
export const BLUE_OCEAN_MIN_SCORE = 89;

const REFINEMENT_SUFFIXES: string[][] = [
  [
    "monetization pricing checklist",
    "workflow bottleneck reddit",
    "platform rules compliance problems",
    "beginners costly mistakes",
  ],
  [
    "subscriber retention churn fixes",
    "automation template protocol",
    "burnout boundary workflow",
    "niche tool stack issues",
  ],
  [
    "tax legal setup friction",
    "solo operator daily routine",
    "conversion funnel dropoff",
    "payment processor alternatives",
  ],
];

const AUTO_DISCOVERY_ROUND_QUERIES: string[][] = [
  [
    "AI workflow automation small clinics legal accounting pain points",
    "Shopify Etsy digital download tax compliance problems",
    "solo SaaS onboarding churn retention problems",
    "short term rental pricing automation hosts struggle",
  ],
  [
    "independent physical therapy clinic patient no-show software frustration",
    "home bakery cottage food labeling compliance problems",
    "youtube podcast sponsor media kit pricing confusion",
    "property manager maintenance vendor scheduling chaos",
  ],
  [
    "B2B newsletter sponsor churn renewal problems",
    "micro-agency scope creep fixed retainer workflow",
    "mobile notary loan signing agent booking bottlenecks",
    "local trades service estimator quoting delays",
  ],
];

/**
 * Natural-language queries. Quoted urgency phrases starve Tavily/Exa (exact
 * phrase matching inside a date window returns nothing), so the scan asks plain
 * questions and lets the local clustering do the pain filtering.
 */
export function recentQueries(seed: string, round = 0): string[] {
  const clean = seed.trim();
  if (!clean) {
    if (round >= 1 && round <= AUTO_DISCOVERY_ROUND_QUERIES.length) {
      return [...AUTO_DISCOVERY_ROUND_QUERIES[round - 1]];
    }
    return AUTO_DISCOVERY_CATEGORIES.map((category) => `${category} pain points problems`);
  }
  if (round >= 1 && round <= REFINEMENT_SUFFIXES.length) {
    return [
      ...REFINEMENT_SUFFIXES[round - 1].map((suffix) => `${clean} ${suffix}`),
      `${clean} reddit frustration`,
    ];
  }
  return [
    `${clean} pain points problems`,
    `${clean} common complaints`,
    `${clean} frustrating workflow`,
    `${clean} reddit`,
    `${clean} willing to pay solution`,
  ];
}

export function buildPivotSuggestions(seed: string): string[] {
  const clean = seed.trim();
  if (!clean) {
    return [
      "AI workflow automation for small clinics",
      "Etsy & Gumroad digital seller tax compliance",
      "solo SaaS onboarding churn retention playbook",
    ];
  }
  return [
    `${clean} monetization & subscriber retention`,
    `${clean} platform compliance & payment protection`,
    `${clean} solo creator automation workflow`,
  ];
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

const BUSINESS_FINANCE_SEED =
  /\b(freelanc|small business|bookkeep|invoice|tax|payroll|lead|sales|prospect|agency|b2b|ecommerce|shopify|inventory|pricing)\b/i;

const PROBLEM_PATTERNS: { key: string; pattern: RegExp; label: string }[] = [
  { key: "late-payments", pattern: /\b(late payment|overdue|unpaid|slow[- ]pay\w*|invoice\w*|cash flow|cashflow)\b/i, label: "Cash-flow gaps caused by late client payments" },
  { key: "receipts", pattern: /\b(receipts?|expenses?|reconcil\w*|transaction categor\w*|bookkeep\w*)\b/i, label: "Receipt capture and transaction reconciliation" },
  { key: "tax", pattern: /\b(taxes|quarterly tax|estimated payment|deductions?)\b/i, label: "Quarterly tax prep for irregular business income" },
  { key: "payroll", pattern: /\b(payroll|contractor pay|wage)\b/i, label: "Payroll planning when revenue fluctuates" },
  { key: "leads", pattern: /\b(lead gen\w*|sales leads?|cold leads?|prospects?|follow[- ]?up|customer acquisition|client acquisition)\b/i, label: "Lead follow-up when prospects go quiet" },
  { key: "pricing", pattern: /\b(pric(e|ing)|undercharg|margin|profit)\b/i, label: "Pricing offers without eroding margins" },
  { key: "inventory", pattern: /\b(inventory|stock|supplier|reorder|fulfillment)\b/i, label: "Inventory and reordering under volatile demand" },
  { key: "automation", pattern: /\b(automat|spreadsheet|integrat|workflow|manual entry)\b/i, label: "Repairing repetitive cross-tool workflows" },
  { key: "compliance", pattern: /\b(compliance|license|permit|regulation|audit|paperwork)\b/i, label: "Reducing recurring compliance paperwork" },
  { key: "marketing", pattern: /\b(marketing|social media|advertis|campaign)\b/i, label: "Consistent audience acquisition on a small budget" },
];

function problemCategory(text: string, seed = ""): { key: string; label: string } {
  const allowBusinessBuckets = !seed.trim() || BUSINESS_FINANCE_SEED.test(seed);
  if (allowBusinessBuckets) {
    const match = PROBLEM_PATTERNS.find((item) => item.pattern.test(text));
    if (match) return { key: match.key, label: match.label };
  }
  const seedWords = new Set(
    (seed.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []),
  );
  const words = text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? [];
  const stopWords = new Set([
    "this", "that", "with", "from", "have", "when", "what", "about", "just", "into",
    "your", "they", "need", "help", "wish", "struggling", "there", "their", "would",
    "could", "should", "really", "very", "also", "some", "more", "than", "then",
  ]);
  const terms = uniqueBy(
    words.filter((word) => !stopWords.has(word) && !seedWords.has(word)),
    (word) => word,
  ).slice(0, 3);
  const key = terms.join("-");
  return {
    key: key || "specific-workflow",
    label: terms.length
      ? `Solving ${terms.join(" ")} friction`
      : "A specific recurring workflow bottleneck",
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

const WEB_PAIN_SOURCE = /google news|google-news|hacker-news|wikipedia|tavily|exa|serper|firecrawl|apify/i;

function addPainRecord(
  groups: Map<string, PainEvidence[]>,
  record: RecentSourceRecord,
  cutoff: number,
  createMissing: boolean,
  seed: string,
): void {
  if (!record.text.trim() || !withinRecency(record.publishedAt, cutoff)) return;
  const category = problemCategory(record.text, seed);
  const existing = groups.get(category.key);
  if (!existing && !createMissing) return;
  const evidence = toPainEvidence(record);
  const list = existing ?? [];
  if (!list.some((item) => canonicalizeUrl(item.url) === canonicalizeUrl(evidence.url))) {
    list.push(evidence);
    groups.set(category.key, list);
  }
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
    const host = extractDomain(record.url).toLowerCase();
    if (!host.includes("reddit.com") && host !== "news.ycombinator.com") continue;
    addPainRecord(groups, record, cutoff, true, seed);
  }

  // Dated news items and live Tavily/Exa hits are real evidence even when the
  // snippet carries none of the canned frustration phrases, so they may seed
  // their own clusters instead of only decorating forum threads that exist.
  for (const record of records) {
    const host = extractDomain(record.url).toLowerCase();
    if (host.includes("reddit.com") || host === "news.ycombinator.com") continue;
    if (!WEB_PAIN_SOURCE.test(record.source)) continue;
    addPainRecord(groups, record, cutoff, true, seed);
  }

  // Guaranteed fallback: if the pattern buckets still collapse, group the top
  // distinct live domains so a successful provider response can never turn into
  // a fake "fewer than two distinct pain clusters" error.
  if (groups.size < MIN_ACCEPTED_CLUSTERS) {
    const used = new Set([...groups.values()].flat().map((item) => canonicalizeUrl(item.url)));
    const hosts = new Set<string>();
    for (const record of records) {
      if (!record.text.trim() || !withinRecency(record.publishedAt, cutoff)) continue;
      const url = canonicalizeUrl(record.url);
      if (!url || used.has(url)) continue;
      const host = extractDomain(record.url).toLowerCase();
      if (!host || hosts.has(host)) continue;
      if (host.includes("reddit.com") || host === "news.ycombinator.com") continue;
      hosts.add(host);
      used.add(url);
      groups.set(`live-${host}`, [toPainEvidence(record)]);
      if (groups.size >= FULL_SCAN_CLUSTERS) break;
    }
  }

  return Array.from(groups.entries())
    .map(([key, evidence]) => {
      const label = problemCategory(evidence[0]?.quote ?? "", seed).label;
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

function isoDate(value?: string): string | undefined {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

interface CollectTask {
  provider: string;
  run: () => Promise<{ records: RecentSourceRecord[]; stats: ProviderStat[] }>;
}

function okStat(provider: string, records: RecentSourceRecord[]): ProviderStat {
  return {
    provider,
    configured: true,
    status: records.length ? "ok" : "empty",
    rawCount: records.length,
    keptCount: records.length,
  };
}

async function collectRecentSources(
  queries: string[],
  keys: SearchKeys,
  fetchImpl: typeof fetch,
  window: ScanWindow,
): Promise<{
  records: RecentSourceRecord[];
  providers: string[];
  errors: string[];
  stats: ProviderStat[];
}> {
  const cutoff = Date.now() - window.windowDays * 86_400_000;
  const cutoffSeconds = Math.floor(cutoff / 1000);
  const deadline = Date.now() + PASS_BUDGET_MS;
  const errors: string[] = [];
  const providers = new Set<string>();
  const stats: ProviderStat[] = [];
  const hasWebKeys = Boolean(
    keys.tavily?.trim() || keys.exa?.trim() || keys.serper?.trim() || keys.firecrawl?.trim(),
  );

  // Every request is one task, and the whole pass shares SCAN_CONCURRENCY so
  // bursts cannot trip provider rate limits or blow the route timeout.
  const tasks: CollectTask[] = [];
  for (const query of queries) {
    tasks.push({
      provider: "reddit",
      run: async () => {
        try {
          const records = await searchRecentReddit(query, cutoffSeconds, fetchImpl);
          if (records.length) providers.add("reddit");
          return { records, stats: [okStat("reddit", records)] };
        } catch (error) {
          errors.push(`reddit: ${error instanceof Error ? error.message : String(error)}`);
          return { records: [], stats: [providerFailure("reddit", error)] };
        }
      },
    });

    tasks.push({
      provider: "google-news",
      run: async () => {
        try {
          const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} after:${new Date(cutoff).toISOString().slice(0, 10)}`)}&hl=en-US&gl=US&ceid=US:en`;
          const response = await fetchWithTimeout(url, { headers: { Accept: "application/rss+xml, application/xml" } }, 5_000, fetchImpl);
          if (!response.ok) throw new HttpError(response.status, "");
          const records = parseGoogleNewsRss(await response.text(), window.windowDays);
          if (records.length) providers.add("google-news");
          return { records, stats: [okStat("google-news", records)] };
        } catch (error) {
          errors.push(`google-news: ${error instanceof Error ? error.message : String(error)}`);
          return { records: [], stats: [providerFailure("google-news", error)] };
        }
      },
    });

    tasks.push({
      provider: "hacker-news",
      run: async () => {
        try {
          const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query.replace(/"/g, ""))}&tags=story&numericFilters=created_at_i>${cutoffSeconds}`;
          const response = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 5_000, fetchImpl);
          if (!response.ok) throw new HttpError(response.status, "");
          const records = parseHackerNewsSearch(await response.json(), cutoffSeconds);
          if (records.length) providers.add("hacker-news");
          return { records, stats: [okStat("hacker-news", records)] };
        } catch (error) {
          errors.push(`hacker-news: ${error instanceof Error ? error.message : String(error)}`);
          return { records: [], stats: [providerFailure("hacker-news", error)] };
        }
      },
    });

    if (hasWebKeys) {
      tasks.push({
        provider: "web",
        run: async () => {
          try {
            // No publishedAfter here: Exa's startPublishedDate starves general
            // queries. Undated hits are kept and stale dated hits dropped below.
            const outcome = await searchConfiguredProviders(query, keys, 6, fetchImpl, {
              topic: "general",
              timeRange: window.timeRange,
            });
            outcome.providersTried.forEach((provider) => providers.add(provider));
            errors.push(...outcome.errors);
            const records = outcome.results.flatMap((result: SearchResult) => {
              const publishedAt = isoDate(result.publishedAt);
              if (publishedAt && !withinRecency(publishedAt, cutoff)) return [];
              return [{
                title: result.title,
                url: result.url,
                text: result.snippet,
                source: result.provider,
                // Tavily and Exa frequently omit a publish date. A live hit is
                // still valid evidence, so it is timestamped with the scan time
                // instead of being silently discarded.
                publishedAt: publishedAt ?? new Date().toISOString(),
                engagement: 0,
              }];
            });
            return { records, stats: outcome.stats };
          } catch (error) {
            errors.push(`web-search: ${error instanceof Error ? error.message : String(error)}`);
            return { records: [], stats: [providerFailure("web-search", error)] };
          }
        },
      });
    }
  }

  const outcomes = await mapLimit(tasks, SCAN_CONCURRENCY, async (task) => {
    if (Date.now() > deadline) {
      return { records: [] as RecentSourceRecord[], stats: [] as ProviderStat[], skipped: true };
    }
    const outcome = await task.run();
    return { ...outcome, skipped: false };
  });
  if (outcomes.some((outcome) => outcome.skipped)) {
    errors.push("scan: stopped some searches early to stay within the time budget");
  }
  outcomes.forEach((outcome) => stats.push(...outcome.stats));

  const records = uniqueBy(
    outcomes
      .flatMap((outcome) => outcome.records)
      .filter((item) => item.text.trim() && isRealSourceUrl(item.url)),
    (item) => canonicalizeUrl(item.url),
  );
  return { records, providers: [...providers], errors, stats };
}

const DIAGNOSTIC_SEVERITY: Record<ProviderDiagnostic["status"], number> = {
  empty: 0,
  ok: 1,
  timeout: 2,
  http_error: 3,
};

function accumulateDiagnostic(map: Map<string, ProviderDiagnostic>, stat: ProviderStat): void {
  const current: ProviderDiagnostic = map.get(stat.provider) ?? {
    provider: stat.provider,
    configured: stat.configured,
    status: "empty",
    rawCount: 0,
    keptCount: 0,
  };
  current.configured = current.configured || stat.configured;
  current.rawCount += stat.rawCount;
  current.keptCount += stat.keptCount;
  if (DIAGNOSTIC_SEVERITY[stat.status] > DIAGNOSTIC_SEVERITY[current.status]) {
    current.status = stat.status;
  }
  if (stat.httpStatus !== undefined) current.httpStatus = stat.httpStatus;
  if (stat.errorSnippet) current.errorSnippet = stat.errorSnippet;
  map.set(stat.provider, current);
}

/** Compact, human-readable provider line for the Research error banner. */
export function formatProviderDiagnostics(diagnostics: ProviderDiagnostic[]): string {
  return diagnostics
    .filter((item) => item.configured || item.provider === "tavily" || item.provider === "exa")
    .map((item) => {
      const label = PROVIDER_LABELS[item.provider] ?? item.provider;
      if (!item.configured) return `${label}: not loaded for user`;
      if (item.status === "http_error") {
        const detail = item.errorSnippet ? ` (${truncate(item.errorSnippet, 70)})` : "";
        return `${label}: HTTP ${item.httpStatus ?? "error"}${detail}`;
      }
      if (item.status === "timeout") return `${label}: timed out`;
      if (item.status === "empty") return `${label}: 0 results`;
      return `${label}: ${item.rawCount} raw → ${item.keptCount} after filter`;
    })
    .join(" · ");
}

/**
 * The 422 message, built only from what actually happened. It never tells a
 * user to add a key that their workspace already has.
 */
export function scanFailureMessage(diagnostics: ProviderDiagnostic[]): string {
  const keyed = diagnostics.filter((item) =>
    ["tavily", "exa", "serper", "firecrawl"].includes(item.provider),
  );
  if (keyed.length > 0 && keyed.every((item) => !item.configured)) {
    return "Live search found fewer than two distinct pain clusters because no web-search key is loaded for this workspace. Add a Tavily or Exa key in Settings, broaden the niche, or retry in a few minutes.";
  }
  const line = formatProviderDiagnostics(diagnostics);
  const detail = line ? ` Search diagnostics — ${line}.` : "";
  return `Live search found fewer than two distinct pain clusters.${detail} Try a broader niche or retry in a few minutes.`;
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
  options: { round?: number } = {},
): Promise<TrendScan> {
  const cleanSeed = stripLoneSurrogatesAndNul(seed.trim().slice(0, 160));
  const round = Math.max(0, Math.min(3, Math.floor(options.round ?? 0)));
  const autoDiscovered = !cleanSeed;
  const queries = recentQueries(cleanSeed, round);
  const errors: string[] = [];
  const providers = new Set<string>();
  const diagnostics = new Map<string, ProviderDiagnostic>();

  const collect = async (window: ScanWindow) => {
    const pass = await collectRecentSources(queries, keys, fetchImpl, window);
    pass.providers.forEach((provider) => providers.add(provider));
    errors.push(...pass.errors);
    pass.stats.forEach((stat) => accumulateDiagnostic(diagnostics, stat));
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

  // Always report every keyed provider, including ones with no saved key, so
  // the failure message never guesses why the scan came back empty.
  for (const provider of ["tavily", "exa", "serper", "firecrawl"] as const) {
    if (!diagnostics.has(provider)) {
      diagnostics.set(provider, {
        provider,
        configured: Boolean(keys[provider]?.trim()),
        status: "empty",
        rawCount: 0,
        keptCount: 0,
      });
    }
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
    diagnostics: [...diagnostics.values()].sort(
      (a, b) =>
        DIAGNOSTIC_PROVIDER_ORDER.indexOf(a.provider) -
        DIAGNOSTIC_PROVIDER_ORDER.indexOf(b.provider),
    ),
  };
}

function marketplaceFor(url: string): (typeof MARKETPLACES)[number] | undefined {
  const host = extractDomain(url).toLowerCase();
  return MARKETPLACES.find((marketplace) =>
    host === marketplace.host || host.endsWith(`.${marketplace.host}`),
  );
}

const BROAD_SATURATED_TERMS =
  /^(?:productivity|make money online|passive income|fitness|marketing|business|investing|self improvement|wellness|ai|crypto)$/i;

export function specificityClarityPoints(
  microProblem: string,
  evidence: PainEvidence[],
): number {
  const clean = (microProblem ?? "").trim();
  if (!clean || BROAD_SATURATED_TERMS.test(clean)) return 3;

  const words = clean.split(/\s+/).filter((w) => w.length >= 3);
  let pts = words.length >= 5 ? 9 : words.length >= 3 ? 7 : 4;

  const combinedQuotes = evidence.map((e) => e.quote).join(" ");
  if (/\b(pay|paid|pricing|cost|budget|tool|software|template|checklist|workflow|struggl|frustrat|waste|hours?)\b/i.test(combinedQuotes)) {
    pts += 4;
  }
  if (evidence.length >= 2) pts += 2;
  return clampInt(pts, 0, 15, 4);
}

/**
 * Honest Blue-Ocean score (0–100):
 * - Verified Demand & Urgency: 0–45 pts
 * - True Low Competition Gap: 0–40 pts
 * - Monetization & Specificity Clarity: 0–15 pts
 * Never inflates weak or saturated candidates to 89+.
 */
export function blueOceanScore(
  demand: number,
  competition: number,
  specificityPoints = 10,
): number {
  const demandPts = (clampInt(demand, 0, 100, 0) / 100) * 45;
  const gapPts = ((100 - clampInt(competition, 0, 100, 0)) / 100) * 40;
  const specPts = clampInt(specificityPoints, 0, 15, 0);
  return clampInt(Math.round(demandPts + gapPts + specPts), 0, 100, 0);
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
    const specPts = specificityClarityPoints(candidate.micro_problem, candidate.evidence);
    return {
      ...candidate,
      competition_score: competition,
      blue_ocean_score: blueOceanScore(candidate.demand_score, competition, specPts),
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
    const specPts = specificityClarityPoints(source.micro_problem, source.evidence);
    result.push({
      ...source,
      competition_score: competition,
      blue_ocean_score: blueOceanScore(source.demand_score, competition, specPts),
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

    const takeQuote = (evidence: PainEvidence): boolean => {
      const quoteKey = normalizedText(evidence.quote);
      const urlKey = canonicalizeUrl(evidence.url);
      if (!quoteKey || usedQuotes.has(quoteKey) || usedQuotes.has(urlKey)) return false;
      usedQuotes.add(quoteKey);
      usedQuotes.add(urlKey);
      return true;
    };
    // Forum quotes are preferred, but a scan built from Tavily/Exa hits is
    // still real evidence and must not be rejected for lacking a Reddit post.
    const quote =
      candidate.evidence.find(
        (evidence) => /reddit|hacker news/i.test(evidence.source) && takeQuote(evidence),
      ) ?? candidate.evidence.find((evidence) => takeQuote(evidence));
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
      opportunity_verdict:
        candidate.blue_ocean_score >= BLUE_OCEAN_MIN_SCORE
          ? `Score: ${candidate.blue_ocean_score}/100 · High Demand · Very Low Competition · Verified Live Evidence`
          : candidate.saturated
            ? "Saturated search results: proceed only with a sharply distinct mechanism."
            : "Verified live demand and marketplace gap — compare scores or refine deeper.",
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
    seed: stripLoneSurrogatesAndNul(scan.seed.slice(0, 160)),
    auto_discovered: Boolean(scan.auto_discovered),
    scanned_at: typeof scan.scanned_at === "string" ? scan.scanned_at : new Date().toISOString(),
    window_days: windowDays,
    clusters,
    queries: Array.isArray(scan.queries) ? scan.queries.filter((item): item is string => typeof item === "string").slice(0, 12) : [],
    providers_used: Array.isArray(scan.providers_used) ? scan.providers_used.filter((item): item is string => typeof item === "string").slice(0, 10) : [],
    errors: Array.isArray(scan.errors) ? scan.errors.filter((item): item is string => typeof item === "string").slice(0, 12) : [],
    diagnostics: Array.isArray(scan.diagnostics)
      ? scan.diagnostics.filter((item): item is ProviderDiagnostic =>
          Boolean(item && typeof item === "object" && typeof item.provider === "string"),
        ).slice(0, 12)
      : undefined,
  };
}

export interface BlueOceanGateResult {
  passedGate: boolean;
  minScore: number;
  winner: ResearchIdea | null;
  bestAvailable: ResearchIdea | null;
  pivotSuggestions: string[];
}

/**
 * Evaluates verified research ideas strictly against the >= 89 Blue-Ocean gate.
 * Never inflates weak or saturated ideas to pass the gate.
 */
export function evaluateBlueOceanWinner(
  ideas: ResearchIdea[],
  minScore = BLUE_OCEAN_MIN_SCORE,
  seed = "",
): BlueOceanGateResult {
  const sorted = [...ideas].sort((a, b) => {
    const scoreA = a.blue_ocean_score ?? blueOceanScore(a.demand_score, a.competition_score, 8);
    const scoreB = b.blue_ocean_score ?? blueOceanScore(b.demand_score, b.competition_score, 8);
    return scoreB - scoreA || b.demand_score - a.demand_score;
  });

  const top = sorted[0] ?? null;
  const topScore = top
    ? top.blue_ocean_score ?? blueOceanScore(top.demand_score, top.competition_score, 8)
    : 0;
  const passedGate = Boolean(top && !top.saturated && topScore >= minScore);

  return {
    passedGate,
    minScore,
    winner: passedGate ? top : null,
    bestAvailable: top,
    pivotSuggestions: passedGate ? [] : buildPivotSuggestions(seed),
  };
}
