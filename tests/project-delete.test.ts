import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStore } from "@/lib/store/local";
import { SupabaseStore } from "@/lib/store/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreatorVoiceProfile, LaunchKit, WhopListing } from "@/lib/types";

const tempDirs: string[] = [];

async function makeTempStore(): Promise<LocalStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "kwyre-del-"));
  tempDirs.push(dir);
  return new LocalStore(path.join(dir, "store.json"));
}

afterEach(async () => {
  vi.resetModules();
  vi.restoreAllMocks();
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function sampleVoiceProfile(projectId: string): CreatorVoiceProfile {
  const now = new Date().toISOString();
  return {
    id: `voice-${projectId}`,
    projectId,
    handle: "@creator",
    name: "Creator",
    niche: "Productivity",
    audienceNotes: "Founders",
    toneTraits: ["Direct"],
    cadence: "Crisp",
    vocabulary: ["system"],
    signaturePhrases: ["Ship small"],
    hooks: ["Start with one checklist"],
    audienceFraming: "Practical",
    doNotUse: ["synergy"],
    adaptedChapters: [1],
    sampleCount: 3,
    provider: "google",
    model: "gemini",
    createdAt: now,
    updatedAt: now,
  };
}

function sampleLaunchKit(projectId: string): LaunchKit {
  const now = new Date().toISOString();
  return {
    id: `kit-${projectId}`,
    projectId,
    voiceHandle: "@creator",
    days: [],
    pitches: [],
    assets: {
      reels: [],
      captions: [],
      emailNotes: [],
      storyPrompts: [],
      faqs: [],
      disclosure: "",
    },
    provider: "google",
    model: "gemini",
    createdAt: now,
    updatedAt: now,
  };
}

function sampleWhopListing(projectId: string, whopProductId: string | null = null): WhopListing {
  const now = new Date().toISOString();
  return {
    id: `whop-${projectId}`,
    projectId,
    mode: "preview",
    status: "preview",
    title: "Listing",
    description: "Description",
    accessNote: "",
    price: 29,
    currency: "usd",
    whopProductId,
    storeUrl: null,
    checkoutUrl: null,
    salesCount: 0,
    revenue: null,
    note: null,
    createdAt: now,
    updatedAt: now,
  };
}

describe("Project cascade deletion (LocalStore)", () => {
  it("deletes ebook project and all child records while detaching linked creator_leads", async () => {
    const store = await makeTempStore();
    const userA = "user-a";
    const userB = "user-b";

    const target = await store.createProject(userA, { nicheQuery: "ergonomics" });
    const sibling = await store.createProject(userA, { nicheQuery: "sourdough" });
    const otherUserProj = await store.createProject(userB, { nicheQuery: "woodworking" });

    await store.replaceChapters(userA, target.id, [
      {
        chapterIndex: 1,
        title: "Ch 1",
        summary: "Summary",
        keyTakeaways: [],
        actionChecklist: [],
      },
    ]);
    await store.replaceChapters(userA, sibling.id, [
      {
        chapterIndex: 1,
        title: "Keep Ch 1",
        summary: "Keep",
        keyTakeaways: [],
        actionChecklist: [],
      },
    ]);
    await store.saveVoiceProfile(userA, sampleVoiceProfile(target.id));
    await store.saveLaunchKit(userA, sampleLaunchKit(target.id));
    await store.saveWhopListing(userA, sampleWhopListing(target.id));
    await store.saveWhopListing(userA, sampleWhopListing(sibling.id));

    const creator = await store.createCreator(userA, {
      projectId: target.id,
      name: "Alex",
      handle: "@alex",
      platform: "youtube",
      profileUrl: "https://youtube.com/@alex",
      bioSnippet: "Desk setups",
      niche: "ergonomics",
      followerHint: "10k",
      followerCount: 10000,
      fitScore: 90,
      email: "alex@example.com",
      emailType: "direct",
      mxVerified: true,
      website: "https://alex.example.com",
      contactSourceUrl: "https://youtube.com/@alex",
      contactStatus: "verified_email",
      discoveredVia: "test",
    });

    // Wrong user cannot delete
    expect(await store.deleteProject(userB, target.id)).toBe(false);
    expect(await store.getProject(userA, target.id)).not.toBeNull();

    // Missing id returns false
    expect(await store.deleteProject(userA, "does-not-exist")).toBe(false);

    // Real owner deletes cleanly
    expect(await store.deleteProject(userA, target.id)).toBe(true);

    expect(await store.getProject(userA, target.id)).toBeNull();
    expect(await store.listChapters(userA, target.id)).toEqual([]);
    expect(await store.getVoiceProfile(userA, target.id)).toBeNull();
    expect(await store.getLaunchKit(userA, target.id)).toBeNull();
    expect(await store.getWhopListing(userA, target.id)).toBeNull();

    // Linked creator survives with projectId detached
    const updatedCreator = await store.getCreator(userA, creator.id);
    expect(updatedCreator).not.toBeNull();
    expect(updatedCreator?.projectId).toBeNull();

    // Sibling and other-user data untouched
    expect(await store.getProject(userA, sibling.id)).not.toBeNull();
    expect(await store.listChapters(userA, sibling.id)).toHaveLength(1);
    expect(await store.getWhopListing(userA, sibling.id)).not.toBeNull();
    expect(await store.getProject(userB, otherUserProj.id)).not.toBeNull();
  });

  it("deletes side-hustle project, enforces ownership, and cleans linked staged whop listings", async () => {
    const store = await makeTempStore();
    const userA = "user-a";
    const userB = "user-b";

    const sh = await store.createSideHustle(userA, {
      moduleType: "ads",
      title: "Plumbing Local Ad",
      input: { offer: "Same-day leak fix" },
    });
    const updated = await store.updateSideHustle(userA, sh.id, { whopListingId: "prod_side_1" });
    await store.saveWhopListing(userA, sampleWhopListing(updated.id, "prod_side_1"));

    expect(await store.deleteSideHustle(userB, updated.id)).toBe(false);
    expect(await store.deleteSideHustle(userA, updated.id)).toBe(true);
    expect(await store.getSideHustle(userA, updated.id)).toBeNull();
    expect(await store.listWhopListings(userA)).toEqual([]);
  });
});

describe("DELETE API route handlers", () => {
  it("DELETE /api/ebooks/[id] enforces auth, ownership, cascades data, and handles missing/error states", async () => {
    const store = await makeTempStore();
    const owner = { userId: "owner-1", email: "owner@example.com", name: "Owner" };
    let currentViewer: typeof owner | null = null;

    const proj = await store.createProject(owner.userId, { nicheQuery: "focus" });
    await store.replaceChapters(owner.userId, proj.id, [
      {
        chapterIndex: 1,
        title: "Focus Chapter",
        summary: "Sum",
        keyTakeaways: [],
        actionChecklist: [],
      },
    ]);
    await store.saveLaunchKit(owner.userId, sampleLaunchKit(proj.id));
    await store.saveVoiceProfile(owner.userId, sampleVoiceProfile(proj.id));
    await store.saveWhopListing(owner.userId, sampleWhopListing(proj.id));
    const lead = await store.createCreator(owner.userId, {
      projectId: proj.id,
      name: "Sam",
      handle: "@sam",
      platform: "tiktok",
      profileUrl: "https://tiktok.com/@sam",
      bioSnippet: "Focus tips",
      niche: "focus",
      followerHint: "5k",
      followerCount: 5000,
      fitScore: 80,
      email: null,
      emailType: null,
      mxVerified: false,
      website: null,
      contactSourceUrl: null,
      contactStatus: "dm_only",
      discoveredVia: "test",
    });

    vi.doMock("@/lib/auth", () => ({
      getViewer: async () => currentViewer,
      requireViewer: async () => currentViewer,
    }));
    vi.doMock("@/lib/store", () => ({
      getStore: () => store,
    }));

    const { DELETE: deleteEbook } = await import("@/app/api/ebooks/[id]/route");

    // 1. Unauthenticated -> 401
    const unauthRes = await deleteEbook(new Request(`http://localhost/api/ebooks/${proj.id}`), {
      params: Promise.resolve({ id: proj.id }),
    });
    expect(unauthRes.status).toBe(401);

    // 2. Wrong user -> 404
    currentViewer = { userId: "intruder", email: "bad@example.com", name: "Bad" };
    const forbiddenRes = await deleteEbook(new Request(`http://localhost/api/ebooks/${proj.id}`), {
      params: Promise.resolve({ id: proj.id }),
    });
    expect(forbiddenRes.status).toBe(404);
    expect(await store.getProject(owner.userId, proj.id)).not.toBeNull();

    // 3. Valid owner -> 200 { ok: true, deletedId }
    currentViewer = owner;
    const okRes = await deleteEbook(new Request(`http://localhost/api/ebooks/${proj.id}`), {
      params: Promise.resolve({ id: proj.id }),
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { ok: boolean; deletedId: string };
    expect(body).toEqual({ ok: true, deletedId: proj.id });

    expect(await store.getProject(owner.userId, proj.id)).toBeNull();
    expect(await store.listChapters(owner.userId, proj.id)).toEqual([]);
    expect(await store.getLaunchKit(owner.userId, proj.id)).toBeNull();
    expect(await store.getVoiceProfile(owner.userId, proj.id)).toBeNull();
    expect(await store.getWhopListing(owner.userId, proj.id)).toBeNull();
    expect((await store.getCreator(owner.userId, lead.id))?.projectId).toBeNull();
  });

  it("DELETE /api/side-hustles/[id] returns { ok: true, deletedId } and rejects missing records", async () => {
    const store = await makeTempStore();
    const owner = { userId: "owner-1", email: "owner@example.com", name: "Owner" };
    const sh = await store.createSideHustle(owner.userId, {
      moduleType: "shorts",
      title: "60s Hook Pack",
      input: { niche: "finance" },
    });

    vi.doMock("@/lib/auth", () => ({
      getViewer: async () => owner,
      requireViewer: async () => owner,
    }));
    vi.doMock("@/lib/store", () => ({
      getStore: () => store,
    }));

    const { DELETE: deleteSideHustle } = await import("@/app/api/side-hustles/[id]/route");

    const okRes = await deleteSideHustle(
      new Request(`http://localhost/api/side-hustles/${sh.id}`),
      { params: Promise.resolve({ id: sh.id }) },
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { ok: boolean; deletedId: string; deleted: string };
    expect(body.ok).toBe(true);
    expect(body.deletedId).toBe(sh.id);

    const missingRes = await deleteSideHustle(
      new Request(`http://localhost/api/side-hustles/${sh.id}`),
      { params: Promise.resolve({ id: sh.id }) },
    );
    expect(missingRes.status).toBe(404);
  });
});

describe("SupabaseStore cascade deletion", () => {
  it("unlinks creator_leads, deletes child tables, and verifies ebook_projects deletion", async () => {
    const ops: { table: string; action: string }[] = [];

    const mockClient = {
      from(table: string) {
        let action = "select";
        const builder: Record<string, unknown> = {
          select() {
            return builder;
          },
          update() {
            action = "update";
            return builder;
          },
          delete() {
            action = "delete";
            return builder;
          },
          eq() {
            return builder;
          },
          maybeSingle() {
            ops.push({ table, action: "maybeSingle" });
            return Promise.resolve({
              data: { id: "proj-1", user_id: "u1", design_theme: "editorial_serif" },
              error: null,
            });
          },
          then(resolve: (val: unknown) => unknown) {
            ops.push({ table, action });
            if (table === "ebook_projects" && action === "delete") {
              return Promise.resolve({ data: [{ id: "proj-1" }], error: null }).then(resolve);
            }
            return Promise.resolve({ data: [], error: null }).then(resolve);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;

    const store = new SupabaseStore(mockClient);
    const deleted = await store.deleteProject("u1", "proj-1");

    expect(deleted).toBe(true);
    expect(ops).toEqual([
      { table: "ebook_projects", action: "maybeSingle" },
      { table: "creator_leads", action: "update" },
      { table: "whop_listings", action: "delete" },
      { table: "launch_kits", action: "delete" },
      { table: "creator_voice_profiles", action: "delete" },
      { table: "ebook_chapters", action: "delete" },
      { table: "ebook_projects", action: "delete" },
    ]);
  });
});
