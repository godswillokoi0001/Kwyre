import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EbookChapter,
  EbookOutline,
  EbookProject,
  ExecutionLog,
  ProviderKeyRow,
  ResearchPayload,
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

type Row = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function iso(value: unknown): string {
  return typeof value === "string" ? value : new Date(0).toISOString();
}

function rowToProject(row: Row): EbookProject {
  const theme = text(row.design_theme);
  return {
    id: String(row.id),
    userId: String(row.user_id),
    status: (text(row.status) ?? "researching") as EbookProject["status"],
    nicheQuery: text(row.niche_query),
    selectedTopic: text(row.selected_topic),
    targetBuyer: text(row.target_buyer),
    corePromise: text(row.core_promise),
    beforeState: text(row.before_state),
    afterState: text(row.after_state),
    research: (row.research_json as ResearchPayload | null) ?? null,
    outline: (row.outline_json as EbookOutline | null) ?? null,
    designTheme: (isThemeId(theme) ? theme : "editorial_serif") as ThemeId,
    coverImageUrl: text(row.cover_image_url),
    pdfStoragePath: text(row.pdf_storage_path),
    pdfPublicUrl: text(row.pdf_public_url),
    wordCount: Number(row.word_count ?? 0) || 0,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToChapter(row: Row): EbookChapter {
  const takeaways = Array.isArray(row.key_takeaways) ? (row.key_takeaways as string[]) : [];
  const checklist = Array.isArray(row.action_checklist) ? (row.action_checklist as string[]) : [];
  const citations = Array.isArray(row.citations)
    ? (row.citations as { label: string; url: string }[])
    : [];
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    chapterIndex: Number(row.chapter_index ?? 0),
    title: String(row.title ?? ""),
    summary: text(row.summary) ?? "",
    contentMarkdown: text(row.content_markdown) ?? "",
    keyTakeaways: takeaways,
    actionChecklist: checklist,
    citations,
    visualSvg: text(row.visual_svg),
    featureImageUrl: text(row.feature_image_url),
    featureCaption: text(row.feature_caption),
    status: (text(row.status) ?? "pending") as EbookChapter["status"],
    updatedAt: iso(row.updated_at),
  };
}

function rowToKey(row: Row): ProviderKeyRow {
  return {
    id: String(row.id),
    provider: String(row.provider) as ProviderKeyRow["provider"],
    label: text(row.label),
    apiKeyEncrypted: String(row.api_key_encrypted ?? ""),
    accountId: text(row.account_id),
    isActive: row.is_active !== false,
    cooldownUntil: text(row.cooldown_until),
    lastTestedAt: text(row.last_tested_at),
    lastStatus: text(row.last_status),
    createdAt: iso(row.created_at),
  };
}

function projectPatchToRow(patch: ProjectPatch): Row {
  const row: Row = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.nicheQuery !== undefined) row.niche_query = patch.nicheQuery;
  if (patch.selectedTopic !== undefined) row.selected_topic = patch.selectedTopic;
  if (patch.targetBuyer !== undefined) row.target_buyer = patch.targetBuyer;
  if (patch.corePromise !== undefined) row.core_promise = patch.corePromise;
  if (patch.beforeState !== undefined) row.before_state = patch.beforeState;
  if (patch.afterState !== undefined) row.after_state = patch.afterState;
  if (patch.research !== undefined) row.research_json = patch.research;
  if (patch.outline !== undefined) row.outline_json = patch.outline;
  if (patch.designTheme !== undefined) row.design_theme = patch.designTheme;
  if (patch.coverImageUrl !== undefined) row.cover_image_url = patch.coverImageUrl;
  if (patch.pdfStoragePath !== undefined) row.pdf_storage_path = patch.pdfStoragePath;
  if (patch.pdfPublicUrl !== undefined) row.pdf_public_url = patch.pdfPublicUrl;
  if (patch.wordCount !== undefined) row.word_count = patch.wordCount;
  return row;
}

function chapterPatchToRow(patch: ChapterPatch): Row {
  const row: Row = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.summary !== undefined) row.summary = patch.summary;
  if (patch.contentMarkdown !== undefined) row.content_markdown = patch.contentMarkdown;
  if (patch.keyTakeaways !== undefined) row.key_takeaways = patch.keyTakeaways;
  if (patch.actionChecklist !== undefined) row.action_checklist = patch.actionChecklist;
  if (patch.citations !== undefined) row.citations = patch.citations;
  if (patch.visualSvg !== undefined) row.visual_svg = patch.visualSvg;
  if (patch.featureImageUrl !== undefined) row.feature_image_url = patch.featureImageUrl;
  if (patch.featureCaption !== undefined) row.feature_caption = patch.featureCaption;
  if (patch.status !== undefined) row.status = patch.status;
  return row;
}

export class SupabaseStore implements WorkspaceStore {
  readonly mode = "supabase" as const;

  constructor(private readonly client: SupabaseClient) {}

  private fail(error: { message: string } | null): never {
    throw new Error(error?.message ?? "Supabase request failed.");
  }

  async listProjects(userId: string): Promise<EbookProject[]> {
    const { data, error } = await this.client
      .from("ebook_projects")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToProject(row as Row));
  }

  async createProject(userId: string, input: CreateProjectInput): Promise<EbookProject> {
    const { data, error } = await this.client
      .from("ebook_projects")
      .insert({ user_id: userId, niche_query: input.nicheQuery?.trim() || null })
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToProject(data as Row);
  }

  async getProject(userId: string, id: string): Promise<EbookProject | null> {
    const { data, error } = await this.client
      .from("ebook_projects")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToProject(data as Row) : null;
  }

  async updateProject(userId: string, id: string, patch: ProjectPatch): Promise<EbookProject> {
    const { data, error } = await this.client
      .from("ebook_projects")
      .update({ ...projectPatchToRow(patch), updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToProject(data as Row);
  }

  async listChapters(userId: string, projectId: string): Promise<EbookChapter[]> {
    const project = await this.getProject(userId, projectId);
    if (!project) return [];
    const { data, error } = await this.client
      .from("ebook_chapters")
      .select("*")
      .eq("project_id", projectId)
      .order("chapter_index", { ascending: true });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToChapter(row as Row));
  }

  async replaceChapters(
    userId: string,
    projectId: string,
    seeds: ChapterSeed[],
  ): Promise<EbookChapter[]> {
    const project = await this.getProject(userId, projectId);
    if (!project) throw new Error("Project not found.");

    const { error: deleteError } = await this.client
      .from("ebook_chapters")
      .delete()
      .eq("project_id", projectId);
    if (deleteError) this.fail(deleteError);

    if (seeds.length === 0) return [];
    const { data, error } = await this.client
      .from("ebook_chapters")
      .insert(
        seeds.map((seed) => ({
          project_id: projectId,
          chapter_index: seed.chapterIndex,
          title: seed.title,
          summary: seed.summary,
          key_takeaways: seed.keyTakeaways,
          action_checklist: seed.actionChecklist,
          citations: [],
          status: "pending",
        })),
      )
      .select("*")
      .order("chapter_index", { ascending: true });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToChapter(row as Row));
  }

  async updateChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    patch: ChapterPatch,
  ): Promise<EbookChapter> {
    const project = await this.getProject(userId, projectId);
    if (!project) throw new Error("Project not found.");
    const { data, error } = await this.client
      .from("ebook_chapters")
      .update({ ...chapterPatchToRow(patch), updated_at: new Date().toISOString() })
      .eq("project_id", projectId)
      .eq("chapter_index", chapterIndex)
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToChapter(data as Row);
  }

  async listProviderKeys(userId: string): Promise<ProviderKeyRow[]> {
    const { data, error } = await this.client
      .from("workspace_provider_keys")
      .select("*")
      .eq("user_id", userId)
      .order("provider", { ascending: true });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToKey(row as Row));
  }

  async upsertProviderKey(userId: string, input: ProviderKeyInput): Promise<ProviderKeyRow> {
    const { data, error } = await this.client
      .from("workspace_provider_keys")
      .upsert(
        {
          user_id: userId,
          provider: input.provider,
          label: input.label ?? null,
          api_key_encrypted: input.apiKeyEncrypted,
          account_id: input.accountId ?? null,
          is_active: true,
          cooldown_until: null,
          last_status: "saved",
        },
        { onConflict: "user_id,provider" },
      )
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToKey(data as Row);
  }

  async deleteProviderKey(userId: string, provider: ProviderKeyRow["provider"]): Promise<void> {
    const { error } = await this.client
      .from("workspace_provider_keys")
      .delete()
      .eq("user_id", userId)
      .eq("provider", provider);
    if (error) this.fail(error);
  }

  async updateProviderKeyHealth(
    userId: string,
    provider: ProviderKeyRow["provider"],
    patch: ProviderKeyHealthPatch,
  ): Promise<void> {
    const row: Row = {};
    if (patch.cooldownUntil !== undefined) row.cooldown_until = patch.cooldownUntil;
    if (patch.lastStatus !== undefined) row.last_status = patch.lastStatus;
    if (patch.lastTestedAt !== undefined) row.last_tested_at = patch.lastTestedAt;
    if (patch.isActive !== undefined) row.is_active = patch.isActive;
    const { error } = await this.client
      .from("workspace_provider_keys")
      .update(row)
      .eq("user_id", userId)
      .eq("provider", provider);
    if (error) this.fail(error);
  }

  async logExecution(userId: string, entry: Parameters<WorkspaceStore["logExecution"]>[1]): Promise<void> {
    const { error } = await this.client.from("ai_execution_logs").insert({
      user_id: userId,
      project_id: entry.projectId ?? null,
      provider: entry.provider,
      model: entry.model,
      seat: entry.seat,
      task_name: entry.taskName,
      latency_ms: Math.round(entry.latencyMs),
      status: entry.status,
      error_message: entry.errorMessage ?? null,
    });
    if (error) this.fail(error);
  }

  async listExecutionLogs(userId: string, limit = 50): Promise<ExecutionLog[]> {
    const { data, error } = await this.client
      .from("ai_execution_logs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(Math.max(1, Math.min(200, limit)));
    if (error) this.fail(error);
    return (data ?? []).map((row) => {
      const item = row as Row;
      return {
        id: String(item.id),
        provider: String(item.provider ?? ""),
        model: String(item.model ?? ""),
        seat: (text(item.seat) ?? "balanced") as ExecutionLog["seat"],
        taskName: String(item.task_name ?? ""),
        latencyMs: Number(item.latency_ms ?? 0) || 0,
        status: (text(item.status) === "failed" ? "failed" : "success") as ExecutionLog["status"],
        errorMessage: text(item.error_message),
        projectId: text(item.project_id),
        createdAt: iso(item.created_at),
      };
    });
  }
}
