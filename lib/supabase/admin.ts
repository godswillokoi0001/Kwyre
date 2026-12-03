import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sanitizeForPostgresJson } from "@/lib/json/postgresSanitize";

export function normalizeSupabaseBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const isLocalHost =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "0.0.0.0";
    if (parsed.protocol === "http:" && !isLocalHost) {
      parsed.protocol = "https:";
    }
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return trimmed;
  }
}

function createSupabaseFetch(): typeof fetch {
  const fetchImpl = globalThis.fetch.bind(globalThis);

  return async (input, init) => {
    const requestUrl = input instanceof Request ? input.url : String(input);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const urlObj = new URL(requestUrl);
    const isRestWrite =
      (method === "PATCH" || method === "POST" || method === "PUT") &&
      urlObj.pathname.includes("/rest/v1/");
    const isProjectPatch =
      method === "PATCH" && urlObj.pathname.endsWith("/rest/v1/ebook_projects");

    if (!isRestWrite) return fetchImpl(input, init);

    let rawBody: string | undefined;
    if (typeof init?.body === "string") {
      rawBody = init.body;
    } else if (init?.body === undefined && input instanceof Request) {
      rawBody = await input.clone().text();
    } else {
      return fetchImpl(input, init);
    }

    if (isProjectPatch && !rawBody.trim()) {
      throw new Error("Supabase ebook_projects PATCH requires a non-empty JSON object body.");
    }
    if (!rawBody.trim()) {
      return fetchImpl(input, init);
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch (error) {
      if (isProjectPatch) {
        throw new Error("Supabase ebook_projects PATCH body is not valid JSON.", { cause: error });
      }
      return fetchImpl(input, init);
    }
    if (isProjectPatch && (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody))) {
      throw new Error("Supabase ebook_projects PATCH body must be a JSON object.");
    }

    const sanitizedBody = sanitizeForPostgresJson(parsedBody);
    const serializedBody = JSON.stringify(sanitizedBody);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has("Content-Type") || isProjectPatch) {
      headers.set("Content-Type", "application/json");
    }
    const response = await fetchImpl(input, { ...init, headers, body: serializedBody });

    if (!response.ok && isProjectPatch) {
      const requestFields =
        sanitizedBody && typeof sanitizedBody === "object" && !Array.isArray(sanitizedBody)
          ? Object.keys(sanitizedBody as Record<string, unknown>)
          : [];
      console.error("[Supabase HTTP] ebook_projects PATCH rejected", {
        requestBodyBytes: new TextEncoder().encode(serializedBody).length,
        requestBodyIsValidJson: true,
        requestFields,
        contentType: headers.get("Content-Type"),
        responseStatus: response.status,
      });
    }

    return response;
  };
}

/**
 * Server-only client. The service role key must never be exposed to the
 * browser; every query it runs is explicitly scoped by user_id.
 */
export function createSupabaseAdmin(): SupabaseClient | null {
  const url = normalizeSupabaseBaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch() },
  });
}

export function hasSupabaseAdmin(): boolean {
  return Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
  );
}
