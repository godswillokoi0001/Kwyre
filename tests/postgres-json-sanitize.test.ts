import { describe, expect, it } from "vitest";
import { sanitizeForPostgresJson, stripLoneSurrogatesAndNul } from "@/lib/json/postgresSanitize";
import { SupabaseStore } from "@/lib/store/supabase";
import { normalizeSupabaseBaseUrl } from "@/lib/supabase/admin";
import { truncate } from "@/lib/text";
import type { ResearchPayload } from "@/lib/types";

describe("Postgres JSON sanitization", () => {
  it("strips lone UTF-16 surrogates and NUL bytes while preserving valid emojis", () => {
    const dirty = "broken \uD83D emoji \u0000 and \uDE80 tail 🚀!";
    expect(stripLoneSurrogatesAndNul(dirty)).toBe("broken  emoji  and  tail 🚀!");

    const sanitized = sanitizeForPostgresJson({
      message: "broken \uD83D emoji \u0000 🚀",
      nested: ["\uD83D\u0000ok", "valid 🔥"],
      ["bad\u0000key\uD83D"]: "kept",
      nanVal: Number.NaN,
      infVal: Number.POSITIVE_INFINITY,
      negInfVal: Number.NEGATIVE_INFINITY,
      undefKey: undefined,
      arrWithUndef: [1, undefined, "🚀"],
    });

    expect(sanitized.message).toBe("broken  emoji  🚀");
    expect(sanitized.nested).toEqual(["ok", "valid 🔥"]);
    expect((sanitized as Record<string, unknown>).badkey).toBe("kept");
    expect(sanitized.nanVal).toBeNull();
    expect(sanitized.infVal).toBeNull();
    expect(sanitized.negInfVal).toBeNull();
    expect("undefKey" in sanitized).toBe(false);
    expect(sanitized.arrWithUndef).toEqual([1, null, "🚀"]);
  });

  it("prevents truncate() from emitting unpaired surrogate halves", () => {
    // "abc" (3 code units) + "🚀" (2 code units, indices 3..4) -> max 5 => slice(0, 4) splits 🚀
    const text = "abc🚀def";
    const clipped = truncate(text, 5);
    expect(clipped).toBe("abc…");
    for (let i = 0; i < clipped.length; i += 1) {
      const code = clipped.charCodeAt(i);
      expect(code >= 0xd800 && code <= 0xdfff).toBe(false);
    }
  });

  it("sanitizes research_json and passes a plain JS object on SupabaseStore.updateProject", async () => {
    let updateBody: Record<string, unknown> | undefined;
    const query = {
      eq: () => query,
      select: () => query,
      single: async () => ({
        data: {
          id: "project-1",
          user_id: "user-1",
          status: "researching",
          niche_query: "cleaned",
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

    const dirtyResearch = {
      ideas: [
        { topic: "Idea 1 🚀", quote: "broken \uD83D emoji \u0000", optional: undefined },
        { topic: "Idea 2", score: 91 },
      ],
      meta: {
        seed: "test \uD83D seed\u0000",
        generated_at: "2026-12-03T00:00:00.000Z",
        evidence_count: 2,
        queries_run: 1,
        providers_used: ["reddit"],
        synthesis: "ai",
      },
    } as unknown as ResearchPayload;

    await new SupabaseStore(client as never).updateProject("user-1", "project-1", {
      nicheQuery: "niche \uD83D\u0000 🚀",
      research: dirtyResearch,
    });

    expect(updateBody).toBeDefined();
    expect(typeof updateBody?.research_json).toBe("object");
    expect(updateBody?.niche_query).toBe("niche  🚀");
    const serialized = JSON.stringify(updateBody);
    expect(serialized).not.toContain("\\ud83d\"");
    expect(serialized).not.toContain("\\u0000");
    expect(serialized).toContain("🚀");
  });

  it("normalizes Supabase base URLs against trailing slashes and non-HTTPS remote origins", () => {
    expect(normalizeSupabaseBaseUrl("https://xyz.supabase.co/// ")).toBe("https://xyz.supabase.co");
    expect(normalizeSupabaseBaseUrl("http://xyz.supabase.co/")).toBe("https://xyz.supabase.co");
    expect(normalizeSupabaseBaseUrl("http://localhost:54321/")).toBe("http://localhost:54321");
  });
});
