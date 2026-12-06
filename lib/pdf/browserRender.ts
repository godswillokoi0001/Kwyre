export interface CloudflarePdfInput {
  html: string;
  accountId: string;
  apiToken: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Validates that a buffer is a real, non-truncated PDF starting with `%PDF-`
 * and containing `%%EOF` in its trailer.
 */
export function isValidPdfBuffer(bytes: Buffer | Uint8Array | null | undefined, minBytes = 2048): boolean {
  if (!bytes || bytes.byteLength < minBytes) return false;
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buf.subarray(0, 5).toString("ascii") !== "%PDF-") return false;
  const tail = buf.subarray(Math.max(0, buf.byteLength - 1024)).toString("latin1");
  return tail.includes("%%EOF");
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
        // Cloudflare (both browser-run and browser-rendering) only reads print
        // settings from the documented `pdfOptions` object. Sending format or
        // printBackground at the top level is silently ignored, which is what
        // produced Letter-sized, background-less exports.
        body: JSON.stringify({
          html: input.html,
          // Wait for fonts, images and layout before printing.
          waitUntil: "networkidle0",
          pdfOptions: {
            format: "a4",
            printBackground: true,
            // CSS @page owns the geometry, margins and full-bleed cover.
            preferCSSPageSize: true,
            displayHeaderFooter: false,
          },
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
      if (isValidPdfBuffer(bytes, 16)) return bytes;

      const detail = bytes.toString("utf8").replace(/\s+/g, " ").slice(0, 240);
      throw new Error(
        `Cloudflare did not return a PDF: ${detail || "corrupt or truncated PDF stream"}`,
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
