import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import type { GatewayKey } from "@/lib/llm/gateway";
import { AI_PROVIDERS } from "@/lib/llm/types";
import type { SearchKeys } from "@/lib/search/webSearch";
import { getStore } from "@/lib/store";
import type { ProviderId, ProviderKeyPublic } from "@/lib/types";

export const PROVIDER_IDS: ProviderId[] = [
  "google",
  "groq",
  "cerebras",
  "nvidia",
  "openrouter",
  "cloudflare",
  "tavily",
  "exa",
  "serper",
  "firecrawl",
  "apify",
  "whop",
  "youtube",
  "pollinations",
  "huggingface",
  "unsplash",
];

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && (PROVIDER_IDS as string[]).includes(value);
}

export interface ProviderUiMeta {
  id: ProviderId;
  label: string;
  group: "ai" | "search" | "media" | "store";
  blurb: string;
  docsUrl: string;
  keyPlaceholder: string;
  needsAccountId?: boolean;
  freeTier: string;
}

export const PROVIDER_UI: ProviderUiMeta[] = [
  ...AI_PROVIDERS.filter((provider) => provider.id !== "cloudflare").map((provider) => ({
    id: provider.id,
    label: provider.label,
    group: "ai" as const,
    blurb: provider.blurb,
    docsUrl: provider.docsUrl,
    keyPlaceholder: provider.keyPrefix ? `${provider.keyPrefix}…` : "Paste API key",
    freeTier: "Free tier",
  })),
  {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    group: "media",
    blurb: "FLUX cover art, Workers AI text fallback, and Browser Run PDF export.",
    docsUrl: "https://dash.cloudflare.com/profile/api-tokens",
    keyPlaceholder: "API token with Workers AI + Browser Rendering",
    needsAccountId: true,
    freeTier: "10,000 neurons/day",
  },
  {
    id: "tavily",
    label: "Tavily",
    group: "search",
    blurb: "AI-ready web search, tried first in the cascade.",
    docsUrl: "https://app.tavily.com/",
    keyPlaceholder: "tvly-…",
    freeTier: "1,000 credits/month",
  },
  {
    id: "exa",
    label: "Exa",
    group: "search",
    blurb: "Semantic web search with clean page text.",
    docsUrl: "https://dashboard.exa.ai/",
    keyPlaceholder: "Paste Exa key",
    freeTier: "$10 free credits",
  },
  {
    id: "serper",
    label: "Serper",
    group: "search",
    blurb: "Google SERP JSON results.",
    docsUrl: "https://serper.dev/",
    keyPlaceholder: "Paste Serper key",
    freeTier: "2,500 free queries",
  },
  {
    id: "firecrawl",
    label: "Firecrawl",
    group: "search",
    blurb: "Search plus JS-rendered page extraction.",
    docsUrl: "https://www.firecrawl.dev/",
    keyPlaceholder: "fc-…",
    freeTier: "500 credits/month",
  },
  {
    id: "apify",
    label: "Apify",
    group: "search",
    blurb: "Optional deeper marketplace scraping. Never required.",
    docsUrl: "https://console.apify.com/account/integrations",
    keyPlaceholder: "apify_api_…",
    freeTier: "$5 free monthly usage",
  },
  {
    id: "pollinations",
    label: "Pollinations.ai",
    group: "media",
    blurb: "Free AI image generation (flux / zimage / klein). Works keyless or with a free enter.pollinations.ai key.",
    docsUrl: "https://enter.pollinations.ai",
    keyPlaceholder: "Optional Pollinations key",
    freeTier: "Keyless or free key",
  },
  {
    id: "huggingface",
    label: "Hugging Face Inference",
    group: "media",
    blurb: "Free monthly Inference Providers credits for FLUX.1-schnell. Enable 'Inference Providers' permission on your token.",
    docsUrl: "https://huggingface.co/settings/tokens",
    keyPlaceholder: "hf_… (enable Inference Providers)",
    freeTier: "Free monthly credits",
  },
  {
    id: "unsplash",
    label: "Unsplash",
    group: "media",
    blurb: "Optional real editorial stock photography search alongside AI illustrations.",
    docsUrl: "https://unsplash.com/developers",
    keyPlaceholder: "Unsplash Access Key",
    freeTier: "50 requests/hour (Demo)",
  },
  {
    id: "whop",
    label: "Whop Store",
    group: "store",
    blurb: "Publish ebook listings and read real sales totals from Whop.",
    docsUrl: "https://whop.com/dashboard/developer",
    keyPlaceholder: "Paste Whop API key",
    freeTier: "Optional — staged previews work without it",
  },
  {
    id: "youtube",
    label: "YouTube Data API",
    group: "search",
    blurb: "Official channel discovery with real subscriber counts. Creator discovery works without it.",
    docsUrl: "https://console.cloud.google.com/apis/credentials",
    keyPlaceholder: "YouTube Data API v3 key",
    freeTier: "10,000 units/day",
  },
];

export function providerMeta(id: ProviderId): ProviderUiMeta {
  return PROVIDER_UI.find((provider) => provider.id === id) ?? PROVIDER_UI[0];
}

const ENV_CREDENTIALS: Record<ProviderId, { key: string[]; account?: string }> = {
  google: { key: ["GOOGLE_AI_API_KEY"] },
  groq: { key: ["GROQ_API_KEY"] },
  cerebras: { key: ["CEREBRAS_API_KEY"] },
  nvidia: { key: ["NVIDIA_API_KEY"] },
  openrouter: { key: ["OPENROUTER_API_KEY"] },
  cloudflare: { key: ["CLOUDFLARE_API_TOKEN"], account: "CLOUDFLARE_ACCOUNT_ID" },
  tavily: { key: ["TAVILY_API_KEY"] },
  exa: { key: ["EXA_API_KEY"] },
  serper: { key: ["SERPER_API_KEY"] },
  firecrawl: { key: ["FIRECRAWL_API_KEY"] },
  apify: { key: ["APIFY_TOKEN"] },
  whop: { key: ["WHOP_API_KEY"] },
  youtube: { key: ["YOUTUBE_API_KEY"] },
  pollinations: { key: ["POLLINATIONS_API_KEY"] },
  huggingface: { key: ["HUGGINGFACE_API_KEY", "HF_TOKEN"] },
  unsplash: { key: ["UNSPLASH_ACCESS_KEY"] },
};

function envCredential(provider: ProviderId): { apiKey: string; accountId: string | null } | null {
  const mapping = ENV_CREDENTIALS[provider];
  const apiKey = mapping.key.map((name) => (process.env[name] ?? "").trim()).find(Boolean) ?? "";
  if (!apiKey) return null;
  const accountId = mapping.account ? (process.env[mapping.account] ?? "").trim() || null : null;
  return { apiKey, accountId };
}

export interface ResolvedCredential {
  provider: ProviderId;
  apiKey: string;
  accountId: string | null;
  source: "workspace" | "env";
  keyId: string;
  cooldownUntil: string | null;
}

/** Server-only: decrypts the stored key. Never send the result to the client. */
export async function resolveCredential(
  userId: string,
  provider: ProviderId,
): Promise<ResolvedCredential | null> {
  const store = getStore();
  const rows = await store.listProviderKeys(userId);
  const row = rows.find((item) => item.provider === provider && item.isActive);
  if (row) {
    try {
      return {
        provider,
        apiKey: decryptSecret(row.apiKeyEncrypted),
        accountId: row.accountId,
        source: "workspace",
        keyId: `workspace:${provider}`,
        cooldownUntil: row.cooldownUntil,
      };
    } catch {
      // A key encrypted with a different ENCRYPTION_SECRET cannot be used.
    }
  }

  const env = envCredential(provider);
  if (!env) return null;
  return {
    provider,
    apiKey: env.apiKey,
    accountId: env.accountId,
    source: "env",
    keyId: `env:${provider}`,
    cooldownUntil: null,
  };
}

export async function listPublicKeys(userId: string): Promise<ProviderKeyPublic[]> {
  const store = getStore();
  const rows = await store.listProviderKeys(userId);
  const out: ProviderKeyPublic[] = [];

  for (const meta of PROVIDER_UI) {
    const row = rows.find((item) => item.provider === meta.id);
    if (row) {
      let masked = "•••• (re-save this key)";
      try {
        masked = maskSecret(decryptSecret(row.apiKeyEncrypted));
      } catch {
        masked = "•••• (encryption secret changed)";
      }
      out.push({
        provider: meta.id,
        label: row.label,
        maskedKey: masked,
        accountId: row.accountId,
        isActive: row.isActive,
        cooldownUntil: row.cooldownUntil,
        lastTestedAt: row.lastTestedAt,
        lastStatus: row.lastStatus,
        source: "workspace",
      });
      continue;
    }
    const env = envCredential(meta.id);
    if (env) {
      out.push({
        provider: meta.id,
        label: "Environment key",
        maskedKey: maskSecret(env.apiKey),
        accountId: env.accountId,
        isActive: true,
        cooldownUntil: null,
        lastTestedAt: null,
        lastStatus: "from environment",
        source: "env",
      });
    }
  }

  return out;
}

export async function saveProviderKey(
  userId: string,
  provider: ProviderId,
  apiKey: string,
  accountId?: string | null,
): Promise<void> {
  const clean = apiKey.trim();
  if (!clean) throw new Error("Paste a key first.");
  const store = getStore();
  await store.upsertProviderKey(userId, {
    provider,
    apiKeyEncrypted: encryptSecret(clean),
    accountId: accountId?.trim() || null,
    label: providerMeta(provider).label,
  });
}

export async function removeProviderKey(userId: string, provider: ProviderId): Promise<void> {
  await getStore().deleteProviderKey(userId, provider);
}

export async function recordKeyTest(
  userId: string,
  provider: ProviderId,
  status: string,
  cooldownUntil: string | null = null,
): Promise<void> {
  await getStore().updateProviderKeyHealth(userId, provider, {
    lastStatus: status.slice(0, 240),
    lastTestedAt: new Date().toISOString(),
    cooldownUntil,
  });
}

export async function recordKeyCooldown(
  userId: string,
  provider: ProviderId,
  cooldownUntil: string,
  status: string,
): Promise<void> {
  await getStore().updateProviderKeyHealth(userId, provider, {
    cooldownUntil,
    lastStatus: status.slice(0, 240),
  });
}

export async function getGatewayKeys(userId: string): Promise<GatewayKey[]> {
  const keys: GatewayKey[] = [];
  for (const provider of AI_PROVIDERS) {
    const credential = await resolveCredential(userId, provider.id);
    if (!credential) continue;
    keys.push({
      id: credential.keyId,
      provider: provider.id,
      apiKey: credential.apiKey,
      accountId: credential.accountId,
      cooldownUntil: credential.cooldownUntil,
    });
  }
  return keys;
}

export async function getSearchKeys(userId: string): Promise<SearchKeys> {
  const result: SearchKeys = {};
  for (const provider of ["tavily", "exa", "serper", "firecrawl", "apify"] as const) {
    const credential = await resolveCredential(userId, provider);
    if (credential) result[provider] = credential.apiKey;
  }
  return result;
}

export async function getCloudflareCredential(
  userId: string,
): Promise<{ accountId: string; apiToken: string } | null> {
  const credential = await resolveCredential(userId, "cloudflare");
  if (!credential?.accountId) return null;
  return { accountId: credential.accountId, apiToken: credential.apiKey };
}

export async function getImagePoolCredentials(userId: string): Promise<{
  nvidia: string | null;
  cloudflare: { accountId: string; apiToken: string } | null;
  huggingface: string | null;
  pollinations: string | null;
  unsplash: string | null;
}> {
  const [nvidia, cloudflare, huggingface, pollinations, unsplash] = await Promise.all([
    resolveCredential(userId, "nvidia"),
    getCloudflareCredential(userId),
    resolveCredential(userId, "huggingface"),
    resolveCredential(userId, "pollinations"),
    resolveCredential(userId, "unsplash"),
  ]);
  return {
    nvidia: nvidia?.apiKey ?? null,
    cloudflare,
    huggingface: huggingface?.apiKey ?? null,
    pollinations: pollinations?.apiKey ?? null,
    unsplash: unsplash?.apiKey ?? null,
  };
}

export const KEYLESS_BANNER =
  "Keyless fallbacks active: Reddit JSON + DuckDuckGo + SVG cover + Print-to-PDF.";
