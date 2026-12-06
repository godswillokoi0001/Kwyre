import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  CreatorLead,
  CreatorVoiceProfile,
  EbookChapter,
  EbookProject,
  ExecutionLog,
  ExecutionLogInput,
  LaunchKit,
  ProviderKeyRow,
  SideHustleModule,
  SideHustleProject,
  ThemeId,
  WhopListing,
} from "@/lib/types";
import { isThemeId } from "@/lib/types";
import { StorageConfigurationError } from "./config";
import type {
  ChapterPatch,
  ChapterSeed,
  CreateProjectInput,
  CreatorPatch,
  CreatorSeed,
  ProjectPatch,
  ProviderKeyHealthPatch,
  ProviderKeyInput,
  SideHustlePatch,
  SideHustleSeed,
  WorkspaceStore,
} from "./types";

type Owned<T> = T & { userId: string };

interface LocalData {
  projects: EbookProject[];
  chapters: EbookChapter[];
  keys: ProviderKeyRow[];
  logs: ExecutionLog[];
  voiceProfiles: Owned<CreatorVoiceProfile>[];
  launchKits: Owned<LaunchKit>[];
  whopListings: Owned<WhopListing>[];
  creators: Owned<CreatorLead>[];
  sideHustles: Owned<SideHustleProject>[];
}

function withoutOwner<T>(row: T & { userId: string }): T {
  const copy: T & { userId?: string } = { ...row };
  delete copy.userId;
  return copy;
}

function normalizeListing(listing: WhopListing): WhopListing {
  return { ...listing, accessNote: listing.accessNote ?? "" };
}

const EMPTY: LocalData = {
  projects: [],
  chapters: [],
  keys: [],
  logs: [],
  voiceProfiles: [],
  launchKits: [],
  whopListings: [],
  creators: [],
  sideHustles: [],
};

/**
 * Zero-configuration fallback used when Supabase is not configured. The file
 * lives in .data/ (gitignored) so local development never needs credentials.
 */
export class LocalStore implements WorkspaceStore {
  readonly mode = "local" as const;
  private readonly file: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(filePath?: string) {
    // The JSON file is a `next dev` convenience. Production must use Supabase,
    // otherwise user projects would be written to a container filesystem that
    // disappears on the next deploy.
    if (process.env.NODE_ENV === "production" && !filePath) {
      throw new StorageConfigurationError(
        "Local storage is disabled in production. Configure Supabase authentication and SUPABASE_SERVICE_ROLE_KEY.",
      );
    }
    this.file = filePath ?? path.join(process.cwd(), ".data", "store.json");
  }

  private async read(): Promise<LocalData> {
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalData>;
      return {
        projects: Array.isArray(parsed.projects)
          ? parsed.projects.map((project) => ({
              ...project,
              authorName: project.authorName ?? null,
              artDirection: project.artDirection ?? null,
              designArchetype: project.designArchetype ?? null,
              designSpec: project.designSpec ?? null,
              designStatus: project.designStatus ?? "idle",
              visualStyle: project.visualStyle ?? "editorial_photo",
              coverImageSource: project.coverImageSource ?? null,
            }))
          : [],
        chapters: Array.isArray(parsed.chapters) ? parsed.chapters : [],
        keys: Array.isArray(parsed.keys) ? parsed.keys : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        voiceProfiles: Array.isArray(parsed.voiceProfiles) ? parsed.voiceProfiles : [],
        launchKits: Array.isArray(parsed.launchKits) ? parsed.launchKits : [],
        whopListings: Array.isArray(parsed.whopListings) ? parsed.whopListings : [],
        creators: Array.isArray(parsed.creators) ? parsed.creators : [],
        sideHustles: Array.isArray(parsed.sideHustles) ? parsed.sideHustles : [],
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
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((project) => ({
        ...project,
        coverImageUrl: null,
        coverImagePrompt: null,
      }));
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
        designArchetype: null,
        designSpec: null,
        designStatus: "idle",
        authorName: null,
        artDirection: null,
        visualStyle: "editorial_photo",
        coverImageUrl: null,
        coverImageSource: null,
        coverImagePrompt: null,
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

  async deleteProject(userId: string, id: string): Promise<boolean> {
    return this.serialize(async () => {
      const data = await this.read();
      const target = data.projects.find((project) => project.id === id && project.userId === userId);
      if (!target) return false;

      data.projects = data.projects.filter(
        (project) => !(project.id === id && project.userId === userId),
      );
      data.chapters = data.chapters.filter((chapter) => chapter.projectId !== id);
      data.voiceProfiles = data.voiceProfiles.filter(
        (profile) => !(profile.projectId === id && profile.userId === userId),
      );
      data.launchKits = data.launchKits.filter(
        (kit) => !(kit.projectId === id && kit.userId === userId),
      );
      data.whopListings = data.whopListings.filter(
        (listing) => !(listing.projectId === id && listing.userId === userId),
      );
      data.creators = data.creators.map((creator) =>
        creator.userId === userId && creator.projectId === id
          ? { ...creator, projectId: null, updatedAt: new Date().toISOString() }
          : creator,
      );
      await this.write(data);
      return true;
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
        featureImageStyle: chapter.featureImageStyle ?? null,
        featureImagePrompt: chapter.featureImagePrompt ?? null,
        featureImageSource: chapter.featureImageSource ?? null,
        heroImageUrl: chapter.heroImageUrl ?? null,
        heroImageSource: chapter.heroImageSource ?? null,
        chapterVisuals: Array.isArray(chapter.chapterVisuals) ? chapter.chapterVisuals : [],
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
        featureImageStyle: null,
        featureImagePrompt: null,
        featureImageSource: null,
        heroImageUrl: null,
        heroImageSource: null,
        chapterVisuals: [],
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

  async getVoiceProfile(userId: string, projectId: string): Promise<CreatorVoiceProfile | null> {
    const data = await this.read();
    const row = data.voiceProfiles.find(
      (item) => item.userId === userId && item.projectId === projectId,
    );
    if (!row) return null;
    return withoutOwner(row);
  }

  async saveVoiceProfile(
    userId: string,
    profile: CreatorVoiceProfile,
  ): Promise<CreatorVoiceProfile> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const index = data.voiceProfiles.findIndex(
        (item) => item.userId === userId && item.projectId === profile.projectId,
      );
      const next: Owned<CreatorVoiceProfile> = {
        ...profile,
        userId,
        id: index >= 0 ? data.voiceProfiles[index].id : profile.id || crypto.randomUUID(),
        createdAt: index >= 0 ? data.voiceProfiles[index].createdAt : profile.createdAt || now,
        updatedAt: now,
      };
      if (index >= 0) data.voiceProfiles[index] = next;
      else data.voiceProfiles.push(next);
      await this.write(data);
      return withoutOwner(next);
    });
  }

  async getLaunchKit(userId: string, projectId: string): Promise<LaunchKit | null> {
    const data = await this.read();
    const row = data.launchKits.find(
      (item) => item.userId === userId && item.projectId === projectId,
    );
    if (!row) return null;
    return withoutOwner(row);
  }

  async saveLaunchKit(userId: string, kit: LaunchKit): Promise<LaunchKit> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const index = data.launchKits.findIndex(
        (item) => item.userId === userId && item.projectId === kit.projectId,
      );
      const next: Owned<LaunchKit> = {
        ...kit,
        userId,
        id: index >= 0 ? data.launchKits[index].id : kit.id || crypto.randomUUID(),
        createdAt: index >= 0 ? data.launchKits[index].createdAt : kit.createdAt || now,
        updatedAt: now,
      };
      if (index >= 0) data.launchKits[index] = next;
      else data.launchKits.push(next);
      await this.write(data);
      return withoutOwner(next);
    });
  }

  async listWhopListings(userId: string): Promise<WhopListing[]> {
    const data = await this.read();
    return data.whopListings
      .filter((item) => item.userId === userId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((listing) => normalizeListing(withoutOwner(listing)));
  }

  async getWhopListing(userId: string, projectId: string): Promise<WhopListing | null> {
    const data = await this.read();
    const row = data.whopListings.find(
      (item) => item.userId === userId && item.projectId === projectId,
    );
    if (!row) return null;
    return normalizeListing(withoutOwner(row));
  }

  async saveWhopListing(userId: string, listing: WhopListing): Promise<WhopListing> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const index = data.whopListings.findIndex(
        (item) => item.userId === userId && item.projectId === listing.projectId,
      );
      const next: Owned<WhopListing> = {
        ...listing,
        userId,
        id: index >= 0 ? data.whopListings[index].id : listing.id || crypto.randomUUID(),
        createdAt: index >= 0 ? data.whopListings[index].createdAt : listing.createdAt || now,
        updatedAt: now,
      };
      if (index >= 0) data.whopListings[index] = next;
      else data.whopListings.push(next);
      await this.write(data);
      return normalizeListing(withoutOwner(next));
    });
  }

  async listCreators(userId: string): Promise<CreatorLead[]> {
    const data = await this.read();
    return data.creators
      .filter((lead) => lead.userId === userId)
      .sort((a, b) => b.fitScore - a.fitScore || (a.createdAt < b.createdAt ? 1 : -1))
      .map((lead) => withoutOwner(lead));
  }

  async upsertCreators(userId: string, seeds: CreatorSeed[]): Promise<CreatorLead[]> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const saved: CreatorLead[] = [];

      for (const seed of seeds) {
        const index = data.creators.findIndex(
          (lead) => lead.userId === userId && lead.profileUrl === seed.profileUrl,
        );
        const existing = index >= 0 ? data.creators[index] : null;
        const next: Owned<CreatorLead> = {
          ...seed,
          userId,
          id: existing?.id ?? crypto.randomUUID(),
          projectId: seed.projectId ?? existing?.projectId ?? null,
          outreachStatus: existing?.outreachStatus ?? "found",
          pitch: existing?.pitch ?? null,
          email: seed.email ?? existing?.email ?? null,
          emailType: seed.email && seed.emailType ? seed.emailType : existing?.emailType ?? null,
          mxVerified: seed.email ? seed.mxVerified : existing?.mxVerified ?? false,
          website: seed.website ?? existing?.website ?? null,
          contactSourceUrl: seed.contactSourceUrl ?? existing?.contactSourceUrl ?? null,
          contactStatus: seed.email
            ? seed.contactStatus
            : existing?.contactStatus ?? "dm_only",
          followerHint: seed.followerHint ?? existing?.followerHint ?? null,
          followerCount: seed.followerCount ?? existing?.followerCount ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        if (index >= 0) data.creators[index] = next;
        else data.creators.push(next);
        saved.push(withoutOwner(next));
      }

      await this.write(data);
      return saved;
    });
  }

  async createCreator(userId: string, seed: CreatorSeed): Promise<CreatorLead> {
    const [lead] = await this.upsertCreators(userId, [seed]);
    return lead;
  }

  async getCreator(userId: string, id: string): Promise<CreatorLead | null> {
    const data = await this.read();
    const lead = data.creators.find((item) => item.userId === userId && item.id === id);
    return lead ? withoutOwner(lead) : null;
  }

  async updateCreator(userId: string, id: string, patch: CreatorPatch): Promise<CreatorLead> {
    return this.serialize(async () => {
      const data = await this.read();
      const index = data.creators.findIndex(
        (lead) => lead.userId === userId && lead.id === id,
      );
      if (index < 0) throw new Error("Creator not found.");
      const next: Owned<CreatorLead> = {
        ...data.creators[index],
        ...patch,
        userId,
        updatedAt: new Date().toISOString(),
      };
      data.creators[index] = next;
      await this.write(data);
      return withoutOwner(next);
    });
  }

  async deleteCreator(userId: string, id: string): Promise<void> {
    await this.serialize(async () => {
      const data = await this.read();
      data.creators = data.creators.filter(
        (lead) => !(lead.userId === userId && lead.id === id),
      );
      await this.write(data);
    });
  }

  async listSideHustles(
    userId: string,
    moduleType?: SideHustleModule,
  ): Promise<SideHustleProject[]> {
    const data = await this.read();
    return data.sideHustles
      .filter(
        (item) => item.userId === userId && (!moduleType || item.moduleType === moduleType),
      )
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((item) => withoutOwner(item));
  }

  async getSideHustle(userId: string, id: string): Promise<SideHustleProject | null> {
    const data = await this.read();
    const row = data.sideHustles.find((item) => item.userId === userId && item.id === id);
    return row ? withoutOwner(row) : null;
  }

  async createSideHustle(userId: string, seed: SideHustleSeed): Promise<SideHustleProject> {
    return this.serialize(async () => {
      const data = await this.read();
      const now = new Date().toISOString();
      const project: Owned<SideHustleProject> = {
        id: crypto.randomUUID(),
        userId,
        moduleType: seed.moduleType,
        title: seed.title,
        status: "draft",
        input: seed.input,
        output: null,
        outreachCopy: null,
        whopListingId: null,
        createdAt: now,
        updatedAt: now,
      };
      data.sideHustles.push(project);
      await this.write(data);
      return withoutOwner(project);
    });
  }

  async updateSideHustle(
    userId: string,
    id: string,
    patch: SideHustlePatch,
  ): Promise<SideHustleProject> {
    return this.serialize(async () => {
      const data = await this.read();
      const index = data.sideHustles.findIndex(
        (item) => item.userId === userId && item.id === id,
      );
      if (index < 0) throw new Error("Side hustle project not found.");
      const next: Owned<SideHustleProject> = {
        ...data.sideHustles[index],
        ...patch,
        userId,
        updatedAt: new Date().toISOString(),
      };
      data.sideHustles[index] = next;
      await this.write(data);
      return withoutOwner(next);
    });
  }

  async deleteSideHustle(userId: string, id: string): Promise<boolean> {
    return this.serialize(async () => {
      const data = await this.read();
      const existing = data.sideHustles.find((item) => item.userId === userId && item.id === id);
      if (!existing) return false;
      data.sideHustles = data.sideHustles.filter(
        (item) => !(item.userId === userId && item.id === id),
      );
      data.whopListings = data.whopListings.filter(
        (listing) =>
          !(
            listing.userId === userId &&
            (listing.projectId === id ||
              (existing.whopListingId &&
                (listing.whopProductId === existing.whopListingId ||
                  listing.id === existing.whopListingId)))
          ),
      );
      await this.write(data);
      return true;
    });
  }

  async duplicateProject(userId: string, id: string): Promise<EbookProject> {
    return this.serialize(async () => {
      const data = await this.read();
      const source = data.projects.find((p) => p.id === id && p.userId === userId);
      if (!source) throw new Error("Project not found.");
      const now = new Date().toISOString();
      const copy: EbookProject = {
        ...source,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      } as EbookProject;
      // ensure outline copy
      if (source.outline) copy.outline = JSON.parse(JSON.stringify(source.outline));
      if (source.research) copy.research = JSON.parse(JSON.stringify(source.research));
      data.projects.push(copy);
      const sourceChapters = data.chapters.filter((c) => c.projectId === id);
      for (const ch of sourceChapters) {
        data.chapters.push({
          ...ch,
          id: crypto.randomUUID(),
          projectId: copy.id,
          updatedAt: now,
        });
      }
      await this.write(data);
      return copy;
    });
  }

  async addChapter(userId: string, projectId: string, title: string, summary = ""): Promise<EbookChapter> {
    return this.serialize(async () => {
      const data = await this.read();
      const project = data.projects.find((p) => p.id === projectId && p.userId === userId);
      if (!project) throw new Error("Project not found.");
      const existing = data.chapters.filter((c) => c.projectId === projectId);
      const maxIndex = existing.reduce((m, c) => Math.max(m, c.chapterIndex), 0);
      const now = new Date().toISOString();
      const chapter: EbookChapter = {
        id: crypto.randomUUID(),
        projectId,
        chapterIndex: maxIndex + 1,
        title: title.trim().slice(0, 140) || `Chapter ${maxIndex + 1}`,
        summary: summary.trim().slice(0, 320),
        contentMarkdown: "",
        keyTakeaways: [],
        actionChecklist: [],
        citations: [],
        visualSvg: null,
        featureImageUrl: null,
        featureCaption: null,
        featureImageStyle: null,
        featureImagePrompt: null,
        featureImageSource: null,
        heroImageUrl: null,
        heroImageSource: null,
        chapterVisuals: [],
        status: "pending",
        updatedAt: now,
      };
      data.chapters.push(chapter);
      await this.write(data);
      return chapter;
    });
  }

  async deleteChapter(userId: string, projectId: string, chapterIndex: number): Promise<boolean> {
    return this.serialize(async () => {
      const data = await this.read();
      const project = data.projects.find((p) => p.id === projectId && p.userId === userId);
      if (!project) throw new Error("Project not found.");
      const before = data.chapters.length;
      data.chapters = data.chapters.filter(
        (c) => !(c.projectId === projectId && c.chapterIndex === chapterIndex),
      );
      if (data.chapters.length === before) return false;
      await this.write(data);
      return true;
    });
  }

  async moveChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    direction: "up" | "down",
  ): Promise<EbookChapter[]> {
    return this.serialize(async () => {
      const data = await this.read();
      const project = data.projects.find((p) => p.id === projectId && p.userId === userId);
      if (!project) throw new Error("Project not found.");
      const chapters = data.chapters
        .filter((c) => c.projectId === projectId)
        .sort((a, b) => a.chapterIndex - b.chapterIndex);
      const pos = chapters.findIndex((c) => c.chapterIndex === chapterIndex);
      if (pos < 0) throw new Error("Chapter not found.");
      const targetPos = direction === "up" ? pos - 1 : pos + 1;
      if (targetPos < 0 || targetPos >= chapters.length) return chapters;
      const reordered = [...chapters];
      [reordered[pos], reordered[targetPos]] = [reordered[targetPos], reordered[pos]];
      // reassign sequential indices
      reordered.forEach((c, i) => {
        const idx = data.chapters.findIndex((x) => x.id === c.id);
        if (idx >= 0) data.chapters[idx] = { ...data.chapters[idx], chapterIndex: i + 1 };
      });
      await this.write(data);
      return data.chapters
        .filter((c) => c.projectId === projectId)
        .sort((a, b) => a.chapterIndex - b.chapterIndex);
    });
  }
}
