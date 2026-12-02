import { getAiProviderMeta } from "@/lib/llm/types";
import type { ProviderId } from "@/lib/types";

export interface ProbeResult {
  ok: boolean;
  status: string;
  detail?: string;
}

async function readMessage(res: Response): Promise<string> {
  const raw = await res.text();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const error = parsed.error as Record<string, unknown> | undefined;
    if (typeof error?.message === "string") return error.message;
    if (typeof parsed.message === "string") return parsed.message;
    const errors = parsed.errors as { message?: string }[] | undefined;
    if (Array.isArray(errors) && errors[0]?.message) return errors[0].message;
  } catch {
    /* fall through */
  }
  return raw.replace(/\s+/g, " ").trim().slice(0, 200) || res.statusText;
}

function timeout(): AbortSignal {
  return AbortSignal.timeout(12_000);
}

export async function probeProvider(input: {
  provider: ProviderId;
  apiKey: string;
  accountId?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<ProbeResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const key = input.apiKey.trim();
  if (!key) return { ok: false, status: "No key saved for this provider." };

  try {
    if (input.provider === "google") {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
        { signal: timeout(), cache: "no-store" },
      );
      if (!res.ok) return { ok: false, status: `Google rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Gemini models listed successfully." };
    }

    if (
      input.provider === "cerebras" ||
      input.provider === "groq" ||
      input.provider === "nvidia" ||
      input.provider === "openrouter"
    ) {
      const meta = getAiProviderMeta(input.provider);
      const res = await fetchImpl(`${meta.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, status: `${meta.label} rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: `${meta.label} key is live.` };
    }

    if (input.provider === "cloudflare") {
      const accountId = (input.accountId ?? "").trim();
      if (!accountId) return { ok: false, status: "Cloudflare needs an Account ID too." };
      const res = await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/meta/llama-3.1-8b-instruct-fast`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "Reply with the single word OK.", max_tokens: 8 }),
          signal: timeout(),
          cache: "no-store",
        },
      );
      if (!res.ok) {
        const msg = await readMessage(res);
        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            status: `Cloudflare rejected the token (${res.status}).`,
            detail: `cfut_ / cfat_ tokens need Account → Workers AI: Edit + Browser Rendering: Edit permissions scoped to exact Account ID "${accountId}" with no IP address filter. (${msg})`,
          };
        }
        return { ok: false, status: `Cloudflare rejected the token (${res.status}).`, detail: msg };
      }
      return { ok: true, status: "Workers AI responded. Browser Rendering uses the same token." };
    }

    if (input.provider === "tavily") {
      const res = await fetchImpl("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: key, query: "digital product research", max_results: 1 }),
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, status: `Tavily rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Tavily search responded." };
    }

    if (input.provider === "exa") {
      const res = await fetchImpl("https://api.exa.ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body: JSON.stringify({ query: "digital product research", numResults: 1 }),
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, status: `Exa rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Exa search responded." };
    }

    if (input.provider === "serper") {
      const res = await fetchImpl("https://google.serper.dev/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": key },
        body: JSON.stringify({ q: "digital product research", num: 1 }),
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, status: `Serper rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Serper responded." };
    }

    if (input.provider === "firecrawl") {
      const res = await fetchImpl("https://api.firecrawl.dev/v1/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ query: "digital product research", limit: 1 }),
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) return { ok: false, status: `Firecrawl rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Firecrawl responded." };
    }

    if (input.provider === "youtube") {
      const res = await fetchImpl(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=1&q=creator&key=${encodeURIComponent(key)}`,
        { signal: timeout(), cache: "no-store" },
      );
      if (!res.ok) return { ok: false, status: `YouTube rejected the key (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "YouTube Data API key is live (discovery uses 100 units per search)." };
    }

    if (input.provider === "pollinations") {
      const res = await fetchImpl(
        "https://gen.pollinations.ai/image/editorial%20desk%20natural%20light?model=flux&width=256&height=256&nologo=true",
        {
          headers: { Authorization: `Bearer ${key}`, Accept: "image/*" },
          signal: timeout(),
          cache: "no-store",
        },
      );
      if (!res.ok) {
        return {
          ok: false,
          status: `Pollinations rejected the key (${res.status}).`,
          detail: await readMessage(res),
        };
      }
      const type = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!type.startsWith("image/")) {
        return { ok: false, status: "Pollinations did not return an image.", detail: type || "unknown content-type" };
      }
      return { ok: true, status: "Pollinations.ai key is live (gen.pollinations.ai responded with an image)." };
    }

    if (input.provider === "huggingface") {
      const res = await fetchImpl("https://huggingface.co/api/whoami-v2", {
        headers: { Authorization: `Bearer ${key}` },
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) {
        return {
          ok: false,
          status: `Hugging Face rejected the token (${res.status}).`,
          detail: `Make sure your hf_ token has Inference Providers permission enabled. (${await readMessage(res)})`,
        };
      }
      return { ok: true, status: "Hugging Face token is live. Ensure 'Inference Providers' permission is enabled for FLUX." };
    }

    if (input.provider === "unsplash") {
      const res = await fetchImpl("https://api.unsplash.com/search/photos?query=interior&per_page=1", {
        headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" },
        signal: timeout(),
        cache: "no-store",
      });
      if (!res.ok) {
        return { ok: false, status: `Unsplash rejected the key (${res.status}).`, detail: await readMessage(res) };
      }
      return { ok: true, status: "Unsplash responded with a stock search." };
    }

    if (input.provider === "apify") {
      const res = await fetchImpl(
        `https://api.apify.com/v2/users/me?token=${encodeURIComponent(key)}`,
        { signal: timeout(), cache: "no-store" },
      );
      if (!res.ok) return { ok: false, status: `Apify rejected the token (${res.status}).`, detail: await readMessage(res) };
      return { ok: true, status: "Apify account reachable." };
    }

    return { ok: true, status: "Saved. No live test endpoint is required for this provider." };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, status: "Connection failed.", detail: message.slice(0, 200) };
  }
}
