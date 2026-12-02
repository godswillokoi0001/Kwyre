export interface CloudflarePdfInput {
  html: string;
  accountId: string;
  apiToken: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Cloudflare Browser Rendering / Browser Run PDF. The documented path is
 * browser-run/pdf; some accounts expose browser-rendering/pdf, so a 404 falls
 * through to the second endpoint instead of losing the export.
 */
export async function renderPdfWithCloudflare(input: CloudflarePdfInput): Promise<Buffer> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    input.accountId,
  )}`;
  const endpoints = [`${base}/browser-run/pdf`, `${base}/browser-rendering/pdf`];
  let lastError = "Cloudflare Browser Run is unavailable.";

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 60_000);
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/pdf, application/json",
        },
        body: JSON.stringify({
          html: input.html,
          format: "A4",
          printBackground: true,
          preferCSSPageSize: true,
        }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (res.status === 404) {
        lastError = `Cloudflare returned 404 for ${endpoint.split("/").slice(-2).join("/")}.`;
        continue;
      }

      if (!res.ok) {
        const detail = (await res.text()).replace(/\s+/g, " ").slice(0, 200);
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            `Cloudflare PDF failed (${res.status}): Token needs Account → Workers AI: Edit + Browser Rendering: Edit scoped to Account ID ${input.accountId} with no IP filter. (${detail})`,
          );
        }
        throw new Error(`Cloudflare PDF failed (${res.status}): ${detail}`);
      }

      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return bytes;

      const detail = bytes.toString("utf8").replace(/\s+/g, " ").slice(0, 240);
      throw new Error(
        `Cloudflare did not return a PDF: ${detail || "empty response"}`,
      );
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        lastError = "Cloudflare PDF rendering timed out.";
        break;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}
