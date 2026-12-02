import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  EbookChapter,
  EbookProject,
  ExecutionLog,
  ExecutionLogInput,
  ProviderKeyRow,
  ThemeId,
} from "@/lib/types";
import { isThemeId } from "@/lib/types";
import type {
  ChapterPatch,
  ChapterSeed,
  CreateProjectInput,
  ProjectPatch,
  ProviderKeyHealthPatch,
  ProviderKeyInput,
  WorkspaceStore,
} from "./types";

interface LocalData {
  projects: EbookProject[];
  chapters: EbookChapter[];
  keys: ProviderKeyRow[];
  logs: ExecutionLog[];
}

const EMPTY: LocalData = { projects: [], chapters: [], keys: [], logs: [] };

/**
 * Zero-configuration fallback used when Supabase is not configured. The file
 * lives in .data/ (gitignored) so local development never needs credentials.
 */
export class LocalStore implements WorkspaceStore {
  readonly mode = "local" as const;
  private readonly file: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(filePath?: string) {
    this.file = filePath ?? path.join(process.cwd(), ".data", "store.json");
  }

  private async read(): Promise<LocalData> {
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalData>;
      return {
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        chapters: Array.isArray(parsed.chapters) ? parsed.chapters : [],
        keys: Array.isArray(parsed.keys) ? parsed.keys : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    } catch {
      return { ...EMPTY };
    }
  }

  private async write(data: LocalData): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(data, null, 2), "utf8");
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async listProjects(userId: string): Promise<EbookProject[]> {
    const data = await this.read();
    return data.projects
      .filter((project) => project.userId === userId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  async createProject(userId: string, input: CreateProjectInput): Promise<EbookProject> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const project: EbookProject = {
        id: crypto.randomUUID(),
        userId,
        status: "researching",
        nicheQuery: input.nicheQuery?.trim() || null,
        selectedTopic: null,
        targetBuyer: null,
        corePromise: null,
        beforeState: null,
        afterState: null,
        research: null,
        outline: null,
        designTheme: "editorial_serif",
        coverImageUrl: null,
        pdfStoragePath: null,
        pdfPublicUrl: null,
        wordCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      data.projects.push(project);
      await this.write(data);
      return project;
    });
  }

  async getProject(userId: string, id: string): Promise<EbookProject | null> {
    const data = await this.read();
    return data.projects.find((project) => project.id === id && project.userId === userId) ?? null;
  }

  async updateProject(userId: string, id: string, patch: ProjectPatch): Promise<EbookProject> {
    return this.serialize(async () => {
      const data = await this.read();
      const index = data.projects.findIndex(
        (project) => project.id === id && project.userId === userId,
      );
      if (index < 0) throw new Error("Project not found.");
      const next: EbookProject = {
        ...data.projects[index],
        ...patch,
        designTheme: (patch.designTheme && isThemeId(patch.designTheme)
          ? patch.designTheme
          : data.projects[index].designTheme) as ThemeId,
        updatedAt: new Date().toISOString(),
      };
      data.projects[index] = next;
      await this.write(data);
      return next;
    });
  }

  async listChapters(userId: string, projectId: string): Promise<EbookChapter[]> {
    const data = await this.read();
    const project = data.projects.find(
      (item) => item.id === projectId && item.userId === userId,
    );
    if (!project) return [];
    return data.chapters
      .filter((chapter) => chapter.projectId === projectId)
      .sort((a, b) => a.chapterIndex - b.chapterIndex)
      .map((chapter) => ({
        ...chapter,
        visualSvg: chapter.visualSvg ?? null,
        featureImageUrl: chapter.featureImageUrl ?? null,
        featureCaption: chapter.featureCaption ?? null,
      }));
  }

  async replaceChapters(
    userId: string,
    projectId: string,
    seeds: ChapterSeed[],
  ): Promise<EbookChapter[]> {
    return this.serialize(async () => {
      const data = await this.read();
      const project = data.projects.find(
        (item) => item.id === projectId && item.userId === userId,
      );
      if (!project) throw new Error("Project not found.");

      data.chapters = data.chapters.filter((chapter) => chapter.projectId !== projectId);
      const now = new Date().toISOString();
      const created = seeds.map((seed) => ({
        id: crypto.randomUUID(),
        projectId,
        chapterIndex: seed.chapterIndex,
        title: seed.title,
        summary: seed.summary,
        contentMarkdown: "",
        keyTakeaways: seed.keyTakeaways,
        actionChecklist: seed.actionChecklist,
        citations: [],
        visualSvg: null,
        featureImageUrl: null,
        featureCaption: null,
        status: "pending" as const,
        updatedAt: now,
      }));
      data.chapters.push(...created);
      await this.write(data);
      return created;
    });
  }

  async updateChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    patch: ChapterPatch,
  ): Promise<EbookChapter> {
    return this.serialize(async () => {
      const data = await this.read();
      const project = data.projects.find(
        (item) => item.id === projectId && item.userId === userId,
      );
      if (!project) throw new Error("Project not found.");
      const index = data.chapters.findIndex(
        (chapter) =>
          chapter.projectId === projectId && chapter.chapterIndex === chapterIndex,
      );
      if (index < 0) throw new Error("Chapter not found.");
      const next: EbookChapter = {
        ...data.chapters[index],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      data.chapters[index] = next;
      await this.write(data);
      return next;
    });
  }

  async listProviderKeys(): Promise<ProviderKeyRow[]> {
    // Local mode is a single workspace, so every saved key belongs to it.
    const data = await this.read();
    return data.keys;
  }

  async upsertProviderKey(userId: string, input: ProviderKeyInput): Promise<ProviderKeyRow> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const index = data.keys.findIndex((key) => key.provider === input.provider);
      const row: ProviderKeyRow & { userId?: string } = {
        id: index >= 0 ? data.keys[index].id : crypto.randomUUID(),
        provider: input.provider,
        label: input.label ?? null,
        apiKeyEncrypted: input.apiKeyEncrypted,
        accountId: input.accountId ?? null,
        isActive: true,
        cooldownUntil: null,
        lastTestedAt: null,
        lastStatus: null,
        createdAt: index >= 0 ? data.keys[index].createdAt : now,
        userId,
      };
      if (index >= 0) data.keys[index] = row;
      else data.keys.push(row);
      await this.write(data);
      return row;
    });
  }

  async deleteProviderKey(_userId: string, provider: ProviderKeyRow["provider"]): Promise<void> {
    await this.serialize(async () => {
      const data = await this.read();
      data.keys = data.keys.filter((key) => key.provider !== provider);
      await this.write(data);
    });
  }

  async updateProviderKeyHealth(
    _userId: string,
    provider: ProviderKeyRow["provider"],
    patch: ProviderKeyHealthPatch,
  ): Promise<void> {
    await this.serialize(async () => {
      const data = await this.read();
      const index = data.keys.findIndex((key) => key.provider === provider);
      if (index < 0) return;
      data.keys[index] = {
        ...data.keys[index],
        ...(patch.cooldownUntil !== undefined ? { cooldownUntil: patch.cooldownUntil } : {}),
        ...(patch.lastStatus !== undefined ? { lastStatus: patch.lastStatus } : {}),
        ...(patch.lastTestedAt !== undefined ? { lastTestedAt: patch.lastTestedAt } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      };
      await this.write(data);
    });
  }

  async logExecution(_userId: string, entry: ExecutionLogInput): Promise<void> {
    await this.serialize(async () => {
      const data = await this.read();
      data.logs.unshift({
        id: crypto.randomUUID(),
        provider: entry.provider,
        model: entry.model,
        seat: entry.seat,
        taskName: entry.taskName,
        latencyMs: entry.latencyMs,
        status: entry.status,
        errorMessage: entry.errorMessage ?? null,
        projectId: entry.projectId ?? null,
        createdAt: new Date().toISOString(),
      });
      data.logs = data.logs.slice(0, 400);
      await this.write(data);
    });
  }

  async listExecutionLogs(_userId: string, limit = 50): Promise<ExecutionLog[]> {
    const data = await this.read();
    return data.logs.slice(0, Math.max(1, Math.min(200, limit)));
  }
}
