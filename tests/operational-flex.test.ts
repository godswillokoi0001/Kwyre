import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStore } from "@/lib/store/local";

const tempDirs: string[] = [];

async function makeStore(): Promise<LocalStore> {
  const dir = await mkdtemp(path.join(tmpdir(), "kwyre-flex-"));
  tempDirs.push(dir);
  return new LocalStore(path.join(dir, "store.json"));
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function seed(store: LocalStore, userId = "user-1") {
  const project = await store.createProject(userId, { nicheQuery: "freelance pricing" });
  const chapterOne = await store.addChapter(userId, project.id, "Start here");
  const chapterTwo = await store.addChapter(userId, project.id, "Then price");
  const chapterThree = await store.addChapter(userId, project.id, "Then sell");
  return { project, chapterOne, chapterTwo, chapterThree };
}

describe("operational flexibility", () => {
  it("renames a project through the outline patch", async () => {
    const store = await makeStore();
    const { project } = await seed(store);

    const updated = await store.updateProject("user-1", project.id, {
      outline: {
        title: "Renamed Guide",
        subtitle: "A sharper promise",
        target_buyer: "Designers",
        core_promise: "Price with confidence",
        chapters: [],
      },
    });

    expect(updated.outline?.title).toBe("Renamed Guide");
    const reloaded = await store.getProject("user-1", project.id);
    expect(reloaded?.outline?.title).toBe("Renamed Guide");
  });

  it("duplicates a project with fresh ids and copied chapters", async () => {
    const store = await makeStore();
    const { project } = await seed(store);

    const copy = await store.duplicateProject("user-1", project.id);
    expect(copy.id).not.toBe(project.id);

    const originalChapters = await store.listChapters("user-1", project.id);
    const copiedChapters = await store.listChapters("user-1", copy.id);
    expect(copiedChapters).toHaveLength(originalChapters.length);
    expect(copiedChapters.map((chapter) => chapter.title)).toEqual(
      originalChapters.map((chapter) => chapter.title),
    );
    for (const chapter of copiedChapters) {
      expect(originalChapters.some((item) => item.id === chapter.id)).toBe(false);
    }
  });

  it("adds, reorders and deletes chapters", async () => {
    const store = await makeStore();
    const { project } = await seed(store);

    const added = await store.addChapter("user-1", project.id, "Bonus chapter");
    expect(added.chapterIndex).toBe(4);

    const moved = await store.moveChapter("user-1", project.id, 4, "up");
    expect(moved.map((chapter) => chapter.title)).toEqual([
      "Start here",
      "Then price",
      "Bonus chapter",
      "Then sell",
    ]);
    expect(moved.map((chapter) => chapter.chapterIndex)).toEqual([1, 2, 3, 4]);

    const deleted = await store.deleteChapter("user-1", project.id, 3);
    expect(deleted).toBe(true);
    const remaining = await store.listChapters("user-1", project.id);
    expect(remaining).toHaveLength(3);
    expect(remaining[2].title).toBe("Then sell");
  });

  it("scopes operations to the owning user", async () => {
    const store = await makeStore();
    const { project } = await seed(store);

    await expect(store.duplicateProject("user-2", project.id)).rejects.toThrow();
    await expect(store.addChapter("user-2", project.id, "Nope")).rejects.toThrow();
    await expect(store.deleteChapter("user-2", project.id, 1)).rejects.toThrow();
    expect(await store.deleteChapter("user-1", project.id, 1)).toBe(true);
  });
});
