import type { CreatorPlatform } from "@/lib/types";

const BLOCKED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "example.com",
  "example.org",
  "example.net",
];

const SOCIAL_HOSTS: { platform: string; pattern: RegExp }[] = [
  { platform: "instagram", pattern: /(^|\.)instagram\.com$/i },
  { platform: "youtube", pattern: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i },
  { platform: "tiktok", pattern: /(^|\.)tiktok\.com$/i },
  { platform: "x", pattern: /(^|\.)(x|twitter)\.com$/i },
  { platform: "linkedin", pattern: /(^|\.)linkedin\.com$/i },
  { platform: "facebook", pattern: /(^|\.)facebook\.com$/i },
  { platform: "threads", pattern: /(^|\.)threads\.net$/i },
  { platform: "pinterest", pattern: /(^|\.)pinterest\.[a-z.]+$/i },
];

const LINK_IN_BIO_HOSTS =
  /(^|\.)(linktr\.ee|linktree\.com|beacons\.ai|stan\.store|bio\.link|linkin\.bio|tap\.bio|campsite\.bio|allmylinks\.com|milkshake\.app|linkfly\.to|beacons\.page)$/i;

const NEWSLETTER_HOSTS =
  /(^|\.)(substack\.com|beehiiv\.com|ghost\.io|buttondown\.email|revue\.email|convertkit\.com|kit\.com)$/i;

function looksLikeIpv4(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

/** Public http(s) only. This is the SSRF gate for every page we fetch. */
export function isPublicHttpUrl(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const value = raw.trim();
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (!host.includes(".")) return false;
    if (BLOCKED_HOSTS.includes(host)) return false;
    if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
      return false;
    }
    if (looksLikeIpv4(host)) {
      const [a, b] = host.split(".").map(Number);
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 192 && b === 168) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Canonical form used for dedupe: no hash, no tracking params, no trailing slash. */
export function canonicalProfileUrl(raw: string): string {
  if (!isPublicHttpUrl(raw)) return "";
  try {
    const url = new URL(raw.trim());
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        /^utm_/i.test(key) ||
        /^(?:fbclid|gclid|mc_cid|mc_eid|ref|igshid|igsh|si)$/i.test(key)
      ) {
        url.searchParams.delete(key);
      }
    }
    url.hostname = url.hostname.replace(/^www\./i, "").toLowerCase();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function isLinkInBioUrl(raw: string): boolean {
  try {
    return LINK_IN_BIO_HOSTS.test(new URL(raw).hostname);
  } catch {
    return false;
  }
}

export function socialPlatformForUrl(raw: string): string | null {
  try {
    const host = new URL(raw).hostname;
    return SOCIAL_HOSTS.find((entry) => entry.pattern.test(host))?.platform ?? null;
  } catch {
    return null;
  }
}

export interface CreatorProfileRef {
  platform: CreatorPlatform;
  handle: string;
  profileUrl: string;
}

const INSTAGRAM_RESERVED = new Set([
  "p",
  "reel",
  "reels",
  "explore",
  "accounts",
  "stories",
  "tv",
  "about",
  "directory",
  "legal",
  "developer",
  "api",
]);

const YOUTUBE_RESERVED = new Set([
  "watch",
  "results",
  "playlist",
  "shorts",
  "hashtag",
  "feed",
  "about",
  "premium",
  "gaming",
  "music",
]);

function cleanHandle(value: string): string {
  return value.trim().replace(/^@+/, "").replace(/[^A-Za-z0-9._-]/g, "");
}

/**
 * Turns a search result URL into a real public creator profile. Returns null for
 * posts, reels, search pages, hashtags, and anything that is not a profile.
 */
export function creatorProfileFromUrl(
  raw: string,
  options: { allowWebsite?: boolean } = {},
): CreatorProfileRef | null {
  if (!isPublicHttpUrl(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    if (host !== "instagram.com") return null;
    const first = (segments[0] ?? "").toLowerCase();
    if (!first || INSTAGRAM_RESERVED.has(first)) return null;
    const handle = cleanHandle(segments[0]);
    if (handle.length < 2) return null;
    return {
      platform: "instagram",
      handle: `@${handle}`,
      profileUrl: `https://www.instagram.com/${handle}/`,
    };
  }

  if (host === "tiktok.com" || host === "m.tiktok.com") {
    const first = segments[0] ?? "";
    if (!first.startsWith("@")) return null;
    const handle = cleanHandle(first);
    if (handle.length < 2) return null;
    return {
      platform: "tiktok",
      handle: `@${handle}`,
      profileUrl: `https://www.tiktok.com/@${handle}`,
    };
  }

  if (host === "youtube.com" || host === "m.youtube.com") {
    const first = (segments[0] ?? "").toLowerCase();
    if (!first || YOUTUBE_RESERVED.has(first)) return null;
    if (first.startsWith("@")) {
      const handle = cleanHandle(segments[0]);
      if (handle.length < 2) return null;
      return {
        platform: "youtube",
        handle: `@${handle}`,
        profileUrl: `https://www.youtube.com/@${handle}`,
      };
    }
    if (first === "channel" && segments[1]) {
      const id = segments[1].replace(/[^A-Za-z0-9_-]/g, "");
      if (id.length < 10) return null;
      return {
        platform: "youtube",
        handle: id,
        profileUrl: `https://www.youtube.com/channel/${id}`,
      };
    }
    if ((first === "c" || first === "user") && segments[1]) {
      const handle = cleanHandle(segments[1]);
      if (handle.length < 2) return null;
      return {
        platform: "youtube",
        handle: `@${handle}`,
        profileUrl: `https://www.youtube.com/${first}/${handle}`,
      };
    }
    return null;
  }

  if (NEWSLETTER_HOSTS.test(host)) {
    const handle = host.endsWith(".substack.com") || host.endsWith(".beehiiv.com")
      ? host.split(".")[0]
      : host;
    return {
      platform: "newsletter",
      handle,
      profileUrl: `https://${host}/`,
    };
  }

  if (options.allowWebsite) {
    const handle = host.replace(/^www\./, "");
    if (!handle || BLOCKED_HOSTS.includes(handle)) return null;
    return {
      platform: "newsletter",
      handle,
      profileUrl: `https://${host}${url.pathname === "/" ? "" : url.pathname}`,
    };
  }

  return null;
}

export function platformLabel(platform: CreatorPlatform): string {
  if (platform === "instagram") return "Instagram";
  if (platform === "youtube") return "YouTube";
  if (platform === "tiktok") return "TikTok";
  return "Newsletter / Web";
}
