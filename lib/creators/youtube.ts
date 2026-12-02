export interface YouTubeChannel {
  id: string;
  title: string;
  handle: string | null;
  description: string;
  subscriberCount: number | null;
  url: string;
}

interface YouTubeSearchResponse {
  items?: {
    snippet?: { title?: string; description?: string; channelTitle?: string };
    id?: { channelId?: string };
  }[];
  error?: { message?: string };
}

interface YouTubeChannelsResponse {
  items?: {
    id?: string;
    snippet?: { title?: string; description?: string; customUrl?: string };
    statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
  }[];
  error?: { message?: string };
}

async function getJson(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, cache: "no-store" });
    const raw = await res.text();
    let data: unknown = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const message = (data as { error?: { message?: string } } | null)?.error?.message;
      return { ok: false, status: res.status, data, error: message ?? `YouTube HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, data };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * YouTube Data API v3 channel search (100 units) plus a 1-unit statistics read.
 * Free tier is 10,000 units/day, so this stays optional and bounded.
 */
export async function searchYouTubeChannels(input: {
  apiKey: string;
  query: string;
  maxResults?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<YouTubeChannel[]> {
  const key = (input.apiKey ?? "").trim();
  if (!key) return [];
  const fetchImpl = input.fetchImpl ?? fetch;
  const maxResults = Math.max(1, Math.min(10, input.maxResults ?? 8));

  const search = await getJson(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=${maxResults}&q=${encodeURIComponent(
      input.query,
    )}&key=${encodeURIComponent(key)}`,
    fetchImpl,
    input.timeoutMs ?? 9_000,
  );
  if (!search.ok) {
    throw new Error(search.error ?? "YouTube search failed.");
  }

  const items = (search.data as YouTubeSearchResponse | null)?.items ?? [];
  const ids = items
    .map((item) => item.id?.channelId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return [];

  const channels: YouTubeChannel[] = items
    .filter((item) => typeof item.id?.channelId === "string")
    .map((item) => ({
      id: item.id?.channelId ?? "",
      title: item.snippet?.title ?? "",
      handle: null,
      description: item.snippet?.description ?? "",
      subscriberCount: null,
      url: `https://www.youtube.com/channel/${item.id?.channelId ?? ""}`,
    }));

  const stats = await getJson(
    `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${ids
      .map((id) => encodeURIComponent(id))
      .join(",")}&key=${encodeURIComponent(key)}`,
    fetchImpl,
    input.timeoutMs ?? 9_000,
  );

  if (stats.ok) {
    const details = (stats.data as YouTubeChannelsResponse | null)?.items ?? [];
    for (const detail of details) {
      const target = channels.find((channel) => channel.id === detail.id);
      if (!target) continue;
      target.handle = detail.snippet?.customUrl?.replace(/^@+/, "") || null;
      if (!target.description && detail.snippet?.description) {
        target.description = detail.snippet.description;
      }
      if (!target.title && detail.snippet?.title) target.title = detail.snippet.title;
      if (!detail.statistics?.hiddenSubscriberCount) {
        const count = Number(detail.statistics?.subscriberCount);
        target.subscriberCount = Number.isFinite(count) && count > 0 ? count : null;
      }
    }
  }

  return channels.filter((channel) => channel.title.trim().length > 0);
}
