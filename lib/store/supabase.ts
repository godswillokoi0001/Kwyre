import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ChapterVisualItem,
  CreatorLead,
  CreatorPitch,
  CreatorVoiceProfile,
  DesignStatus,
  EbookChapter,
  EbookOutline,
  EbookProject,
  EditorialArchetypeId,
  ExecutionLog,
  LaunchAssets,
  LaunchDayPlan,
  LaunchKit,
  LaunchPitch,
  ProviderKeyRow,
  ResearchPayload,
  SideHustleModule,
  SideHustleOutreach,
  SideHustleProject,
  ThemeId,
  VisualAssetSource,
  VisualStyleId,
  WhopListing,
} from "@/lib/types";
import { isDesignStatus, isEditorialArchetypeId, isThemeId } from "@/lib/types";
import { readDesignSpec } from "@/lib/pdf/archetypes";
import { readArtDirection } from "@/lib/pdf/artDirection";
import { sanitizeForPostgresJson } from "@/lib/json/postgresSanitize";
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

type Row = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function iso(value: unknown): string {
  return typeof value === "string" ? value : new Date(0).toISOString();
}

function readChapterVisuals(value: unknown): ChapterVisualItem[] {
  if (!Array.isArray(value)) return [];
  const items: ChapterVisualItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id : "";
    const dataUrl = typeof obj.dataUrl === "string" ? obj.dataUrl : "";
    const caption = typeof obj.caption === "string" ? obj.caption : "";
    const afterHeadingIndex =
      typeof obj.afterHeadingIndex === "number" && Number.isFinite(obj.afterHeadingIndex)
        ? Math.max(0, Math.floor(obj.afterHeadingIndex))
        : 0;
    const kind = obj.kind === "real_photo" ? "real_photo" : "ai_illustration";
    const source = (typeof obj.source === "string" ? obj.source : "cloudflare") as VisualAssetSource;
    const attribution = typeof obj.attribution === "string" ? obj.attribution : null;
    if (!id || !dataUrl) continue;
    items.push({ id, afterHeadingIndex, source, kind, dataUrl, caption, attribution });
  }
  return items;
}

export const PROJECT_LIST_COLUMNS = [
  "id",
  "user_id",
  "status",
  "niche_query",
  "selected_topic",
  "target_buyer",
  "core_promise",
  "before_state",
  "after_state",
  "research_json",
  "outline_json",
  "design_theme",
  "design_archetype",
  "design_status",
  "author_name",
  "art_direction_json",
  "visual_style",
  "cover_image_source",
  "pdf_storage_path",
  "pdf_public_url",
  "word_count",
  "created_at",
  "updated_at",
].join(", ");

const OPTIONAL_PROJECT_COLUMNS = new Set([
  "author_name",
  "art_direction_json",
  "visual_style",
  "cover_image_url",
  "cover_image_source",
  "cover_image_prompt",
  "design_archetype",
  "design_spec_json",
  "design_status",
  "pdf_storage_path",
  "pdf_public_url",
]);

const OPTIONAL_CHAPTER_COLUMNS = new Set([
  "visual_svg",
  "feature_image_url",
  "feature_caption",
  "feature_image_style",
  "feature_image_prompt",
  "feature_image_source",
  "hero_image_url",
  "hero_image_source",
  "chapter_visuals_json",
]);

interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export class SupabaseStoreError extends Error {
  readonly code?: string;
  readonly details?: string;
  readonly hint?: string;
  readonly table: string;
  readonly operation: string;

  constructor(
    error: SupabaseErrorLike | null,
    table: string,
    operation: string,
    fallbackDetails?: string,
  ) {
    super(error?.message ?? "Supabase request failed.");
    this.name = "SupabaseStoreError";
    this.code = error?.code;
    this.details = error?.details ?? (error?.code === "PGRST102" ? fallbackDetails : undefined);
    this.hint = error?.hint;
    this.table = table;
    this.operation = operation;
  }
}

function assertJsonSerializable(value: unknown, path: string, ancestors = new Set<object>()): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`JSON payload has a non-finite number at ${path}.`);
    return;
  }
  if (typeof value !== "object") {
    throw new Error(`JSON payload contains a non-JSON value at ${path}.`);
  }
  if (ancestors.has(value)) throw new Error(`JSON payload contains a circular value at ${path}.`);
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    throw new Error(`JSON payload contains a non-plain object at ${path}.`);
  }

  ancestors.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonSerializable(item, `${path}[${index}]`, ancestors));
  } else {
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) assertJsonSerializable(item, `${path}.${key}`, ancestors);
    }
  }
  ancestors.delete(value);
}

export function sanitizeResearchPayload(value: ResearchPayload | null): ResearchPayload | null {
  if (value === null) return null;
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray(value.ideas) ||
    value.ideas.length < 2 ||
    !value.meta ||
    typeof value.meta !== "object" ||
    Array.isArray(value.meta)
  ) {
    throw new Error("Research payload must contain at least two ideas and metadata.");
  }

  assertJsonSerializable(value, "research");
  const sanitized = sanitizeForPostgresJson(value);
  const serialized = JSON.stringify(sanitized);
  if (!serialized) throw new Error("Research payload could not be serialized as JSON.");
  return JSON.parse(serialized) as ResearchPayload;
}

export function extractMissingSchemaColumn(error: SupabaseErrorLike | null | undefined): string | null {
  if (!error) return null;
  const code = error.code ?? "";
  const msg = `${error.message ?? ""} ${error.details ?? ""}`.trim();
  const isSchemaMismatch =
    code === "PGRST204" ||
    code === "42703" ||
    /schema cache|does not exist|could not find the/i.test(msg);
  if (!isSchemaMismatch) return null;

  const pgrstMatch = msg.match(/Could not find the '([a-z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];

  const pgQuotedMatch = msg.match(/column "([a-z0-9_]+)" (?:of relation "[^"]+" )?does not exist/i);
  if (pgQuotedMatch?.[1]) return pgQuotedMatch[1];

  const pgQualifiedMatch = msg.match(/column [a-z0-9_]+\.([a-z0-9_]+) does not exist/i);
  if (pgQualifiedMatch?.[1]) return pgQualifiedMatch[1];

  return null;
}

function rowToProject(row: Row): EbookProject {
  const theme = text(row.design_theme);
  const archetypeRaw = text(row.design_archetype);
  const designStatusRaw = text(row.design_status);
  const designSpec = readDesignSpec(row.design_spec_json);
  const designArchetype: EditorialArchetypeId | null = isEditorialArchetypeId(archetypeRaw)
    ? archetypeRaw
    : designSpec?.archetype ?? null;
  const designStatus: DesignStatus = isDesignStatus(designStatusRaw)
    ? designStatusRaw
    : text(row.cover_image_url)
      ? "ready"
      : "idle";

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
    designArchetype,
    designSpec,
    designStatus,
    authorName: text(row.author_name),
    artDirection: readArtDirection(row.art_direction_json),
    visualStyle: (text(row.visual_style) as VisualStyleId | null) ?? "editorial_photo",
    coverImageUrl: text(row.cover_image_url),
    coverImageSource: text(row.cover_image_source) as VisualAssetSource | null,
    coverImagePrompt: text(row.cover_image_prompt),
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
    featureImageStyle: text(row.feature_image_style) as VisualStyleId | null,
    featureImagePrompt: text(row.feature_image_prompt),
    featureImageSource: text(row.feature_image_source) as VisualAssetSource | null,
    heroImageUrl: text(row.hero_image_url),
    heroImageSource: text(row.hero_image_source) as VisualAssetSource | null,
    chapterVisuals: readChapterVisuals(row.chapter_visuals_json),
    status: (text(row.status) ?? "pending") as EbookChapter["status"],
    updatedAt: iso(row.updated_at),
  };
}

function listOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function numberOrNull(value: unknown): number | null {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

function rowToVoiceProfile(row: Row): CreatorVoiceProfile {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    handle: text(row.handle) ?? "",
    name: text(row.name) ?? "",
    niche: text(row.niche) ?? "",
    audienceNotes: text(row.audience_notes) ?? "",
    toneTraits: listOf<string>(row.tone_traits),
    cadence: text(row.cadence) ?? "",
    vocabulary: listOf<string>(row.vocabulary),
    signaturePhrases: listOf<string>(row.signature_phrases),
    hooks: listOf<string>(row.hooks),
    audienceFraming: text(row.audience_framing) ?? "",
    doNotUse: listOf<string>(row.do_not_use),
    adaptedChapters: listOf<number>(row.adapted_chapters),
    sampleCount: Number(row.sample_count ?? 0) || 0,
    provider: text(row.provider),
    model: text(row.model),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToLaunchKit(row: Row): LaunchKit {
  const assets = (row.assets ?? {}) as Partial<LaunchAssets>;
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    voiceHandle: text(row.voice_handle) ?? "",
    days: listOf<LaunchDayPlan>(row.days),
    pitches: listOf<LaunchPitch>(row.pitches),
    assets: {
      reels: Array.isArray(assets.reels) ? assets.reels : [],
      captions: Array.isArray(assets.captions) ? assets.captions : [],
      emailNotes: Array.isArray(assets.emailNotes) ? assets.emailNotes : [],
      storyPrompts: Array.isArray(assets.storyPrompts) ? assets.storyPrompts : [],
      faqs: Array.isArray(assets.faqs) ? assets.faqs : [],
      disclosure: typeof assets.disclosure === "string" ? assets.disclosure : "",
    },
    provider: text(row.provider),
    model: text(row.model),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToWhopListing(row: Row): WhopListing {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: text(row.title) ?? "",
    description: text(row.description) ?? "",
    accessNote: text(row.access_note) ?? "",
    price: Number(row.price ?? 0) || 0,
    currency: text(row.currency) ?? "usd",
    mode: text(row.mode) === "live" ? "live" : "preview",
    status:
      text(row.status) === "published"
        ? "published"
        : text(row.status) === "needs_attention"
          ? "needs_attention"
          : "preview",
    whopProductId: text(row.whop_product_id),
    storeUrl: text(row.store_url),
    checkoutUrl: text(row.checkout_url),
    salesCount: Number(row.sales_count ?? 0) || 0,
    revenue: numberOrNull(row.revenue),
    note: text(row.note),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToCreator(row: Row): CreatorLead {
  const pitch = row.pitch_json as CreatorPitch | null | undefined;
  return {
    id: String(row.id),
    projectId: text(row.ebook_project_id),
    name: text(row.name) ?? "",
    handle: text(row.handle) ?? "",
    platform: (text(row.platform) ?? "newsletter") as CreatorLead["platform"],
    profileUrl: text(row.profile_url) ?? "",
    bioSnippet: text(row.bio_snippet) ?? "",
    niche: text(row.niche) ?? "",
    followerHint: text(row.follower_hint),
    followerCount: numberOrNull(row.follower_count),
    fitScore: Number(row.fit_score ?? 0) || 0,
    email: text(row.email),
    emailType:
      text(row.email_type) === "role_inbox"
        ? "role_inbox"
        : text(row.email_type) === "direct"
          ? "direct"
          : null,
    mxVerified: row.mx_verified === true,
    website: text(row.website),
    contactSourceUrl: text(row.contact_source_url),
    contactStatus:
      text(row.contact_status) === "verified_email"
        ? "verified_email"
        : text(row.contact_status) === "unverified"
          ? "unverified"
          : "dm_only",
    outreachStatus: (text(row.outreach_status) ?? "found") as CreatorLead["outreachStatus"],
    pitch: pitch ?? null,
    discoveredVia: text(row.discovered_via),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function creatorSeedToRow(userId: string, seed: CreatorSeed): Row {
  return {
    user_id: userId,
    ebook_project_id: seed.projectId,
    name: seed.name,
    handle: seed.handle,
    platform: seed.platform,
    profile_url: seed.profileUrl,
    bio_snippet: seed.bioSnippet,
    niche: seed.niche,
    follower_hint: seed.followerHint,
    follower_count: seed.followerCount,
    fit_score: seed.fitScore,
    email: seed.email,
    email_type: seed.emailType,
    mx_verified: seed.mxVerified,
    website: seed.website,
    contact_source_url: seed.contactSourceUrl,
    contact_status: seed.contactStatus,
    discovered_via: seed.discoveredVia,
  };
}

function creatorPatchToRow(patch: CreatorPatch): Row {
  const row: Row = {};
  if (patch.projectId !== undefined) row.ebook_project_id = patch.projectId;
  if (patch.outreachStatus !== undefined) row.outreach_status = patch.outreachStatus;
  if (patch.pitch !== undefined) row.pitch_json = patch.pitch;
  if (patch.email !== undefined) row.email = patch.email;
  if (patch.emailType !== undefined) row.email_type = patch.emailType;
  if (patch.mxVerified !== undefined) row.mx_verified = patch.mxVerified;
  if (patch.website !== undefined) row.website = patch.website;
  if (patch.contactSourceUrl !== undefined) row.contact_source_url = patch.contactSourceUrl;
  if (patch.contactStatus !== undefined) row.contact_status = patch.contactStatus;
  if (patch.bioSnippet !== undefined) row.bio_snippet = patch.bioSnippet;
  if (patch.followerHint !== undefined) row.follower_hint = patch.followerHint;
  if (patch.followerCount !== undefined) row.follower_count = patch.followerCount;
  return row;
}

function rowToSideHustle(row: Row): SideHustleProject {
  const outreach = row.outreach_copy_json as SideHustleOutreach | null | undefined;
  return {
    id: String(row.id),
    moduleType: (text(row.module_type) ?? "airbnb") as SideHustleModule,
    title: text(row.title) ?? "",
    status: (text(row.status) ?? "draft") as SideHustleProject["status"],
    input: (row.input_json as Record<string, unknown> | null) ?? {},
    output: (row.output_json as Record<string, unknown> | null) ?? null,
    outreachCopy: outreach ?? null,
    whopListingId: text(row.whop_listing_id),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function sideHustleSeedToRow(userId: string, seed: SideHustleSeed): Row {
  return {
    user_id: userId,
    module_type: seed.moduleType,
    title: seed.title,
    status: "draft",
    input_json: seed.input,
    output_json: null,
    outreach_copy_json: null,
    whop_listing_id: null,
  };
}

function sideHustlePatchToRow(patch: SideHustlePatch): Row {
  const row: Row = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.input !== undefined) row.input_json = patch.input;
  if (patch.output !== undefined) row.output_json = patch.output;
  if (patch.outreachCopy !== undefined) row.outreach_copy_json = patch.outreachCopy;
  if (patch.whopListingId !== undefined) row.whop_listing_id = patch.whopListingId;
  return row;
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
  if (patch.research !== undefined) row.research_json = sanitizeResearchPayload(patch.research);
  if (patch.outline !== undefined) row.outline_json = patch.outline;
  if (patch.designTheme !== undefined) row.design_theme = patch.designTheme;
  if (patch.designArchetype !== undefined) row.design_archetype = patch.designArchetype;
  if (patch.designSpec !== undefined) row.design_spec_json = patch.designSpec;
  if (patch.designStatus !== undefined) row.design_status = patch.designStatus;
  if (patch.authorName !== undefined) row.author_name = patch.authorName;
  if (patch.artDirection !== undefined) row.art_direction_json = patch.artDirection;
  if (patch.visualStyle !== undefined) row.visual_style = patch.visualStyle;
  if (patch.coverImageUrl !== undefined) row.cover_image_url = patch.coverImageUrl;
  if (patch.coverImageSource !== undefined) row.cover_image_source = patch.coverImageSource;
  if (patch.coverImagePrompt !== undefined) row.cover_image_prompt = patch.coverImagePrompt;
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
  if (patch.featureImageStyle !== undefined) row.feature_image_style = patch.featureImageStyle;
  if (patch.featureImagePrompt !== undefined) row.feature_image_prompt = patch.featureImagePrompt;
  if (patch.featureImageSource !== undefined) row.feature_image_source = patch.featureImageSource;
  if (patch.heroImageUrl !== undefined) row.hero_image_url = patch.heroImageUrl;
  if (patch.heroImageSource !== undefined) row.hero_image_source = patch.heroImageSource;
  if (patch.chapterVisuals !== undefined) row.chapter_visuals_json = patch.chapterVisuals;
  if (patch.status !== undefined) row.status = patch.status;
  return row;
}

export class SupabaseStore implements WorkspaceStore {
  readonly mode = "supabase" as const;

  constructor(private readonly client: SupabaseClient) {}

  private fail(
    error: SupabaseErrorLike | null,
    table = "unknown",
    operation = "unknown",
    fallbackDetails?: string,
  ): never {
    const failure = new SupabaseStoreError(error, table, operation, fallbackDetails);
    console.error(`[SupabaseStore] ${operation} on ${table} failed`, {
      code: failure.code,
      details: failure.details,
      hint: failure.hint,
      message: failure.message,
    });
    throw failure;
  }

  async listProjects(userId: string): Promise<EbookProject[]> {
    const columns = PROJECT_LIST_COLUMNS.split(",").map((c) => c.trim());
    for (let attempt = 0; attempt <= OPTIONAL_PROJECT_COLUMNS.size; attempt += 1) {
      const { data, error } = await this.client
        .from("ebook_projects")
        .select(columns.join(", "))
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });
      if (!error) {
        return ((data ?? []) as unknown as Row[]).map((row) => rowToProject(row));
      }
      const missingCol = extractMissingSchemaColumn(error);
      if (missingCol && OPTIONAL_PROJECT_COLUMNS.has(missingCol)) {
        const idx = columns.indexOf(missingCol);
        if (idx >= 0) {
          console.warn(
            `[SupabaseStore] Missing optional column "${missingCol}" on ebook_projects (${error.code ?? "schema_mismatch"}). Run 20261206000003_complete_visual_schema_sync.sql in Supabase SQL Editor. Retrying select without "${missingCol}".`,
          );
          columns.splice(idx, 1);
          continue;
        }
      }
      this.fail(error);
    }
    return [];
  }

  async createProject(userId: string, input: CreateProjectInput): Promise<EbookProject> {
    const payload = sanitizeForPostgresJson({
      user_id: userId,
      niche_query: input.nicheQuery?.trim() || null,
    });
    const { data, error } = await this.client
      .from("ebook_projects")
      .insert(payload)
      .select("*")
      .single();
    if (error || !data) this.fail(error, "ebook_projects", "insert");
    return rowToProject(data as Row);
  }

  async getProject(userId: string, id: string): Promise<EbookProject | null> {
    const { data, error } = await this.client
      .from("ebook_projects")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) this.fail(error, "ebook_projects", "select");
    return data ? rowToProject(data as Row) : null;
  }

  async updateProject(userId: string, id: string, patch: ProjectPatch): Promise<EbookProject> {
    const row: Row = sanitizeForPostgresJson({
      ...projectPatchToRow(patch),
      updated_at: new Date().toISOString(),
    });
    for (let attempt = 0; attempt <= OPTIONAL_PROJECT_COLUMNS.size; attempt += 1) {
      assertJsonSerializable(row, "ebook_projects update");
      const serializedBody = JSON.stringify(row);
      if (!serializedBody || serializedBody === "{}") {
        throw new Error("Project update payload must be a non-empty JSON object.");
      }
      const jsonBody = JSON.parse(serializedBody) as Row;
      const bodyDetails =
        `Outgoing PATCH JSON was serialized locally to ${new TextEncoder().encode(serializedBody).length} bytes; ` +
        `fields: ${Object.keys(row).join(", ")}.`;
      const { data, error } = await this.client
        .from("ebook_projects")
        .update(jsonBody)
        .eq("id", id)
        .eq("user_id", userId)
        .select("*")
        .single();
      if (!error && data) {
        return rowToProject(data as Row);
      }
      const missingCol = extractMissingSchemaColumn(error);
      if (missingCol && OPTIONAL_PROJECT_COLUMNS.has(missingCol) && missingCol in row) {
        console.warn(
          `[SupabaseStore] Missing optional column "${missingCol}" on ebook_projects (${error?.code ?? "schema_mismatch"}). Run 20261206000003_complete_visual_schema_sync.sql in Supabase SQL Editor. Skipping "${missingCol}" for this write.`,
        );
        delete row[missingCol];
        continue;
      }
      this.fail(error, "ebook_projects", "update", bodyDetails);
    }
    throw new Error("Project update failed after exhausting optional column fallbacks.");
  }

  async deleteProject(userId: string, id: string): Promise<boolean> {
    const existing = await this.getProject(userId, id);
    if (!existing) return false;

    const { error: leadsError } = await this.client
      .from("creator_leads")
      .update({ ebook_project_id: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("ebook_project_id", id);
    if (leadsError) this.fail(leadsError);

    for (const [table, userScoped] of [
      ["whop_listings", true],
      ["launch_kits", true],
      ["creator_voice_profiles", true],
      ["ebook_chapters", false],
    ] as const) {
      const query = this.client.from(table).delete().eq("project_id", id);
      const { error: childError } = userScoped ? await query.eq("user_id", userId) : await query;
      if (childError) this.fail(childError);
    }

    const { data, error } = await this.client
      .from("ebook_projects")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .select("id");
    if (error) this.fail(error, "ebook_projects", "delete");
    return Array.isArray(data) && data.length > 0;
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
    const rows = sanitizeForPostgresJson(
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
    );
    const { data, error } = await this.client
      .from("ebook_chapters")
      .insert(rows)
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
    const row: Row = sanitizeForPostgresJson({
      ...chapterPatchToRow(patch),
      updated_at: new Date().toISOString(),
    });
    for (let attempt = 0; attempt <= OPTIONAL_CHAPTER_COLUMNS.size; attempt += 1) {
      const { data, error } = await this.client
        .from("ebook_chapters")
        .update(row)
        .eq("project_id", projectId)
        .eq("chapter_index", chapterIndex)
        .select("*")
        .single();
      if (!error && data) {
        return rowToChapter(data as Row);
      }
      const missingCol = extractMissingSchemaColumn(error);
      if (missingCol && OPTIONAL_CHAPTER_COLUMNS.has(missingCol) && missingCol in row) {
        console.warn(
          `[SupabaseStore] Missing optional column "${missingCol}" on ebook_chapters (${error?.code ?? "schema_mismatch"}). Run 20261206000003_complete_visual_schema_sync.sql in Supabase SQL Editor. Skipping "${missingCol}" for this write.`,
        );
        delete row[missingCol];
        continue;
      }
      this.fail(error);
    }
    throw new Error("Chapter update failed after exhausting optional column fallbacks.");
  }

  async listProviderKeys(userId: string): Promise<ProviderKeyRow[]> {
    const { data, error } = await this.client
      .from("workspace_provider_keys")
      .select("*")
      .eq("user_id", userId)
      .order("provider", { ascending: true });
    if (error) this.fail(error, "workspace_provider_keys", "select");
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
    const { error } = await this.client.from("ai_execution_logs").insert(
      sanitizeForPostgresJson({
        user_id: userId,
        project_id: entry.projectId ?? null,
        provider: entry.provider,
        model: entry.model,
        seat: entry.seat,
        task_name: entry.taskName,
        latency_ms: Math.round(entry.latencyMs),
        status: entry.status,
        error_message: entry.errorMessage ?? null,
      }),
    );
    if (error) this.fail(error, "ai_execution_logs", "insert");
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

  async getVoiceProfile(userId: string, projectId: string): Promise<CreatorVoiceProfile | null> {
    const { data, error } = await this.client
      .from("creator_voice_profiles")
      .select("*")
      .eq("user_id", userId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToVoiceProfile(data as Row) : null;
  }

  async saveVoiceProfile(
    userId: string,
    profile: CreatorVoiceProfile,
  ): Promise<CreatorVoiceProfile> {
    const { data, error } = await this.client
      .from("creator_voice_profiles")
      .upsert(
        sanitizeForPostgresJson({
          user_id: userId,
          project_id: profile.projectId,
          handle: profile.handle,
          name: profile.name,
          niche: profile.niche,
          audience_notes: profile.audienceNotes,
          tone_traits: profile.toneTraits,
          cadence: profile.cadence,
          vocabulary: profile.vocabulary,
          signature_phrases: profile.signaturePhrases,
          hooks: profile.hooks,
          audience_framing: profile.audienceFraming,
          do_not_use: profile.doNotUse,
          adapted_chapters: profile.adaptedChapters,
          sample_count: profile.sampleCount,
          provider: profile.provider,
          model: profile.model,
          updated_at: new Date().toISOString(),
        }),
        { onConflict: "user_id,project_id" },
      )
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToVoiceProfile(data as Row);
  }

  async getLaunchKit(userId: string, projectId: string): Promise<LaunchKit | null> {
    const { data, error } = await this.client
      .from("launch_kits")
      .select("*")
      .eq("user_id", userId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToLaunchKit(data as Row) : null;
  }

  async saveLaunchKit(userId: string, kit: LaunchKit): Promise<LaunchKit> {
    const { data, error } = await this.client
      .from("launch_kits")
      .upsert(
        sanitizeForPostgresJson({
          user_id: userId,
          project_id: kit.projectId,
          voice_handle: kit.voiceHandle,
          days: kit.days,
          pitches: kit.pitches,
          assets: kit.assets,
          provider: kit.provider,
          model: kit.model,
          updated_at: new Date().toISOString(),
        }),
        { onConflict: "user_id,project_id" },
      )
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToLaunchKit(data as Row);
  }

  async listWhopListings(userId: string): Promise<WhopListing[]> {
    const { data, error } = await this.client
      .from("whop_listings")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToWhopListing(row as Row));
  }

  async getWhopListing(userId: string, projectId: string): Promise<WhopListing | null> {
    const { data, error } = await this.client
      .from("whop_listings")
      .select("*")
      .eq("user_id", userId)
      .eq("project_id", projectId)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToWhopListing(data as Row) : null;
  }

  async saveWhopListing(userId: string, listing: WhopListing): Promise<WhopListing> {
    const { data, error } = await this.client
      .from("whop_listings")
      .upsert(
        sanitizeForPostgresJson({
          user_id: userId,
          project_id: listing.projectId,
          title: listing.title,
          description: listing.description,
          access_note: listing.accessNote,
          price: listing.price,
          currency: listing.currency,
          mode: listing.mode,
          status: listing.status,
          whop_product_id: listing.whopProductId,
          store_url: listing.storeUrl,
          checkout_url: listing.checkoutUrl,
          sales_count: listing.salesCount,
          revenue: listing.revenue,
          note: listing.note,
          updated_at: new Date().toISOString(),
        }),
        { onConflict: "user_id,project_id" },
      )
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToWhopListing(data as Row);
  }

  async listCreators(userId: string): Promise<CreatorLead[]> {
    const { data, error } = await this.client
      .from("creator_leads")
      .select("*")
      .eq("user_id", userId)
      .order("fit_score", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToCreator(row as Row));
  }

  async upsertCreators(userId: string, seeds: CreatorSeed[]): Promise<CreatorLead[]> {
    if (seeds.length === 0) return [];
    const existing = await this.listCreators(userId);
    const byUrl = new Map(existing.map((lead) => [lead.profileUrl, lead]));
    const rows = seeds.map((seed) => {
      const current = byUrl.get(seed.profileUrl);
      return {
        ...creatorSeedToRow(userId, seed),
        outreach_status: current?.outreachStatus ?? "found",
        pitch_json: current?.pitch ?? null,
        email: seed.email ?? current?.email ?? null,
        email_type: seed.email ? seed.emailType : current?.emailType ?? null,
        mx_verified: seed.email ? seed.mxVerified : current?.mxVerified ?? false,
        website: seed.website ?? current?.website ?? null,
        contact_source_url: seed.contactSourceUrl ?? current?.contactSourceUrl ?? null,
        contact_status: seed.email ? seed.contactStatus : current?.contactStatus ?? "dm_only",
        ebook_project_id: seed.projectId ?? current?.projectId ?? null,
        follower_hint: seed.followerHint ?? current?.followerHint ?? null,
        follower_count: seed.followerCount ?? current?.followerCount ?? null,
      };
    });

    const { data, error } = await this.client
      .from("creator_leads")
      .upsert(sanitizeForPostgresJson(rows), { onConflict: "user_id,profile_url" })
      .select("*");
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToCreator(row as Row));
  }

  async createCreator(userId: string, seed: CreatorSeed): Promise<CreatorLead> {
    const { data, error } = await this.client
      .from("creator_leads")
      .upsert(sanitizeForPostgresJson(creatorSeedToRow(userId, seed)), { onConflict: "user_id,profile_url" })
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToCreator(data as Row);
  }

  async getCreator(userId: string, id: string): Promise<CreatorLead | null> {
    const { data, error } = await this.client
      .from("creator_leads")
      .select("*")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToCreator(data as Row) : null;
  }

  async updateCreator(userId: string, id: string, patch: CreatorPatch): Promise<CreatorLead> {
    const { data, error } = await this.client
      .from("creator_leads")
      .update(sanitizeForPostgresJson({ ...creatorPatchToRow(patch), updated_at: new Date().toISOString() }))
      .eq("user_id", userId)
      .eq("id", id)
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToCreator(data as Row);
  }

  async deleteCreator(userId: string, id: string): Promise<void> {
    const { error } = await this.client
      .from("creator_leads")
      .delete()
      .eq("user_id", userId)
      .eq("id", id);
    if (error) this.fail(error);
  }

  async listSideHustles(
    userId: string,
    moduleType?: SideHustleModule,
  ): Promise<SideHustleProject[]> {
    let query = this.client
      .from("side_hustle_projects")
      .select("*")
      .eq("user_id", userId);
    if (moduleType) query = query.eq("module_type", moduleType);
    const { data, error } = await query.order("updated_at", { ascending: false });
    if (error) this.fail(error);
    return (data ?? []).map((row) => rowToSideHustle(row as Row));
  }

  async getSideHustle(userId: string, id: string): Promise<SideHustleProject | null> {
    const { data, error } = await this.client
      .from("side_hustle_projects")
      .select("*")
      .eq("user_id", userId)
      .eq("id", id)
      .maybeSingle();
    if (error) this.fail(error);
    return data ? rowToSideHustle(data as Row) : null;
  }

  async createSideHustle(userId: string, seed: SideHustleSeed): Promise<SideHustleProject> {
    const { data, error } = await this.client
      .from("side_hustle_projects")
      .insert(sanitizeForPostgresJson(sideHustleSeedToRow(userId, seed)))
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToSideHustle(data as Row);
  }

  async updateSideHustle(
    userId: string,
    id: string,
    patch: SideHustlePatch,
  ): Promise<SideHustleProject> {
    const { data, error } = await this.client
      .from("side_hustle_projects")
      .update(sanitizeForPostgresJson({ ...sideHustlePatchToRow(patch), updated_at: new Date().toISOString() }))
      .eq("user_id", userId)
      .eq("id", id)
      .select("*")
      .single();
    if (error || !data) this.fail(error);
    return rowToSideHustle(data as Row);
  }

  async deleteSideHustle(userId: string, id: string): Promise<boolean> {
    const existing = await this.getSideHustle(userId, id);
    if (!existing) return false;

    if (existing.whopListingId) {
      const { error: whopError } = await this.client
        .from("whop_listings")
        .delete()
        .eq("user_id", userId)
        .eq("whop_product_id", existing.whopListingId);
      if (whopError) this.fail(whopError);
    }

    const { data, error } = await this.client
      .from("side_hustle_projects")
      .delete()
      .eq("user_id", userId)
      .eq("id", id)
      .select("id");
    if (error) this.fail(error);
    return Array.isArray(data) && data.length > 0;
  }

  async duplicateProject(userId: string, id: string): Promise<EbookProject> {
    const source = await this.getProject(userId, id);
    if (!source) throw new Error("Project not found.");
    const now = new Date().toISOString();
    const payload = sanitizeForPostgresJson({
      user_id: userId,
      status: source.status,
      niche_query: source.nicheQuery,
      selected_topic: source.selectedTopic,
      target_buyer: source.targetBuyer,
      core_promise: source.corePromise,
      before_state: source.beforeState,
      after_state: source.afterState,
      research_json: source.research,
      outline_json: source.outline,
      design_theme: source.designTheme,
      design_archetype: source.designArchetype,
      design_spec_json: source.designSpec,
      design_status: source.designStatus,
      author_name: source.authorName,
      art_direction_json: source.artDirection,
      visual_style: source.visualStyle,
      cover_image_source: source.coverImageSource,
      word_count: source.wordCount,
      created_at: now,
      updated_at: now,
    });
    const { data, error } = await this.client
      .from("ebook_projects")
      .insert(payload)
      .select("*")
      .single();
    if (error || !data) this.fail(error, "ebook_projects", "insert");
    const copy = rowToProject(data as Row);
    // copy chapters
    const chapters = await this.listChapters(userId, id);
    if (chapters.length > 0) {
      const rows = sanitizeForPostgresJson(
        chapters.map((ch) => ({
          project_id: copy.id,
          chapter_index: ch.chapterIndex,
          title: ch.title,
          summary: ch.summary,
          content_markdown: ch.contentMarkdown,
          key_takeaways: ch.keyTakeaways,
          action_checklist: ch.actionChecklist,
          citations: ch.citations,
          visual_svg: ch.visualSvg,
          feature_image_url: ch.featureImageUrl,
          feature_caption: ch.featureCaption,
          feature_image_style: ch.featureImageStyle,
          feature_image_prompt: ch.featureImagePrompt,
          feature_image_source: ch.featureImageSource,
          hero_image_url: ch.heroImageUrl,
          hero_image_source: ch.heroImageSource,
          chapter_visuals_json: ch.chapterVisuals,
          status: ch.status,
          updated_at: now,
        })),
      );
      const { error: chErr } = await this.client.from("ebook_chapters").insert(rows);
      if (chErr) this.fail(chErr, "ebook_chapters", "insert");
    }
    return copy;
  }

  async addChapter(userId: string, projectId: string, title: string, summary = ""): Promise<EbookChapter> {
    const project = await this.getProject(userId, projectId);
    if (!project) throw new Error("Project not found.");
    const chapters = await this.listChapters(userId, projectId);
    const maxIndex = chapters.reduce((m, c) => Math.max(m, c.chapterIndex), 0);
    const now = new Date().toISOString();
    const { data, error } = await this.client
      .from("ebook_chapters")
      .insert(
        sanitizeForPostgresJson({
          project_id: projectId,
          chapter_index: maxIndex + 1,
          title: title.trim().slice(0, 140) || `Chapter ${maxIndex + 1}`,
          summary: summary.trim().slice(0, 320),
          content_markdown: "",
          key_takeaways: [],
          action_checklist: [],
          citations: [],
          status: "pending",
          updated_at: now,
        }),
      )
      .select("*")
      .single();
    if (error || !data) this.fail(error, "ebook_chapters", "insert");
    return rowToChapter(data as Row);
  }

  async deleteChapter(userId: string, projectId: string, chapterIndex: number): Promise<boolean> {
    const project = await this.getProject(userId, projectId);
    if (!project) throw new Error("Project not found.");
    const { data, error } = await this.client
      .from("ebook_chapters")
      .delete()
      .eq("project_id", projectId)
      .eq("chapter_index", chapterIndex)
      .select("id");
    if (error) this.fail(error, "ebook_chapters", "delete");
    return Array.isArray(data) && data.length > 0;
  }

  async moveChapter(
    userId: string,
    projectId: string,
    chapterIndex: number,
    direction: "up" | "down",
  ): Promise<EbookChapter[]> {
    const project = await this.getProject(userId, projectId);
    if (!project) throw new Error("Project not found.");
    const chapters = await this.listChapters(userId, projectId);
    const pos = chapters.findIndex((c) => c.chapterIndex === chapterIndex);
    if (pos < 0) throw new Error("Chapter not found.");
    const targetPos = direction === "up" ? pos - 1 : pos + 1;
    if (targetPos < 0 || targetPos >= chapters.length) return chapters;
    const reordered = [...chapters];
    [reordered[pos], reordered[targetPos]] = [reordered[targetPos], reordered[pos]];
    for (let i = 0; i < reordered.length; i++) {
      const ch = reordered[i];
      const { error } = await this.client
        .from("ebook_chapters")
        .update({ chapter_index: i + 1, updated_at: new Date().toISOString() })
        .eq("project_id", projectId)
        .eq("id", ch.id);
      if (error) this.fail(error, "ebook_chapters", "update");
    }
    return this.listChapters(userId, projectId);
  }
}
