import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function createSupabaseFetch(): typeof fetch {
  const fetchImpl = globalThis.fetch.bind(globalThis);

  return async (input, init) => {
    const requestUrl = input instanceof Request ? input.url : String(input);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const isProjectPatch =
      method === "PATCH" && new URL(requestUrl).pathname.endsWith("/rest/v1/ebook_projects");

    if (!isProjectPatch) return fetchImpl(input, init);

    const rawBody = init?.body;
    if (typeof rawBody !== "string" || !rawBody.trim()) {
      throw new Error("Supabase ebook_projects PATCH requires a non-empty JSON object body.");
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch (error) {
      throw new Error("Supabase ebook_projects PATCH body is not valid JSON.", { cause: error });
    }
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      throw new Error("Supabase ebook_projects PATCH body must be a JSON object.");
    }

    const serializedBody = JSON.stringify(parsedBody);
    const headers = new Headers(init?.headers);
    headers.set("Content-Type", "application/json");
    const response = await fetchImpl(input, { ...init, headers, body: serializedBody });

    if (!response.ok) {
      console.error("[Supabase HTTP] ebook_projects PATCH rejected", {
        requestBodyBytes: new TextEncoder().encode(serializedBody).length,
        requestBodyIsValidJson: true,
        requestFields: Object.keys(parsedBody),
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
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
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
