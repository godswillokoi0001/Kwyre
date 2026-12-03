import { isLoginWall } from "@/lib/creators/enrich";
import { isPublicHttpUrl } from "@/lib/creators/url";
import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";
import { decodeHtmlEntities, stripHtml, type SearchResult } from "@/lib/search/webSearch";
import { truncate, uniqueBy } from "@/lib/text";

export const runtime = "nodejs";

export interface FetchCreatorSamplesInput {
  handle?: string | null;
  name?: string | null;
  platform?: string | null;
  profileUrl?: string | null;
  bioSnippet?: string | null;
  niche?: string | null;
}

export interface CreatorSampleSource {
  title: string;
  url: string;
  excerpt: string;
  kind: "profile" | "article" | "search";
}

export interface FetchCreatorSamplesResult {
  handle: string;
  name: string;
  niche: string;
  audienceNotes: string;
  samplesText: string;
  samplesCount: number;
  sources: CreatorSampleSource[];
  limitedByLoginWall: boolean;
  note: string;
}

const CREATOR_SAMPLE_UA =
  "Mozilla/5.0 (compatible; KwyreVoiceFetcher/1.0; +https://kwyre.app)";

const MAX_REDIRECTS = 3;

function normalizeHandle(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim().replace(/^@+/, "");
  return clean ? `@${clean}` : "";
}

async function fetchPublicHtml(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ url: string; html: string } | null> {
  if (!isPublicHttpUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let current = url.trim();

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!isPublicHttpUrl(current)) return null;
      const res = await fetchImpl(current, {
        headers: {
          "User-Agent": CREATOR_SAMPLE_UA,
          Accept: "text/html,application/xhtml+xml",
        },
        signal: controller.signal,
        cache: "no-store",
        redirect: "manual",
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) return null;
        let next: string;
        try {
          next = new URL(location, current).toString();
        } catch {
          return null;
        }
        if (!isPublicHttpUrl(next)) return null;
        current = next;
        continue;
      }

      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType && !/text\/html|application\/xhtml/i.test(contentType)) return null;
      const html = (await res.text()).slice(0, 450_000);
      return { url: res.url || current, html };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractMetaDescription(html: string): string {
  const patterns = [
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i,
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i,
  ];
  for (const re of patterns) {
    const match = re.exec(html);
    if (match?.[1]) {
      const clean = stripLoneSurrogatesAndNul(decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim());
      if (clean.length >= 25) return clean;
    }
  }
  return "";
}

function extractPageParagraphs(html: string): string[] {
  const withoutChrome = (html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

  const blocks: string[] = [];
  for (const match of withoutChrome.matchAll(/<(?:p|blockquote)\b[^>]*>([\s\S]*?)<\/(?:p|blockquote)>/gi)) {
    const text = stripLoneSurrogatesAndNul(stripHtml(match[1] ?? ""));
    if (text.length < 45 || text.length > 900) continue;
    if (/\b(cookie|privacy policy|terms of service|sign in|log in|javascript is required|subscribe now)\b/i.test(text)) {
      continue;
    }
    blocks.push(text);
    if (blocks.length >= 6) break;
  }

  if (blocks.length > 0) return blocks;

  const meta = extractMetaDescription(html);
  return meta ? [meta] : [];
}

/**
 * Gathers real public writing samples for a creator strictly from their public URL
 * (when not behind a login wall) and live search snippets — never inventing quotes or bios.
 */
export async function fetchCreatorWritingSamples(
  input: FetchCreatorSamplesInput,
  deps: {
    fetchImpl?: typeof fetch;
    searchWeb?: (query: string, limit: number) => Promise<SearchResult[]>;
  } = {},
): Promise<FetchCreatorSamplesResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const handle = normalizeHandle(input.handle);
  const name = stripLoneSurrogatesAndNul((input.name ?? "").trim()) || handle || "Creator";
  const niche = stripLoneSurrogatesAndNul((input.niche ?? "").trim());
  const bioSnippet = stripLoneSurrogatesAndNul((input.bioSnippet ?? "").trim());
  const profileUrl = (input.profileUrl ?? "").trim();
  const isSocialWallHost =
    /(?:^|\.)(?:instagram\.com|tiktok\.com)$/i.test((() => {
      try {
        return new URL(profileUrl).hostname.replace(/^www\./i, "");
      } catch {
        return "";
      }
    })());

  const sources: CreatorSampleSource[] = [];
  let limitedByLoginWall = false;

  if (profileUrl && isPublicHttpUrl(profileUrl)) {
    const page = await fetchPublicHtml(profileUrl, fetchImpl, 7_000);
    if (!page || isLoginWall(page)) {
      limitedByLoginWall = true;
    } else {
      const meta = extractMetaDescription(page.html);
      const paragraphs = extractPageParagraphs(page.html);
      const snippets = uniqueBy(
        [meta, ...paragraphs].filter((text) => text.length >= 30),
        (text) => text.toLowerCase().slice(0, 80),
      ).slice(0, 3);
      for (const excerpt of snippets) {
        sources.push({
          title: `${name} — Public Profile`,
          url: page.url,
          excerpt: truncate(excerpt, 520),
          kind: "profile",
        });
      }
      if (snippets.length === 0 && isSocialWallHost) {
        limitedByLoginWall = true;
      }
    }
  }

  if (bioSnippet.length >= 25 && isPublicHttpUrl(profileUrl)) {
    const alreadyHas = sources.some((s) =>
      s.excerpt.toLowerCase().includes(bioSnippet.toLowerCase().slice(0, 30)),
    );
    if (!alreadyHas) {
      sources.push({
        title: `${name} — Search Bio`,
        url: profileUrl,
        excerpt: truncate(bioSnippet, 420),
        kind: "search",
      });
    }
  }

  if (deps.searchWeb && (handle || name !== "Creator")) {
    const queryTerm = handle ? handle.replace(/^@/, "") : name;
    const queries = [
      `"${queryTerm}" ${niche ? niche.split(/\s+/).slice(0, 4).join(" ") : "creator"}`.trim(),
      `${name} newsletter OR youtube OR article OR posts`.trim(),
    ];

    for (const query of queries) {
      try {
        const results = await deps.searchWeb(query, 4);
        for (const result of results) {
          if (!isPublicHttpUrl(result.url)) continue;
          const cleanExcerpt = stripLoneSurrogatesAndNul(result.snippet.trim());
          if (cleanExcerpt.length < 40) continue;
          const dupe = sources.some(
            (existing) =>
              existing.url === result.url ||
              existing.excerpt.toLowerCase().slice(0, 60) ===
                cleanExcerpt.toLowerCase().slice(0, 60),
          );
          if (dupe) continue;
          sources.push({
            title: truncate(stripLoneSurrogatesAndNul(result.title) || result.domain, 100),
            url: result.url,
            excerpt: truncate(cleanExcerpt, 460),
            kind: "article",
          });
          if (sources.length >= 6) break;
        }
      } catch {
        // Ignore single search failures cleanly
      }
      if (sources.length >= 5) break;
    }
  }

  if (sources.length <= 1 && isSocialWallHost) {
    limitedByLoginWall = true;
  }

  const samplesText = sources.map((item) => item.excerpt).join("\n\n");
  const audienceNotes = bioSnippet
    ? truncate(bioSnippet, 280)
    : sources[0]?.excerpt
      ? truncate(sources[0].excerpt, 240)
      : niche
        ? `Readers and followers interested in ${niche}.`
        : "";

  const note = limitedByLoginWall
    ? "Loaded public bio & web posts — paste 2–3 extra captions if you want an even tighter voice match."
    : sources.length > 0
      ? `Loaded ${sources.length} real public writing sample${sources.length === 1 ? "" : "s"} for ${handle || name}.`
      : "No public writing excerpts could be retrieved automatically — paste 2–3 captions or newsletter paragraphs below.";

  return {
    handle,
    name,
    niche,
    audienceNotes,
    samplesText,
    samplesCount: sources.length,
    sources,
    limitedByLoginWall,
    note,
  };
}
