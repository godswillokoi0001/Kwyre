import { afterEach, describe, expect, it, vi } from "vitest";
import { apiJson } from "@/components/studio/shared";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiJson error diagnostics", () => {
  it("preserves server stage and PostgREST metadata in the user-visible error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error: "Empty or invalid json",
            stage: "save research to ebook_projects",
            code: "PGRST102",
            details: "request body was rejected",
            hint: "send valid JSON",
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(apiJson("/api/ebooks/research/auto-pick")).rejects.toThrow(
      "Empty or invalid json\nStage: save research to ebook_projects\nCode: PGRST102\nDetails: request body was rejected\nHint: send valid JSON",
    );
  });
});
