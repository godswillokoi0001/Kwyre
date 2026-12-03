import type {
  ArtDirection,
  CreatorContactStatus,
  CreatorEmailType,
  CreatorLead,
  CreatorOutreachStatus,
  CreatorPitch,
  CreatorPlatform,
  CreatorVoiceProfile,
  DesignSpec,
  DesignStatus,
  EbookChapter,
  EbookOutline,
  EbookProject,
  EbookStatus,
  EditorialArchetypeId,
  ExecutionLog,
  ExecutionLogInput,
  LaunchKit,
  ProviderId,
  ProviderKeyRow,
  ResearchPayload,
  SideHustleModule,
  SideHustleOutreach,
  SideHustleProject,
  SideHustleStatus,
  ThemeId,
  VisualAssetSource,
  VisualStyleId,
  WhopListing,
} from "@/lib/types";

export interface CreateProjectInput {
  nicheQuery?: string | null;
}

export interface ProjectPatch {
  status?: EbookStatus;
  nicheQuery?: string | null;
  selectedTopic?: string | null;
  targetBuyer?: string | null;
  corePromise?: string | null;
  beforeState?: string | null;
  afterState?: string | null;
  research?: ResearchPayload | null;
  outline?: EbookOutline | null;
  designTheme?: ThemeId;
  designArchetype?: EditorialArchetypeId | null;
  designSpec?: DesignSpec | null;
  designStatus?: DesignStatus;
  authorName?: string | null;
  artDirection?: ArtDirection | null;
  visualStyle?: VisualStyleId;
  coverImageUrl?: string | null;
  coverImageSource?: VisualAssetSource | null;
  coverImagePrompt?: string | null;
  pdfStoragePath?: string | null;
  pdfPublicUrl?: string | null;
  wordCount?: number;
}

export interface ChapterSeed {
  chapterIndex: number;
  title: string;
  summary: string;
  keyTakeaways: string[];
  actionChecklist: string[];
}

export interface ChapterPatch {
  title?: string;
  summary?: string;
  contentMarkdown?: string;
  keyTakeaways?: string[];
  actionChecklist?: string[];
  citations?: { label: string; url: string }[];
  visualSvg?: string | null;
  featureImageUrl?: string | null;
  featureCaption?: string | null;
  featureImageStyle?: VisualStyleId | null;
  featureImagePrompt?: string | null;
  featureImageSource?: VisualAssetSource | null;
  heroImageUrl?: string | null;
  heroImageSource?: VisualAssetSource | null;
  chapterVisuals?: import("@/lib/types").ChapterVisualItem[];
  status?: EbookChapter["status"];
}

export interface CreatorSeed {
  projectId: string | null;
  name: string;
  handle: string;
  platform: CreatorPlatform;
  profileUrl: string;
  bioSnippet: string;
  niche: string;
  followerHint: string | null;
  followerCount: number | null;
  fitScore: number;
  email: string | null;
  emailType: CreatorEmailType | null;
  mxVerified: boolean;
  website: string | null;
  contactSourceUrl: string | null;
  contactStatus: CreatorContactStatus;
  discoveredVia: string | null;
}

export interface CreatorPatch {
  projectId?: string | null;
  outreachStatus?: CreatorOutreachStatus;
  pitch?: CreatorPitch | null;
  email?: string | null;
  emailType?: CreatorEmailType | null;
  mxVerified?: boolean;
  website?: string | null;
  contactSourceUrl?: string | null;
  contactStatus?: CreatorContactStatus;
  bioSnippet?: string;
  followerHint?: string | null;
  followerCount?: number | null;
}

export interface SideHustleSeed {
  moduleType: SideHustleModule;
  title: string;
  input: Record<string, unknown>;
}

export interface SideHustlePatch {
  title?: string;
  status?: SideHustleStatus;
  input?: Record<string, unknown>;
  output?: Record<string, unknown> | null;
  outreachCopy?: SideHustleOutreach | null;
  whopListingId?: string | null;
}

export interface ProviderKeyInput {
  provider: ProviderId;
  apiKeyEncrypted: string;
  accountId?: string | null;
  label?: string | null;
}

export interface ProviderKeyHealthPatch {
  cooldownUntil?: string | null;
  lastStatus?: string | null;
  lastTestedAt?: string | null;
  isActive?: boolean;
}

export interface WorkspaceStore {
  readonly mode: "supabase" | "local";
  listProjects(userId: string): Promise<EbookProject[]>;
  createProject(userId: string, input: CreateProjectInput): Promise<EbookProject>;
  getProject(userId: string, id: string): Promise<EbookProject | null>;
  updateProject(userId: string, id: string, patch: ProjectPatch): Promise<EbookProject>;
  deleteProject(userId: string, id: string): Promise<boolean>;
  listChapters(userId: string, projectId: string): Promise<EbookChapter[]>;
  replaceChapters(
    userId: string,
    projectId: string,
    seeds: ChapterSeed[],
  ): Promise<EbookChapter[]>;
  updateChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    patch: ChapterPatch,
  ): Promise<EbookChapter>;
  listProviderKeys(userId: string): Promise<ProviderKeyRow[]>;
  upsertProviderKey(userId: string, input: ProviderKeyInput): Promise<ProviderKeyRow>;
  deleteProviderKey(userId: string, provider: ProviderId): Promise<void>;
  updateProviderKeyHealth(
    userId: string,
    provider: ProviderId,
    patch: ProviderKeyHealthPatch,
  ): Promise<void>;
  logExecution(userId: string, entry: ExecutionLogInput): Promise<void>;
  listExecutionLogs(userId: string, limit?: number): Promise<ExecutionLog[]>;
  getVoiceProfile(userId: string, projectId: string): Promise<CreatorVoiceProfile | null>;
  saveVoiceProfile(userId: string, profile: CreatorVoiceProfile): Promise<CreatorVoiceProfile>;
  getLaunchKit(userId: string, projectId: string): Promise<LaunchKit | null>;
  saveLaunchKit(userId: string, kit: LaunchKit): Promise<LaunchKit>;
  listWhopListings(userId: string): Promise<WhopListing[]>;
  getWhopListing(userId: string, projectId: string): Promise<WhopListing | null>;
  saveWhopListing(userId: string, listing: WhopListing): Promise<WhopListing>;
  listCreators(userId: string): Promise<CreatorLead[]>;
  upsertCreators(userId: string, seeds: CreatorSeed[]): Promise<CreatorLead[]>;
  createCreator(userId: string, seed: CreatorSeed): Promise<CreatorLead>;
  getCreator(userId: string, id: string): Promise<CreatorLead | null>;
  updateCreator(userId: string, id: string, patch: CreatorPatch): Promise<CreatorLead>;
  deleteCreator(userId: string, id: string): Promise<void>;
  listSideHustles(userId: string, moduleType?: SideHustleModule): Promise<SideHustleProject[]>;
  getSideHustle(userId: string, id: string): Promise<SideHustleProject | null>;
  createSideHustle(userId: string, seed: SideHustleSeed): Promise<SideHustleProject>;
  updateSideHustle(
    userId: string,
    id: string,
    patch: SideHustlePatch,
  ): Promise<SideHustleProject>;
  deleteSideHustle(userId: string, id: string): Promise<boolean>;
  duplicateProject(userId: string, id: string): Promise<EbookProject>;
  addChapter(
    userId: string,
    projectId: string,
    title: string,
    summary?: string,
  ): Promise<EbookChapter>;
  deleteChapter(userId: string, projectId: string, chapterIndex: number): Promise<boolean>;
  moveChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    direction: "up" | "down",
  ): Promise<EbookChapter[]>;
}
