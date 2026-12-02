import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getViewer: vi.fn(),
  getProject: vi.fn(),
  updateProject: vi.fn(),
  getSearchKeys: vi.fn(),
  getGatewayKeys: vi.fn(),
  scanRecentPain: vi.fn(),
  scanAcceptance: vi.fn(),
  auditCandidates: vi.fn(),
  synthesizeAuditedCandidates: vi.fn(),
  evaluateBlueOceanWinner: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getViewer: mocks.getViewer,
}));

vi.mock("@/lib/store", () => ({
  getStore: () => ({
    getProject: mocks.getProject,
    updateProject: mocks.updateProject,
    logExecution: vi.fn(),
  }),
}));

vi.mock("@/lib/settings", () => ({
  getSearchKeys: mocks.getSearchKeys,
  getGatewayKeys: mocks.getGatewayKeys,
}));

vi.mock("@/lib/search/trendPipeline", () => ({
  auditCandidates: mocks.auditCandidates,
  BLUE_OCEAN_MIN_SCORE: 89,
  evaluateBlueOceanWinner: mocks.evaluateBlueOceanWinner,
  MIN_ACCEPTED_CLUSTERS: 2,
  scanAcceptance: mocks.scanAcceptance,
  scanFailureMessage: vi.fn(),
  scanRecentPain: mocks.scanRecentPain,
  synthesizeAuditedCandidates: mocks.synthesizeAuditedCandidates,
}));

import { POST } from "@/app/api/ebooks/research/auto-pick/route";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/ebooks/research/auto-pick diagnostics", () => {
  it("returns stage and PostgREST metadata when the project save fails", async () => {
    const failure = Object.assign(new Error("Empty or invalid json"), {
      code: "PGRST102",
      details: "request body was rejected",
      hint: "send valid JSON",
    });
    mocks.getViewer.mockResolvedValue({
      userId: "user-1",
      email: "user@example.test",
      mode: "supabase",
    });
    mocks.getProject.mockResolvedValue({
      id: "project-1",
      nicheQuery: "bookkeeping",
      research: null,
    });
    mocks.getSearchKeys.mockResolvedValue({});
    mocks.scanRecentPain.mockResolvedValue({
      clusters: [{}, {}],
      queries: [],
      providers_used: [],
    });
    mocks.scanAcceptance.mockReturnValue({ ok: true, warning: null });
    mocks.auditCandidates.mockResolvedValue([
      { evidence: [], competitor_queries: [], marketplace_providers_used: [] },
      { evidence: [], competitor_queries: [], marketplace_providers_used: [] },
    ]);
    mocks.getGatewayKeys.mockResolvedValue([]);
    mocks.synthesizeAuditedCandidates.mockResolvedValue([
      { topic: "First niche", blue_ocean_score: 80 },
      { topic: "Second niche", blue_ocean_score: 70 },
    ]);
    mocks.evaluateBlueOceanWinner.mockReturnValue({
      passedGate: false,
      minScore: 89,
      winner: null,
      bestAvailable: null,
      pivotSuggestions: [],
    });
    mocks.updateProject.mockRejectedValue(failure);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await POST(
      new Request("https://example.test/api/ebooks/research/auto-pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: "project-1" }),
      }),
    );
    const result = await response.json();

    expect(response.status).toBe(500);
    expect(result).toEqual({
      ok: false,
      error: "Empty or invalid json",
      stage: "save research to ebook_projects",
      code: "PGRST102",
      details: "request body was rejected",
      hint: "send valid JSON",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      "[auto-pick]",
      expect.objectContaining({ stage: "save research to ebook_projects", err: failure }),
    );
  });
});
