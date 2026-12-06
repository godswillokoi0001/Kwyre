import { describe, expect, it } from "vitest";
import { renderPdfWithCloudflare } from "@/lib/pdf/browserRender";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF", "utf8");

function pdfResponse(): Response {
  return new Response(new Uint8Array(PDF), {
    status: 200,
    headers: { "content-type": "application/pdf" },
  });
}

describe("Cloudflare Browser Run PDF", () => {
  it("posts print settings inside the documented pdfOptions object", async () => {
    let endpoint = "";
    let body: Record<string, unknown> = {};
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      endpoint = typeof input === "string" ? input : input.toString();
      body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return pdfResponse();
    }) as unknown as typeof fetch;

    const result = await renderPdfWithCloudflare({
      html: "<html><body><h1>Clean book</h1></body></html>",
      accountId: "acct_123",
      apiToken: "token_123",
      fetchImpl,
    });

    expect(endpoint).toContain("/accounts/acct_123/browser-run/pdf");
    expect(body.html).toBe("<html><body><h1>Clean book</h1></body></html>");
    // Top-level print settings are ignored by Cloudflare; they must be nested.
    expect(body.pdfOptions).toEqual({
      format: "a4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
    });
    expect(body.format).toBeUndefined();
    expect(body.printBackground).toBeUndefined();
    expect(body.preferCSSPageSize).toBeUndefined();
    expect(body.waitUntil).toBe("networkidle0");
    expect(result.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("falls back to the legacy endpoint only when the new path is missing", async () => {
    const endpoints: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      endpoints.push(url);
      if (url.endsWith("/browser-run/pdf")) return new Response("not found", { status: 404 });
      return pdfResponse();
    }) as unknown as typeof fetch;

    const result = await renderPdfWithCloudflare({
      html: "<html></html>",
      accountId: "acct_123",
      apiToken: "token_123",
      fetchImpl,
    });

    expect(endpoints).toHaveLength(2);
    expect(endpoints[1]).toContain("/browser-rendering/pdf");
    expect(result.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("rejects a JSON error response instead of treating it as a PDF", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ success: false, errors: [{ message: "quota exceeded" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    await expect(
      renderPdfWithCloudflare({
        html: "<html></html>",
        accountId: "acct_123",
        apiToken: "token_123",
        fetchImpl,
      }),
    ).rejects.toThrow("Cloudflare did not return a PDF");
  });
});

describe("Cloudflare PDF failure reporting", () => {
  it("never echoes the API token in an error message", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ success: false, errors: [{ message: "forbidden" }] }), {
        status: 403,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;

    const error = await renderPdfWithCloudflare({
      html: "<html></html>",
      accountId: "acct_123",
      apiToken: "super-secret-token",
      fetchImpl,
    }).catch((caught: unknown) => caught as Error);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("403");
    expect((error as Error).message).not.toContain("super-secret-token");
  });

  it("retries the legacy endpoint only after a 404 and reports a timeout clearly", async () => {
    const fetchImpl = (async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    }) as unknown as typeof fetch;

    await expect(
      renderPdfWithCloudflare({
        html: "<html></html>",
        accountId: "acct_123",
        apiToken: "token_123",
        fetchImpl,
        timeoutMs: 50,
      }),
    ).rejects.toThrow(/timed out/i);
  });
});
