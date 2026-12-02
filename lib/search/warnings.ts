import type { SearchKeys } from "./webSearch";

export const EMPTY_SEARCH_WARNING =
  "Live search returned 0 results on this host — add a free Tavily, Exa, or YouTube key in Settings";

export const KEYLESS_SEARCH_PROVIDERS = [
  "duckduckgo",
  "hackernews",
  "googlenews",
  "wikipedia",
  "reddit",
] as const;

export function hasConfiguredSearchKey(keys: SearchKeys): boolean {
  return Object.values(keys).some(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
}

export function usesOnlyKeylessProviders(providers: string[]): boolean {
  return (
    providers.length > 0 &&
    providers.every((provider) =>
      (KEYLESS_SEARCH_PROVIDERS as readonly string[]).includes(provider),
    )
  );
}

/**
 * A single, structured warning for the UI when a live search comes back empty.
 * It never claims a key is missing when one is configured and simply failed.
 */
export function emptySearchWarning(keys: SearchKeys, resultCount: number): string | null {
  if (resultCount > 0) return null;
  if (hasConfiguredSearchKey(keys)) {
    return "Live search returned 0 results on this host — check the saved search key, or add another provider in Settings";
  }
  return EMPTY_SEARCH_WARNING;
}

export function mergeWarnings(
  ...warnings: (string | null | undefined)[]
): string[] {
  return Array.from(
    new Set(warnings.filter((value): value is string => Boolean(value?.trim()))),
  );
}
