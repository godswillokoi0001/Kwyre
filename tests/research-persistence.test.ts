import { describe, expect, it, vi } from "vitest";
import { AI_PROVIDERS } from "@/lib/llm/types";
import { logResearchFailure } from "@/lib/search/researchErrors";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  sanitizeResearchPayload,
  SupabaseStore,
  SupabaseStoreError,
} from "@/lib/store/supabase";
import type { ResearchPayload } from "@/lib/types";

function payload(ideas: unknown[] = [{ topic: "Example micro-niche" }]): ResearchPayload {
  return {
    ideas,
    meta: {
      seed: "example",
      generated_at: "2026-12-03T00:00:00.000Z",
      evidence_count: 2,
      queries_run: 1,
      providers_used: ["tavily"],
      synthesis: "ai",
    },
  } as ResearchPayload;
}

describe("research persistence payloads", () => {
  it("prioritizes Gemini Flash Lite over Gemini Flash", () => {
    const googleModels = AI_PROVIDERS.find((provider) => provider.id === "google")?.models ?? [];
    expect(googleModels[0]?.id).toBe("gemini-3.5-flash-lite");
  });

  it("serializes valid research as a plain JSON object", () => {
    const source = payload([
      { topic: "One", optionalValue: undefined },
      { topic: "Two", score: 89 },
    ]);

    const sanitized = sanitizeResearchPayload(source);

    expect(sanitized).toEqual(JSON.parse(JSON.stringify(source)));
    expect(JSON.stringify(sanitized)).not.toContain("undefined");
  });

  it("writes research_json as a non-empty JSON object, not a string or empty update", async () => {
    let updateBody: Record<string, unknown> | undefined;
    const query = {
      eq: () => query,
      select: () => query,
      single: async () => ({
        data: {
          id: "project-1",
          user_id: "user-1",
          status: "researching",
          research_json: updateBody?.research_json,
          created_at: "2026-12-03T00:00:00.000Z",
          updated_at: "2026-12-03T00:00:00.000Z",
        },
        error: null,
      }),
    };
    const client = {
      from: () => ({
        update: (body: Record<string, unknown>) => {
          updateBody = body;
          return query;
        },
      }),
    };

    await new SupabaseStore(client as never).updateProject("user-1", "project-1", {
      research: payload([{ topic: "One" }, { topic: "Two" }]),
    });

    expect(updateBody).toBeDefined();
    expect(Object.keys(updateBody ?? {})).not.toHaveLength(0);
    expect(typeof updateBody?.research_json).toBe("object");
    expect((updateBody?.research_json as ResearchPayload).ideas).toHaveLength(2);
  });

  it("sends a valid JSON object and JSON content type at the Supabase fetch boundary", async () => {
    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      calls.push({ input, init });
      return new Response(
        JSON.stringify({
          id: "project-1",
          user_id: "user-1",
          status: "researching",
          research_json: payload([{ topic: "One" }, { topic: "Two" }]),
          created_at: "2026-12-03T00:00:00.000Z",
          updated_at: "2026-12-03T00:00:00.000Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-key");
    vi.stubGlobal("fetch", fakeFetch);
    try {
      const client = createSupabaseAdmin();
      if (!client) throw new Error("Supabase test client was not configured.");
      await client
        .from("ebook_projects")
        .update({ status: "researching", research_json: payload([{ topic: "One" }, { topic: "Two" }]) })
        .eq("id", "project-1")
        .select("*")
        .single();

      expect(calls).toHaveLength(1);
      const request = calls[0];
      expect(request).toBeDefined();
      expect(new URL(String(request?.input)).pathname).toBe("/rest/v1/ebook_projects");
      expect(request?.init?.method).toBe("PATCH");
      expect(new Headers(request?.init?.headers).get("Content-Type")).toBe("application/json");
      expect(JSON.parse(String(request?.init?.body))).toMatchObject({
        status: "researching",
        research_json: payload([{ topic: "One" }, { topic: "Two" }]),
      });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("rejects empty candidate arrays before they reach PostgREST", () => {
    expect(() => sanitizeResearchPayload(payload([]))).toThrow(
      "Research payload must contain at least two ideas and metadata.",
    );
  });

  it("rejects non-finite numbers instead of sending invalid research metrics", () => {
    const invalid = payload([
      { topic: "One", score: Number.NaN },
      { topic: "Two", score: 90 },
    ]);

    expect(() => sanitizeResearchPayload(invalid)).toThrow(
      "JSON payload has a non-finite number",
    );
  });

  it("reports safe outgoing JSON diagnostics when PostgREST rejects an update body", async () => {
    const query = {
      eq: () => query,
      select: () => query,
      single: async () => ({
        data: null,
        error: { code: "PGRST102", message: "Empty or invalid json" },
      }),
    };
    const client = {
      from: () => ({
        update: (body: Record<string, unknown>) => {
          expect(body.research_json).toEqual(payload([{ topic: "One" }, { topic: "Two" }]));
          return query;
        },
      }),
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      new SupabaseStore(client as never).updateProject("user-1", "project-1", {
        research: payload([{ topic: "One" }, { topic: "Two" }]),
      }),
    ).rejects.toMatchObject({
      code: "PGRST102",
      details: expect.stringMatching(
        /^Outgoing PATCH JSON was serialized locally to \d+ bytes; fields: research_json, updated_at\.$/,
      ),
    });

    errorSpy.mockRestore();
  });

  it("logs Supabase failure context including table, code, details, and hint", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new SupabaseStoreError(
      {
        code: "PGRST102",
        message: "Empty or invalid json",
        details: "request body was empty",
        hint: "send a JSON object",
      },
      "ebook_projects",
      "update",
    );

    logResearchFailure("auto-pick", "save research", error);

    expect(errorSpy).toHaveBeenCalledWith(
      "[auto-pick] save research failed",
      expect.objectContaining({
        table: "ebook_projects",
        operation: "update",
        code: "PGRST102",
        details: "request body was empty",
        hint: "send a JSON object",
      }),
    );
    errorSpy.mockRestore();
  });
});
