import { resolveMx } from "node:dns/promises";
import { decodeHtmlEntities, stripHtml } from "@/lib/search/webSearch";
import type { CreatorContactStatus, CreatorEmailType } from "@/lib/types";
import { canonicalProfileUrl, isLinkInBioUrl, isPublicHttpUrl, socialPlatformForUrl } from "./url";

export const CREATOR_FETCH_UA =
  "Mozilla/5.0 (compatible; DigitalProductSuite/1.0; +https://digital-product-suite.local)";

export type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

const EMAIL_REGEX = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const MAILTO_REGEX = /mailto:\s*([^"'\s?>]+)/gi;

const BLOCKED_DOMAIN_LABELS =
  /(?:^|\.)(?:example|test|invalid|localhost|yourdomain|your-domain|domain|email|company|website|mysite|acme|sentry|sentry-next|wixpress|schema)(?:\.|$)/i;
const BLOCKED_DOMAIN_TLDS = /\.(?:png|jpe?g|gif|webp|svg|css|js|json|ico|avif)$/i;

const BLOCKED_LOCALS = new Set([
  "example",
  "yourname",
  "your",
  "name",
  "email",
  "youremail",
  "someone",
  "test",
  "user",
  "username",
  "u003e",
  "u003c",
  "noreply",
  "no-reply",
  "donotreply",
  "do-not-reply",
]);

const ROLE_INBOXES = new Set([
  "info",
  "hello",
  "hi",
  "hey",
  "contact",
  "support",
  "team",
  "press",
  "media",
  "collab",
  "collabs",
  "collaboration",
  "collaborations",
  "partnerships",
  "partners",
  "business",
  "biz",
  "admin",
  "office",
  "inquiries",
  "enquiries",
  "mail",
  "booking",
  "bookings",
  "sponsorships",
]);

/** Rejects anything that is not a plausible, public, human mailbox. */
export function sanitizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = decodeHtmlEntities(raw)
    .trim()
    .replace(/^mailto:/i, "")
    .split("?")[0]
    .replace(/[.,;:)\]}>"']+$/g, "")
    .toLowerCase();

  if (!clean || clean.length > 254) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(clean)) {
    return null;
  }

  const [local, domain] = clean.split("@");
  if (!local || !domain) return null;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (BLOCKED_LOCALS.has(local) || /^(?:user|name|email|yourname|youremail|test|example|u00)/.test(local)) {
    return null;
  }
  if (BLOCKED_DOMAIN_LABELS.test(domain) || BLOCKED_DOMAIN_TLDS.test(domain)) return null;
  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(domain)) return null;
  return clean;
}

export function classifyEmailType(email: string): CreatorEmailType {
  const local = email.split("@")[0] ?? "";
  const base = local.split("+")[0];
  if (ROLE_INBOXES.has(base)) return "role_inbox";
  if (/^(?:info|hello|contact|team|collab|partners|business)[._-]/.test(base)) return "role_inbox";
  return "direct";
}

export interface ExtractedEmail {
  email: string;
  source: "mailto" | "text";
}

/** Extracts only emails literally present in the fetched public HTML. */
export function extractEmailsFromHtml(html: string): ExtractedEmail[] {
  const decoded = decodeHtmlEntities(html ?? "");
  const found = new Map<string, ExtractedEmail>();

  for (const match of decoded.matchAll(MAILTO_REGEX)) {
    const email = sanitizeEmail(match[1]);
    if (email) found.set(email, { email, source: "mailto" });
  }

  const visibleText = stripHtml(decoded);
  for (const candidate of `${decoded.replace(/<[^>]+>/g, " ")} ${visibleText}`.matchAll(EMAIL_REGEX)) {
    const email = sanitizeEmail(candidate[0]);
    if (email && !found.has(email)) found.set(email, { email, source: "text" });
  }

  return Array.from(found.values()).sort((a, b) => {
    if (a.source === b.source) return a.email.length - b.email.length;
    return a.source === "mailto" ? -1 : 1;
  });
}

/** Real DNS MX lookup. A failure is a false, never a guess. */
export async function checkMxDomain(
  domain: string,
  resolver: MxResolver = resolveMx,
): Promise<boolean> {
  const clean = (domain ?? "").trim().toLowerCase();
  if (!clean || !clean.includes(".")) return false;
  try {
    const records = await resolver(clean);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}

export interface PageLinks {
  linkInBio: string[];
  website: string[];
  socials: { platform: string; url: string }[];
}

const HREF_REGEX = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;

const PLATFORM_HOSTS =
  /(^|\.)(meta\.com|meta\.ai|fbcdn\.net|cdninstagram\.com|googleusercontent\.com|gstatic\.com|doubleclick\.net)$/i;
const JUNK_PATHS =
  /\/(?:accounts|password|login|signin|signup|register|privacy|terms|legal|help|cookies|policies|explore|popular|directory|challenge|oauth|session|emails|web)(?:\/|$)/i;
const JUNK_SUBDOMAINS = /^(?:help|about|business|creators|support|developers|policies|privacy)\./i;
const SOCIAL_BASE_HOST =
  /(^|\.)(instagram\.com|tiktok\.com|youtube\.com|facebook\.com|meta\.com|x\.com|twitter\.com|threads\.net|linkedin\.com)$/i;

/** Login walls and platform boilerplate are not the creator's own website. */
function isPlatformBoilerplate(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      PLATFORM_HOSTS.test(parsed.hostname) ||
      parsed.searchParams.has("next") ||
      JUNK_PATHS.test(parsed.pathname) ||
      (JUNK_SUBDOMAINS.test(parsed.hostname) && SOCIAL_BASE_HOST.test(parsed.hostname))
    );
  } catch {
    return true;
  }
}

export function discoverContactLinks(html: string, pageUrl: string): PageLinks {
  const result: PageLinks = { linkInBio: [], website: [], socials: [] };
  const seen = new Set<string>();
  const pageHost = (() => {
    try {
      return new URL(pageUrl).hostname.replace(/^www\./i, "");
    } catch {
      return "";
    }
  })();

  for (const match of (html ?? "").matchAll(HREF_REGEX)) {
    const href = decodeHtmlEntities(match[1] ?? "").trim();
    if (!href || /^(?:mailto:|tel:|javascript:|#)/i.test(href)) continue;
    let resolved: string;
    try {
      resolved = new URL(href, pageUrl).toString();
    } catch {
      continue;
    }
    if (!isPublicHttpUrl(resolved)) continue;
    const key = canonicalProfileUrl(resolved) || resolved.replace(/#.*$/, "");
    if (seen.has(key)) continue;
    seen.add(key);

    if (isLinkInBioUrl(resolved)) {
      if (result.linkInBio.length < 3) result.linkInBio.push(resolved);
      continue;
    }
    if (isPlatformBoilerplate(resolved)) continue;
    const social = socialPlatformForUrl(resolved);
    if (social) {
      if (result.socials.length < 8 && !result.socials.some((item) => item.url === key)) {
        result.socials.push({ platform: social, url: key });
      }
      continue;
    }
    let host = "";
    try {
      host = new URL(resolved).hostname.replace(/^www\./i, "");
    } catch {
      continue;
    }
    if (host === pageHost) continue;
    if (result.website.length < 3) result.website.push(key);
  }

  return result;
}

interface FetchedPage {
  url: string;
  html: string;
}

/** A login wall is not the creator's public page; nothing on it is their contact fact. */
export function isLoginWall(page: FetchedPage): boolean {
  try {
    const path = new URL(page.url).pathname;
    if (/\/(?:accounts\/login|login|signin)(?:\/|$)/i.test(path)) return true;
  } catch {
    return true;
  }
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(page.html)?.[1] ?? "";
  return /(?:log ?in|sign ?in)/i.test(title);
}

const MAX_REDIRECT_HOPS = 3;

/**
 * Fetches a public page and follows at most three redirects manually, so every
 * `Location` hop is re-checked against the private-IP/host SSRF guard. A page
 * that redirects into a private range is never fetched.
 */
async function fetchPublicPage(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<FetchedPage | null> {
  if (!isPublicHttpUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let current = url.trim();

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      if (!isPublicHttpUrl(current)) return null;
      const res = await fetchImpl(current, {
        headers: {
          "User-Agent": CREATOR_FETCH_UA,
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
        // The redirect target must pass the same public-http guard as the start.
        if (!isPublicHttpUrl(next)) return null;
        current = next;
        continue;
      }

      if (!res.ok) return null;
      const type = res.headers.get("content-type") ?? "";
      if (type && !/text\/html|application\/xhtml/i.test(type)) return null;
      const html = (await res.text()).slice(0, 600_000);
      return { url: res.url || current, html };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface EnrichInput {
  profileUrl: string;
  fetchImpl?: typeof fetch;
  mxResolver?: MxResolver;
  timeoutMs?: number;
  budgetMs?: number;
  maxLinkedPages?: number;
  now?: () => number;
}

export interface EnrichResult {
  email: string | null;
  emailType: CreatorEmailType | null;
  mxVerified: boolean;
  website: string | null;
  contactSourceUrl: string | null;
  contactStatus: CreatorContactStatus;
  secondaryLinks: { platform: string; url: string }[];
  notes: string[];
}

/**
 * Fetches the public profile plus up to N link-in-bio/website pages and keeps
 * only emails that actually appear there. No email means `dm_only`, always.
 */
export async function enrichCreatorContact(input: EnrichInput): Promise<EnrichResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? 9_000;
  const budgetMs = input.budgetMs ?? 18_000;
  const maxLinkedPages = Math.max(0, Math.min(2, input.maxLinkedPages ?? 2));
  const now = input.now ?? (() => Date.now());
  const startedAt = now();

  const result: EnrichResult = {
    email: null,
    emailType: null,
    mxVerified: false,
    website: null,
    contactSourceUrl: null,
    contactStatus: "dm_only",
    secondaryLinks: [],
    notes: [],
  };

  if (!isPublicHttpUrl(input.profileUrl)) {
    result.notes.push("Profile URL is not a public web page, so nothing was fetched.");
    return result;
  }

  const pages: FetchedPage[] = [];
  const profile = await fetchPublicPage(input.profileUrl, fetchImpl, timeoutMs);
  if (!profile) {
    result.notes.push("The public profile could not be fetched. Kept as DM only.");
    return result;
  }
  pages.push(profile);

  if (isLoginWall(profile)) {
    result.notes.push(
      "The public profile returned a login wall, so no contact details were read. DM only.",
    );
    return result;
  }

  const collectLinks = discoverContactLinks(profile.html, profile.url);
  const socialLinks = [...collectLinks.socials];
  const websiteCandidates = [...collectLinks.website];
  const linkInBioCandidates = [...collectLinks.linkInBio];

  const emailOnPage = (page: FetchedPage): ExtractedEmail | null => {
    const emails = extractEmailsFromHtml(page.html);
    return emails[0] ?? null;
  };

  let found = emailOnPage(profile);
  let sourceUrl: string | null = found ? profile.url : null;

  if (!found) {
    const queue = [...linkInBioCandidates, ...websiteCandidates].slice(0, maxLinkedPages);
    for (const candidate of queue) {
      if (now() - startedAt > budgetMs - timeoutMs) {
        result.notes.push("Stopped before every link page to stay inside the request budget.");
        break;
      }
      const page = await fetchPublicPage(candidate, fetchImpl, timeoutMs);
      if (!page || isLoginWall(page)) continue;
      pages.push(page);
      const links = discoverContactLinks(page.html, page.url);
      for (const social of links.socials) {
        if (socialLinks.length < 8 && !socialLinks.some((item) => item.url === social.url)) {
          socialLinks.push(social);
        }
      }
      for (const website of links.website) {
        if (websiteCandidates.length < 4 && !websiteCandidates.includes(website)) {
          websiteCandidates.push(website);
        }
      }
      const candidateEmail = emailOnPage(page);
      if (candidateEmail) {
        found = candidateEmail;
        sourceUrl = page.url;
        break;
      }
    }
  }

  if (websiteCandidates.length > 0) result.website = websiteCandidates[0];
  result.secondaryLinks = socialLinks;

  if (!found) {
    result.contactStatus = "dm_only";
    result.notes.push("No public email was found on the profile or linked pages. DM only.");
    return result;
  }

  result.email = found.email;
  result.emailType = classifyEmailType(found.email);
  result.contactSourceUrl = sourceUrl;
  result.notes.push(`Email found in ${found.source === "mailto" ? "a mailto link" : "visible page text"}.`);

  const domain = found.email.split("@")[1] ?? "";
  result.mxVerified = await checkMxDomain(domain, input.mxResolver);
  result.contactStatus = result.mxVerified ? "verified_email" : "unverified";
  result.notes.push(
    result.mxVerified
      ? `MX record confirmed for ${domain}.`
      : `No MX record confirmed for ${domain}; keep this address unverified.`,
  );

  return result;
}
