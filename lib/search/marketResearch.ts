import type {
  BuyerQuote,
  PaidProduct,
  ResearchIdea,
  ResearchMeta,
  VerifiedSource,
} from "@/lib/types";
import { clampInt, slugify, truncate, uniqueBy } from "@/lib/text";
import { runApifySearch } from "./apify";
import { fetchRedditSearch, type RedditPost } from "./reddit";
import {
  canonicalizeUrl,
  cascadeSearch,
  extractDomain,
  isRealSourceUrl,
  type SearchKeys,
} from "./webSearch";

export interface EvidenceItem {
  title: string;
  url: string;
  snippet: string;
  platform: string;
  source: string;
}

export interface ResearchEvidence {
  seed: string;
  items: EvidenceItem[];
  redditPosts: RedditPost[];
  queries: string[];
  providersUsed: string[];
  errors: string[];
}

/** Auto-discovery seeds used when the user leaves the niche field blank. */
export const DEFAULT_DISCOVERY_SEEDS = [
  "freelance client acquisition",
  "small business bookkeeping",
  "first-time landlord",
  "etsy digital product sellers",
];

const MARKETPLACE_HOSTS = ["etsy.com", "amazon.", "gumroad.com", "whop.com"];

export function buildResearchQueries(seed: string): string[] {
  const clean = seed.trim();
  return [
    `${clean} "i struggle" OR "so frustrating" site:reddit.com`,
    `${clean} problems complaints forum`,
    `${clean} site:etsy.com`,
    `${clean} site:amazon.com`,
    `${clean} site:gumroad.com OR site:whop.com`,
    `${clean} guide statistics`,
  ];
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

export function redditPostToEvidence(post: RedditPost): EvidenceItem {
  return {
    title: post.title,
    url: post.url,
    snippet: truncate(post.selftext || post.title, 700),
    platform: post.subreddit ? `reddit.com/r/${post.subreddit}` : "reddit.com",
    source: "reddit",
  };
}

/**
 * Collects live evidence from Reddit JSON and the search cascade. Works with
 * zero keys (Reddit + DuckDuckGo) and never invents a result.
 */
export async function collectEvidence(
  seed: string,
  keys: SearchKeys = {},
  fetchImpl: typeof fetch = fetch,
): Promise<ResearchEvidence> {
  const cleanSeed = seed.trim();
  const queries = buildResearchQueries(cleanSeed);
  const errors: string[] = [];
  const providersUsed = new Set<string>();
  const deadline = Date.now() + 18_000;

  const redditQueries = [cleanSeed, `${cleanSeed} problems`];
  const redditResults = await mapLimit(redditQueries, 2, (query) =>
    fetchRedditSearch(query, 15, fetchImpl),
  );

  const posts = uniqueBy(
    redditResults.flatMap((result) => result.posts),
    (post) => canonicalizeUrl(post.url),
  );
  if (posts.length > 0) providersUsed.add("reddit");
  for (const result of redditResults) if (result.error) errors.push(result.error);

  const webOutcomes = await mapLimit(queries, 3, async (query) => {
    if (Date.now() > deadline) {
      return { results: [], providersTried: [], errors: [`deadline: skipped "${query}"`] };
    }
    return cascadeSearch(query, keys, 6, fetchImpl);
  });

  const webItems: EvidenceItem[] = [];
  for (const outcome of webOutcomes) {
    outcome.providersTried.forEach((provider) => providersUsed.add(provider));
    errors.push(...outcome.errors);
    for (const result of outcome.results) {
      webItems.push({
        title: result.title,
        url: result.url,
        snippet: truncate(result.snippet, 700),
        platform: result.domain,
        source: result.domain,
      });
    }
  }

  // Optional deeper scrape, only when the free cascade came back thin.
  if (keys.apify?.trim() && webItems.length < 4) {
    try {
      const apify = await runApifySearch(keys.apify, cleanSeed, 8, fetchImpl);
      if (apify.length > 0) providersUsed.add("apify");
      for (const result of apify) {
        webItems.push({
          title: result.title,
          url: result.url,
          snippet: truncate(result.snippet, 700),
          platform: result.domain,
          source: "apify",
        });
      }
    } catch (error) {
      errors.push(`apify: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const items = uniqueBy(
    [...posts.map(redditPostToEvidence), ...webItems].filter((item) => isRealSourceUrl(item.url)),
    (item) => canonicalizeUrl(item.url),
  );

  return {
    seed: cleanSeed,
    items,
    redditPosts: posts,
    queries: [...redditQueries.map((query) => `reddit: ${query}`), ...queries],
    providersUsed: Array.from(providersUsed),
    errors: uniqueBy(errors, (error) => error).slice(0, 12),
  };
}

export function evidenceUrlIndex(evidence: ResearchEvidence): Map<string, EvidenceItem> {
  const index = new Map<string, EvidenceItem>();
  for (const item of evidence.items) {
    const key = canonicalizeUrl(item.url);
    if (key) index.set(key, item);
  }
  return index;
}

export function buildEvidenceDigest(evidence: ResearchEvidence, maxChars = 9_000): string {
  const lines = evidence.items.map((item, index) => {
    const detail = item.snippet ? ` — ${truncate(item.snippet, 260)}` : "";
    return `${index + 1}. [${item.platform}] ${truncate(item.title, 160)}${detail}\n   URL: ${item.url}`;
  });
  const digest = lines.join("\n");
  return digest.length > maxChars ? `${digest.slice(0, maxChars)}\n[digest truncated]` : digest;
}

function marketplaceProducts(evidence: ResearchEvidence): PaidProduct[] {
  return evidence.items
    .filter((item) =>
      MARKETPLACE_HOSTS.some((host) => item.platform.toLowerCase().includes(host)),
    )
    .slice(0, 5)
    .map((item) => ({
      title: truncate(item.title, 120),
      price_hint: "Listed publicly on the marketplace",
      platform: item.platform,
      url: item.url,
    }));
}

function sourcesFrom(evidence: ResearchEvidence, seed: string, take = 5): VerifiedSource[] {
  const lower = seed.toLowerCase();
  const ranked = [...evidence.items].sort((a, b) => {
    const score = (item: EvidenceItem) =>
      (item.platform.includes("reddit") ? 1 : 0) +
      (item.title.toLowerCase().includes(lower) ? 2 : 0) +
      (item.snippet.length > 120 ? 1 : 0);
    return score(b) - score(a);
  });
  return ranked.slice(0, take).map((item) => ({
    title: truncate(item.title, 140),
    url: item.url,
    summary: truncate(item.snippet || `Live result from ${item.platform}.`, 240),
  }));
}

function quotesFrom(posts: RedditPost[], items: EvidenceItem[], take = 3): BuyerQuote[] {
  const fromReddit: BuyerQuote[] = posts.slice(0, take).map((post) => ({
    quote: truncate(post.selftext || post.title, 260),
    source_url: post.url,
    platform: post.subreddit ? `Reddit · r/${post.subreddit}` : "Reddit",
  }));
  if (fromReddit.length >= take) return fromReddit;

  const fromWeb: BuyerQuote[] = items
    .filter((item) => item.snippet.length > 60 && !item.platform.includes("reddit"))
    .slice(0, take - fromReddit.length)
    .map((item) => ({
      quote: truncate(item.snippet, 240),
      source_url: item.url,
      platform: item.platform,
    }));
  return [...fromReddit, ...fromWeb];
}

function verdictFor(demand: number, competition: number): string {
  const gap = demand - competition;
  if (gap >= 20) return "High opportunity: strong demand with thin, beatable competition.";
  if (gap >= 5) return "Solid opportunity: proven demand, differentiated angle needed.";
  if (gap >= -10) return "Crowded but viable: win with a narrower buyer and sharper promise.";
  return "Saturated: only pursue with a sharply specific audience or unfair advantage.";
}

/**
 * Deterministic, evidence-only ideas. Used when every AI engine is missing or
 * cooling down, so the research step still returns real, clickable sources.
 */
export function buildEvidenceIdeas(seed: string, evidence: ResearchEvidence): ResearchIdea[] {
  if (evidence.items.length === 0) return [];

  const anchors = [...evidence.redditPosts].sort(
    (a, b) => b.score + b.numComments * 2 - (a.score + a.numComments * 2),
  );
  const usedUrls = new Set<string>();
  const ideas: ResearchIdea[] = [];
  const products = marketplaceProducts(evidence);
  const sources = sourcesFrom(evidence, seed, 6);

  const anchorFor = (): { title: string; url: string; quote: string } | null => {
    for (const post of anchors) {
      if (usedUrls.has(post.url)) continue;
      usedUrls.add(post.url);
      return { title: post.title, url: post.url, quote: post.selftext || post.title };
    }
    const fallback = evidence.items.find((item) => !usedUrls.has(item.url));
    if (!fallback) return null;
    usedUrls.add(fallback.url);
    return { title: fallback.title, url: fallback.url, quote: fallback.snippet || fallback.title };
  };

  for (let index = 0; index < 4; index += 1) {
    const anchor = anchorFor();
    if (!anchor) break;

    const demand = clampInt(
      52 + Math.round(Math.log2(1 + Math.max(0, anchors[index]?.score ?? 0)) * 5) + index,
      20,
      96,
      60,
    );
    const competition = clampInt(20 + products.length * 9 + sources.length * 2, 10, 92, 45);
    const topic = truncate(
      anchor.title
        .replace(/^(?:i|we)\s+(?:need|want|am|feel|keep)\s+/i, "")
        .replace(/^(?:help|advice)\s*[:!-]\s*/i, ""),
      110,
    );

    ideas.push({
      id: `${slugify(topic) || `idea-${index + 1}`}-${index + 1}`,
      topic,
      demand_score: demand,
      competition_score: competition,
      opportunity_verdict: verdictFor(demand, competition),
      target_buyer: `People already searching for "${seed}" who are stuck and want a step-by-step path.`,
      core_pain: truncate(anchor.quote, 220),
      core_promise: `A practical, step-by-step system for ${seed} that removes the guesswork.`,
      before_state: `Overwhelmed by scattered advice about ${seed}, unsure what to do first.`,
      after_state: `Following a clear sequence with templates, checklists, and a 14-day plan.`,
      real_buyer_quotes: [
        {
          quote: truncate(anchor.quote, 260),
          source_url: anchor.url,
          platform: evidence.redditPosts.some((post) => post.url === anchor.url)
            ? "Reddit"
            : extractDomain(anchor.url),
        },
        ...quotesFrom(evidence.redditPosts.filter((post) => post.url !== anchor.url), evidence.items, 2),
      ].slice(0, 3),
      existing_paid_products: products.slice(0, 4),
      verified_sources: sources.slice(0, 5),
    });
  }

  return ideas.slice(0, 4);
}

function cleanString(value: unknown, max = 500): string {
  return typeof value === "string" ? truncate(value.replace(/\s+/g, " ").trim(), max) : "";
}

function normalizeUrlList(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

/**
 * Post-LLM guardrail: every URL a model returns must exist in the evidence we
 * actually fetched. Anything else is dropped, so a hallucinated link can never
 * reach the UI or the ebook.
 */
export function validateResearchIdeas(
  rawIdeas: unknown,
  evidence: ResearchEvidence,
): ResearchIdea[] {
  const index = evidenceUrlIndex(evidence);
  if (!Array.isArray(rawIdeas)) return [];

  const ideas: ResearchIdea[] = [];
  const seenIds = new Set<string>();

  rawIdeas.forEach((raw, position) => {
    if (!raw || typeof raw !== "object") return;
    const record = raw as Record<string, unknown>;
    const topic = cleanString(record.topic, 140);
    if (!topic) return;

    const quotes: BuyerQuote[] = [];
    for (const entry of normalizeUrlList(record.real_buyer_quotes)) {
      if (!entry || typeof entry !== "object") continue;
      const quote = cleanString((entry as Record<string, unknown>).quote, 320);
      const url = cleanString((entry as Record<string, unknown>).source_url, 900);
      const known = index.get(canonicalizeUrl(url));
      if (!quote || !known) continue;
      quotes.push({
        quote,
        source_url: known.url,
        platform: cleanString((entry as Record<string, unknown>).platform, 60) || known.platform,
      });
    }

    const products: PaidProduct[] = [];
    for (const entry of normalizeUrlList(record.existing_paid_products)) {
      if (!entry || typeof entry !== "object") continue;
      const url = cleanString((entry as Record<string, unknown>).url, 900);
      const known = index.get(canonicalizeUrl(url));
      const isMarketplace =
        known &&
        MARKETPLACE_HOSTS.some((host) => known.platform.toLowerCase().includes(host));
      if (!known || !isMarketplace) continue;
      products.push({
        title: cleanString((entry as Record<string, unknown>).title, 140) || known.title,
        price_hint:
          cleanString((entry as Record<string, unknown>).price_hint, 60) ||
          "Price not listed in the result",
        platform: cleanString((entry as Record<string, unknown>).platform, 60) || known.platform,
        url: known.url,
      });
    }

    const sources: VerifiedSource[] = [];
    for (const entry of normalizeUrlList(record.verified_sources)) {
      if (!entry || typeof entry !== "object") continue;
      const url = cleanString((entry as Record<string, unknown>).url, 900);
      const known = index.get(canonicalizeUrl(url));
      if (!known) continue;
      sources.push({
        title: cleanString((entry as Record<string, unknown>).title, 160) || known.title,
        url: known.url,
        summary:
          cleanString((entry as Record<string, unknown>).summary, 280) ||
          truncate(known.snippet, 240),
      });
    }

    const demand = clampInt(record.demand_score, 1, 100, 50);
    const competition = clampInt(record.competition_score, 1, 100, 50);
    const baseId = slugify(topic) || `idea-${position + 1}`;
    let id = baseId;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    seenIds.add(id);

    ideas.push({
      id,
      topic,
      demand_score: demand,
      competition_score: competition,
      opportunity_verdict:
        cleanString(record.opportunity_verdict, 220) || verdictFor(demand, competition),
      target_buyer: cleanString(record.target_buyer, 320),
      core_pain: cleanString(record.core_pain, 320),
      core_promise: cleanString(record.core_promise, 320),
      before_state: cleanString(record.before_state, 260),
      after_state: cleanString(record.after_state, 260),
      real_buyer_quotes: quotes.slice(0, 4),
      existing_paid_products: products.slice(0, 5),
      verified_sources: sources.slice(0, 6),
    });
  });

  return ideas.slice(0, 4);
}

/** Fills any missing angles with evidence-only ideas, never invented ones. */
export function ensureFourIdeas(
  ideas: ResearchIdea[],
  seed: string,
  evidence: ResearchEvidence,
): ResearchIdea[] {
  const merged = [...ideas];
  if (merged.length >= 4) return merged.slice(0, 4);
  const fallback = buildEvidenceIdeas(seed, evidence);
  for (const idea of fallback) {
    if (merged.length >= 4) break;
    if (merged.some((existing) => existing.topic.toLowerCase() === idea.topic.toLowerCase())) {
      continue;
    }
    merged.push(idea);
  }
  return merged.slice(0, 4);
}

export function buildResearchMeta(
  seed: string,
  evidence: ResearchEvidence,
  synthesis: "ai" | "evidence",
  notes: string[] = [],
): ResearchMeta {
  return {
    seed,
    generated_at: new Date().toISOString(),
    evidence_count: evidence.items.length,
    queries_run: evidence.queries.length,
    providers_used: evidence.providersUsed,
    synthesis,
    notes,
  };
}
