import { canonicalProfileUrl, creatorProfileFromUrl } from "@/lib/creators/url";
import type { SearchResult } from "@/lib/search/webSearch";
import type { CreatorPlatform } from "@/lib/types";
import type { CreatorSeed } from "@/lib/store/types";
import { truncate } from "@/lib/text";
import type { YouTubeChannel } from "./youtube";

export type CreatorPlatformFilter = CreatorPlatform | "any";

export interface DiscoverInput {
  niche: string;
  platform: CreatorPlatformFilter;
  minFollowers?: number | null;
  maxFollowers?: number | null;
  limit?: number;
  projectId?: string | null;
}

export interface DiscoverDeps {
  searchWeb: (query: string, limit: number) => Promise<SearchResult[]>;
  searchYouTube?: (query: string, limit: number) => Promise<YouTubeChannel[]>;
}

export interface DiscoverResult {
  creators: CreatorSeed[];
  queries: string[];
  providersUsed: string[];
  warnings: string[];
}

const QUERY_PLATFORMS: CreatorPlatform[] = ["instagram", "youtube", "tiktok", "newsletter"];

/** Search operators only; no invented handles or profile URLs. */
export function buildCreatorQueries(
  niche: string,
  platform: CreatorPlatformFilter,
): { query: string; platform: CreatorPlatform }[] {
  const clean = niche.replace(/["\n\r]+/g, " ").trim().slice(0, 120);
  const queries: { query: string; platform: CreatorPlatform }[] = [];

  const add = (platform: CreatorPlatform, query: string) => {
    if (queries.some((item) => item.query === query)) return;
    queries.push({ query, platform });
  };

  const targets = platform === "any" ? QUERY_PLATFORMS : [platform];

  for (const target of targets) {
    if (target === "instagram") {
      add("instagram", `site:instagram.com "${clean}" creator`);
    } else if (target === "tiktok") {
      add("tiktok", `site:tiktok.com "${clean}" creator`);
    } else if (target === "youtube") {
      add("youtube", `site:youtube.com "${clean}" channel`);
    } else {
      add("newsletter", `site:substack.com "${clean}" newsletter`);
      add("newsletter", `"${clean}" newsletter subscribe creator`);
    }
  }

  return queries.slice(0, 4);
}

const FOLLOWER_PATTERNS = [
  /([\d.,]+)\s*([kmb])\+?\s*(?:followers|subscribers|subs|readers|members)/i,
  /([\d,]{3,})\+?\s*(?:followers|subscribers|subs|readers|members)/i,
];

/** Reads a follower count only when the source text states one. */
export function parseFollowerCount(text: string): number | null {
  const clean = (text ?? "").replace(/\u00a0/g, " ");
  for (const pattern of FOLLOWER_PATTERNS) {
    const match = pattern.exec(clean);
    if (!match) continue;
    const raw = match[1].replace(/,/g, "");
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) continue;
    const unit = (match[2] ?? "").toLowerCase();
    const multiplier = unit === "k" ? 1_000 : unit === "m" ? 1_000_000 : unit === "b" ? 1_000_000_000 : 1;
    return Math.round(value * multiplier);
  }
  return null;
}

export function formatFollowerHint(count: number | null): string | null {
  if (!count || count <= 0) return null;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(count);
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "your",
  "you",
  "that",
  "this",
  "from",
  "into",
  "about",
  "how",
  "what",
  "who",
  "are",
  "his",
  "her",
  "their",
  "our",
  "its",
]);

export function nicheTokens(niche: string): string[] {
  return Array.from(
    new Set(
      (niche ?? "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
    ),
  ).slice(0, 6);
}

/** Deterministic 1-100 niche fit from real title, snippet, and handle text. */
export function scoreNicheFit(
  niche: string,
  input: { title?: string; snippet?: string; handle?: string },
): number {
  const tokens = nicheTokens(niche);
  const haystack = `${input.title ?? ""} ${input.snippet ?? ""} ${input.handle ?? ""}`.toLowerCase();
  const matches = tokens.filter((token) => haystack.includes(token)).length;
  const base = 42 + Math.min(4, matches) * 13;
  const bioBonus = (input.snippet ?? "").length >= 120 ? 5 : 0;
  return Math.max(1, Math.min(100, base + bioBonus));
}

function isWithinRange(
  count: number | null,
  min?: number | null,
  max?: number | null,
): boolean {
  if (count === null) return true;
  if (typeof min === "number" && min > 0 && count < min) return false;
  if (typeof max === "number" && max > 0 && count > max) return false;
  return true;
}

export function creatorSeedFromSearchResult(
  result: SearchResult,
  input: DiscoverInput,
): CreatorSeed | null {
  const ref = creatorProfileFromUrl(result.url);
  if (!ref) return null;
  if (input.platform !== "any" && ref.platform !== input.platform) return null;

  const followerCount = parseFollowerCount(`${result.title} ${result.snippet}`);
  if (!isWithinRange(followerCount, input.minFollowers, input.maxFollowers)) return null;

  return {
    projectId: input.projectId ?? null,
    name: truncate(result.title || ref.handle, 120),
    handle: ref.handle,
    platform: ref.platform,
    profileUrl: canonicalProfileUrl(ref.profileUrl) || ref.profileUrl,
    bioSnippet: truncate(result.snippet, 400),
    niche: truncate(input.niche, 160),
    followerHint: formatFollowerHint(followerCount),
    followerCount,
    fitScore: scoreNicheFit(input.niche, {
      title: result.title,
      snippet: result.snippet,
      handle: ref.handle,
    }),
    email: null,
    emailType: null,
    mxVerified: false,
    website: null,
    contactSourceUrl: null,
    contactStatus: "dm_only",
    discoveredVia: result.provider,
  };
}

function youtubeSeed(channel: YouTubeChannel, input: DiscoverInput): CreatorSeed | null {
  if (input.platform !== "any" && input.platform !== "youtube") return null;
  if (!channel.url) return null;
  if (!isWithinRange(channel.subscriberCount, input.minFollowers, input.maxFollowers)) return null;

  return {
    projectId: input.projectId ?? null,
    name: truncate(channel.title, 120),
    handle: channel.handle ? `@${channel.handle.replace(/^@+/, "")}` : channel.id,
    platform: "youtube",
    profileUrl: canonicalProfileUrl(channel.url) || channel.url,
    bioSnippet: truncate(channel.description, 400),
    niche: truncate(input.niche, 160),
    followerHint: formatFollowerHint(channel.subscriberCount),
    followerCount: channel.subscriberCount,
    fitScore: scoreNicheFit(input.niche, {
      title: channel.title,
      snippet: channel.description,
      handle: channel.handle ?? undefined,
    }),
    email: null,
    emailType: null,
    mxVerified: false,
    website: null,
    contactSourceUrl: null,
    contactStatus: "dm_only",
    discoveredVia: "youtube_data_api",
  };
}

/**
 * Discovery: web search cascade + optional YouTube Data API. Only real profile
 * URLs become leads; follower counts exist only when a source stated them.
 */
export async function discoverCreators(
  input: DiscoverInput,
  deps: DiscoverDeps,
): Promise<DiscoverResult> {
  const niche = (input.niche ?? "").trim();
  if (niche.length < 2) {
    return { creators: [], queries: [], providersUsed: [], warnings: ["Add a niche first."] };
  }

  const targets = buildCreatorQueries(niche, input.platform);
  const warnings: string[] = [];
  const providers = new Set<string>();
  const seeds: CreatorSeed[] = [];

  const searchTasks = targets.map(async (target) => {
    try {
      const results = await deps.searchWeb(target.query, 8);
      for (const result of results) providers.add(result.provider);
      return results.map((result) => creatorSeedFromSearchResult(result, input));
    } catch (error) {
      warnings.push(`${target.platform} search failed: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  });

  const youtubeTask =
    deps.searchYouTube && (input.platform === "any" || input.platform === "youtube")
      ? deps
          .searchYouTube(`${niche} creator`, 8)
          .then((channels) => {
            if (channels.length > 0) providers.add("youtube_data_api");
            return channels.map((channel) => youtubeSeed(channel, input));
          })
          .catch((error: unknown) => {
            warnings.push(
              `YouTube lookup failed: ${error instanceof Error ? error.message : String(error)}`,
            );
            return [];
          })
      : Promise.resolve([]);

  const [webResults, youtubeResults] = await Promise.all([
    Promise.all(searchTasks),
    youtubeTask,
  ]);

  for (const batch of webResults) {
    for (const seed of batch) if (seed) seeds.push(seed);
  }
  for (const seed of youtubeResults) if (seed) seeds.push(seed);

  const seen = new Set<string>();
  const unique: CreatorSeed[] = [];
  for (const seed of seeds.sort((a, b) => b.fitScore - a.fitScore)) {
    if (seen.has(seed.profileUrl)) continue;
    seen.add(seed.profileUrl);
    unique.push(seed);
  }

  return {
    creators: unique.slice(0, Math.max(1, Math.min(40, input.limit ?? 24))),
    queries: targets.map((target) => target.query),
    providersUsed: Array.from(providers),
    warnings,
  };
}
