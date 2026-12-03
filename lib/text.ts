/** Count words in markdown-ish text, ignoring pure markdown punctuation. */
export function countWords(text: string): number {
  const clean = (text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`|~\-]+/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return 0;
  return clean.split(" ").filter(Boolean).length;
}

export function slugify(value: string): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

import { stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";

export function truncate(value: string, max: number): string {
  const clean = stripLoneSurrogatesAndNul((value ?? "").replace(/\s+/g, " ").trim());
  if (clean.length <= max) return clean;
  return stripLoneSurrogatesAndNul(`${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

/** Crude token estimate: ~4 characters per token, plus per-message overhead. */
export function estimateTokens(text: string): number {
  return Math.ceil((text ?? "").length / 4);
}

export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = key(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}
