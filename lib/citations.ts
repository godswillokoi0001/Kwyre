import type { Citation, VerifiedSource } from "@/lib/types";
import { canonicalizeUrl, isRealSourceUrl } from "@/lib/search/webSearch";
import { truncate } from "@/lib/text";

const LINK_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

function looksLikeBareSiteLabel(label: string): boolean {
  const clean = label.trim();
  return /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(clean);
}

/**
 * Keeps only links that exist in the verified source list and pass URL quality
 * checks. A model-written or junk URL is dropped from citations entirely.
 */
export function extractCitations(markdown: string, sources: VerifiedSource[]): Citation[] {
  const allowed = new Map<string, VerifiedSource>();
  for (const source of sources) {
    if (!isRealSourceUrl(source.url)) continue;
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

/**
 * Rewrites hallucinated or junk links cleanly. If the link text was just a
 * bare domain/site name slammed onto the end of a sentence, drops it instead
 * of leaving "...replied Site.World." in prose.
 */
export function stripUnknownLinks(markdown: string, sources: VerifiedSource[]): string {
  const allowed = new Set(
    sources.filter((source) => isRealSourceUrl(source.url)).map((source) => canonicalizeUrl(source.url)),
  );
  return (markdown ?? "")
    .replace(LINK_PATTERN, (match, label: string, url: string) => {
      if (isRealSourceUrl(url) && allowed.has(canonicalizeUrl(url))) return match;
      return looksLikeBareSiteLabel(label) ? "" : label;
    })
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/([^\S\r\n]{2,})/g, " ");
}
