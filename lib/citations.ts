import type { Citation, VerifiedSource } from "@/lib/types";
import { canonicalizeUrl } from "@/lib/search/webSearch";
import { truncate } from "@/lib/text";

const LINK_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/**
 * Keeps only links that exist in the verified source list. A model-written URL
 * that was never fetched is dropped from the chapter's citations entirely.
 */
export function extractCitations(markdown: string, sources: VerifiedSource[]): Citation[] {
  const allowed = new Map<string, VerifiedSource>();
  for (const source of sources) {
    const key = canonicalizeUrl(source.url);
    if (key) allowed.set(key, source);
  }

  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const match of (markdown ?? "").matchAll(LINK_PATTERN)) {
    const label = truncate(match[1] ?? "", 120);
    const key = canonicalizeUrl(match[2] ?? "");
    const known = allowed.get(key);
    if (!known || seen.has(key)) continue;
    seen.add(key);
    citations.push({ label: label || known.title, url: known.url });
  }
  return citations;
}

/** Rewrites hallucinated links to plain text so a reader can never click one. */
export function stripUnknownLinks(markdown: string, sources: VerifiedSource[]): string {
  const allowed = new Set(sources.map((source) => canonicalizeUrl(source.url)));
  return (markdown ?? "").replace(LINK_PATTERN, (match, label: string, url: string) => {
    return allowed.has(canonicalizeUrl(url)) ? match : label;
  });
}
