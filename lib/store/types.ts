import type {
  EbookChapter,
  EbookOutline,
  EbookProject,
  EbookStatus,
  ExecutionLog,
  ExecutionLogInput,
  ProviderId,
  ProviderKeyRow,
  ResearchPayload,
  ThemeId,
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
  coverImageUrl?: string | null;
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
  status?: EbookChapter["status"];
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
}
