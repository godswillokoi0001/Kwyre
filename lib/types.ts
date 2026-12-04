// Shared domain types for the Digital Product Suite.

export type EbookStatus =
  | "researching"
  | "planned"
  | "writing"
  | "designed"
  | "ready";

export type ThemeId = "editorial_serif" | "modern_minimal" | "bold_playbook";

export type EditorialArchetypeId =
  | "glossy_magazine"
  | "modern_playbook"
  | "editorial_monograph"
  | "bold_bestseller"
  | "visual_zine";

export type DesignStatus = "idle" | "designing" | "ready" | "error";

/**
 * Six architecturally distinct publication blueprints. They are creative
 * direction only: the persisted Supabase columns still store the legacy
 * `design_archetype` value that each blueprint maps onto.
 */
export type PublicationBlueprintId =
  | "monocle_magazine"
  | "stripe_monograph"
  | "atelier_wellness"
  | "bold_playbook"
  | "modern_zine"
  | "executive_dossier";

/** Numbers exactly what enters a rendering pass; every module is not required. */
export interface DesignSpec {
  archetype: EditorialArchetypeId;
  blueprint: PublicationBlueprintId;
  eyebrow: string;
  palette: ArtPalette;
  displayFont: string;
  bodyFont: string;
  seed: number;
  note: string;
  visualStyleBible: string;
}

export type VisualStyleId = "editorial_illustration" | "editorial_photo" | "minimal_object";

export type VisualAssetSource =
  | "flux"
  | "pollinations"
  | "pixabay"
  | "unsplash"
  | "upload"
  | "typographic";

export type ArtTopic = "food" | "finance" | "fitness" | "wellness" | "creator" | "general";

export interface ArtPalette {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  rule: string;
  soft: string;
}

export interface ArtDirection {
  mode: "auto" | "preset";
  presetId: string;
  topic: ArtTopic;
  palette: ArtPalette;
  displayFont: string;
  bodyFont: string;
  displayStack: string;
  bodyStack: string;
  googleFontsUrl: string;
  seed: number;
  note: string;
  /** Publication blueprint locked for the whole book, when known. */
  blueprint?: PublicationBlueprintId | null;
  /** One cohesive FLUX art direction inherited by every generated image. */
  visualStyleBible?: string | null;
}

export interface ArtDirectionInput {
  mode: "auto" | "preset";
  seed?: number;
  presetId?: string;
}

export type ChapterStatus = "pending" | "writing" | "done";

export type AiProviderId =
  | "google"
  | "groq"
  | "cerebras"
  | "nvidia"
  | "openrouter"
  | "cloudflare";

export type SearchProviderId =
  | "tavily"
  | "exa"
  | "serper"
  | "firecrawl";

export type ProviderId =
  | AiProviderId
  | SearchProviderId
  | "apify"
  | "whop"
  | "youtube"
  | "pollinations"
  | "pixabay"
  | "unsplash";

export interface Citation {
  label: string;
  url: string;
}

export interface BuyerQuote {
  quote: string;
  source_url: string;
  platform: string;
}

export interface PaidProduct {
  title: string;
  price_hint: string;
  platform: string;
  url: string;
}

export interface VerifiedSource {
  title: string;
  url: string;
  summary: string;
}

export interface ResearchIdea {
  id: string;
  topic: string;
  demand_score: number;
  competition_score: number;
  blue_ocean_score?: number;
  saturated?: boolean;
  market_gap?: string;
  starter_title?: string;
  starter_subtitle?: string;
  opportunity_verdict: string;
  target_buyer: string;
  core_pain: string;
  core_promise: string;
  before_state: string;
  after_state: string;
  real_buyer_quotes: BuyerQuote[];
  existing_paid_products: PaidProduct[];
  verified_sources: VerifiedSource[];
}

export interface ResearchMeta {
  seed: string;
  generated_at: string;
  evidence_count: number;
  queries_run: number;
  providers_used: string[];
  synthesis: "ai" | "evidence";
  notes?: string[];
}

export interface ResearchPayload {
  ideas: ResearchIdea[];
  meta: ResearchMeta;
}

export interface OutlineChapter {
  index: number;
  title: string;
  summary: string;
  key_takeaways: string[];
  action_checklist: string[];
}

export interface EbookOutline {
  title: string;
  subtitle: string;
  target_buyer: string;
  core_promise: string;
  chapters: OutlineChapter[];
  bonus?: string;
}

export interface ChapterVisualItem {
  id: string;
  afterHeadingIndex: number;
  source: VisualAssetSource;
  kind: "ai_illustration" | "real_photo";
  dataUrl: string;
  caption: string;
  attribution?: string | null;
}

export interface EbookChapter {
  id: string;
  projectId: string;
  chapterIndex: number;
  title: string;
  summary: string;
  contentMarkdown: string;
  keyTakeaways: string[];
  actionChecklist: string[];
  citations: Citation[];
  visualSvg: string | null;
  featureImageUrl: string | null;
  featureCaption: string | null;
  featureImageStyle: VisualStyleId | null;
  featureImagePrompt: string | null;
  featureImageSource: VisualAssetSource | null;
  heroImageUrl?: string | null;
  heroImageSource?: VisualAssetSource | null;
  chapterVisuals?: ChapterVisualItem[];
  status: ChapterStatus;
  updatedAt: string;
}

export interface EbookProject {
  id: string;
  userId: string;
  status: EbookStatus;
  nicheQuery: string | null;
  selectedTopic: string | null;
  targetBuyer: string | null;
  corePromise: string | null;
  beforeState: string | null;
  afterState: string | null;
  research: ResearchPayload | null;
  outline: EbookOutline | null;
  designTheme: ThemeId;
  designArchetype?: EditorialArchetypeId | null;
  designSpec?: DesignSpec | null;
  designStatus?: DesignStatus;
  authorName?: string | null;
  artDirection: ArtDirection | null;
  visualStyle: VisualStyleId;
  coverImageUrl: string | null;
  coverImageSource: VisualAssetSource | null;
  coverImagePrompt?: string | null;
  pdfStoragePath: string | null;
  pdfPublicUrl: string | null;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorVoiceProfile {
  id: string;
  projectId: string;
  handle: string;
  name: string;
  niche: string;
  audienceNotes: string;
  toneTraits: string[];
  cadence: string;
  vocabulary: string[];
  signaturePhrases: string[];
  hooks: string[];
  audienceFraming: string;
  doNotUse: string[];
  adaptedChapters: number[];
  sampleCount: number;
  provider: string | null;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LaunchDayPlan {
  day: number;
  objective: string;
  channel: string;
  angle: string;
  asset: string;
}

export interface LaunchPitch {
  subject: string;
  body: string;
  followUpSubject: string;
  followUpBody: string;
}

export interface LaunchReel {
  title: string;
  script: string;
}

export interface LaunchFaq {
  question: string;
  answer: string;
}

export interface LaunchAssets {
  reels: LaunchReel[];
  captions: string[];
  emailNotes: string[];
  storyPrompts: string[];
  faqs: LaunchFaq[];
  disclosure: string;
}

export interface LaunchKit {
  id: string;
  projectId: string;
  voiceHandle: string;
  days: LaunchDayPlan[];
  pitches: LaunchPitch[];
  assets: LaunchAssets;
  provider: string | null;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WhopListingMode = "preview" | "live";
export type WhopListingStatus = "preview" | "published" | "needs_attention";

export interface WhopListing {
  id: string;
  projectId: string;
  title: string;
  description: string;
  accessNote: string;
  price: number;
  currency: string;
  mode: WhopListingMode;
  status: WhopListingStatus;
  whopProductId: string | null;
  storeUrl: string | null;
  checkoutUrl: string | null;
  salesCount: number;
  revenue: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhopOverview {
  connected: boolean;
  mode: WhopListingMode;
  listings: WhopListing[];
  totals: {
    listings: number;
    live: number;
    sales: number;
    revenue: number | null;
    currency: string;
  };
  warning: string | null;
}

export type CreatorPlatform = "instagram" | "youtube" | "tiktok" | "newsletter";
export type CreatorContactStatus = "verified_email" | "unverified" | "dm_only";
export type CreatorEmailType = "direct" | "role_inbox";
export type CreatorOutreachStatus = "found" | "pitched" | "replied" | "partnered" | "passed";

export interface CreatorPitch {
  projectId: string;
  emailSubject: string;
  emailBody: string;
  followUpSubject: string;
  followUpBody: string;
  dmMessage: string;
  provider: string;
  model: string;
  generatedAt: string;
}

export const CREATOR_PLATFORMS: { id: CreatorPlatform; label: string }[] = [
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
  { id: "newsletter", label: "Newsletter / Web" },
];

export const CREATOR_OUTREACH_STATUSES: CreatorOutreachStatus[] = [
  "found",
  "pitched",
  "replied",
  "partnered",
  "passed",
];

export function isCreatorPlatform(value: unknown): value is CreatorPlatform {
  return CREATOR_PLATFORMS.some((platform) => platform.id === value);
}

export function isCreatorOutreachStatus(value: unknown): value is CreatorOutreachStatus {
  return typeof value === "string" && (CREATOR_OUTREACH_STATUSES as string[]).includes(value);
}

export interface CreatorLead {
  id: string;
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
  outreachStatus: CreatorOutreachStatus;
  pitch: CreatorPitch | null;
  discoveredVia: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SideHustleModule = "airbnb" | "ads" | "shorts";
export type SideHustleStatus = "draft" | "ready" | "published";

export const SIDE_HUSTLE_MODULES: { id: SideHustleModule; label: string; href: string }[] = [
  { id: "airbnb", label: "Airbnb Photo Enhancer", href: "/side-hustles/airbnb" },
  { id: "ads", label: "Local Ad Remaker", href: "/side-hustles/ads" },
  { id: "shorts", label: "Faceless Shorts", href: "/side-hustles/shorts" },
];

export function isSideHustleModule(value: unknown): value is SideHustleModule {
  return SIDE_HUSTLE_MODULES.some((module) => module.id === value);
}

export interface SideHustleOutreach {
  subject: string;
  body: string;
  dm: string;
  offer: string;
}

export interface SideHustleWhopState {
  mode: "preview" | "live";
  status: "preview" | "published" | "needs_attention";
  price: number;
  currency: string;
  productId: string | null;
  storeUrl: string | null;
  checkoutUrl: string | null;
  note: string | null;
  pushedAt: string | null;
}

export interface SideHustleProject {
  id: string;
  moduleType: SideHustleModule;
  title: string;
  status: SideHustleStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  outreachCopy: SideHustleOutreach | null;
  whopListingId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderKeyRow {
  id: string;
  provider: ProviderId;
  label: string | null;
  apiKeyEncrypted: string;
  accountId: string | null;
  isActive: boolean;
  cooldownUntil: string | null;
  lastTestedAt: string | null;
  lastStatus: string | null;
  createdAt: string;
}

export interface ProviderKeyPublic {
  provider: ProviderId;
  label: string | null;
  maskedKey: string;
  accountId: string | null;
  isActive: boolean;
  cooldownUntil: string | null;
  lastTestedAt: string | null;
  lastStatus: string | null;
  source: "workspace" | "env";
}

export interface ExecutionLog {
  id: string;
  provider: string;
  model: string;
  seat: "fast" | "balanced" | "smart";
  taskName: string;
  latencyMs: number;
  status: "success" | "failed";
  errorMessage: string | null;
  projectId: string | null;
  createdAt: string;
}

export interface ExecutionLogInput {
  provider: string;
  model: string;
  seat: "fast" | "balanced" | "smart";
  taskName: string;
  latencyMs: number;
  status: "success" | "failed";
  errorMessage?: string | null;
  projectId?: string | null;
}

export const THEMES: {
  id: ThemeId;
  label: string;
  blurb: string;
  swatch: [string, string, string];
}[] = [
  {
    id: "editorial_serif",
    label: "Editorial Serif",
    blurb: "Warm cream, serif display headings, cookbook calm.",
    swatch: ["#FAF6EE", "#1E1B16", "#8C5A2B"],
  },
  {
    id: "modern_minimal",
    label: "Modern Minimal",
    blurb: "Swiss grid, high-contrast ink, structured callouts.",
    swatch: ["#FFFFFF", "#111214", "#0F6E4F"],
  },
  {
    id: "bold_playbook",
    label: "Bold Playbook",
    blurb: "Numbered chapters, shaded checklists, tracker grids.",
    swatch: ["#F3F5F2", "#12201A", "#0F6E4F"],
  },
];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export const EDITORIAL_ARCHETYPE_IDS: readonly EditorialArchetypeId[] = [
  "glossy_magazine",
  "modern_playbook",
  "editorial_monograph",
  "bold_bestseller",
  "visual_zine",
];

export const PUBLICATION_BLUEPRINT_IDS: readonly PublicationBlueprintId[] = [
  "monocle_magazine",
  "stripe_monograph",
  "atelier_wellness",
  "bold_playbook",
  "modern_zine",
  "executive_dossier",
];

export function isPublicationBlueprintId(value: unknown): value is PublicationBlueprintId {
  return (
    typeof value === "string" &&
    (PUBLICATION_BLUEPRINT_IDS as readonly string[]).includes(value)
  );
}

export function isEditorialArchetypeId(value: unknown): value is EditorialArchetypeId {
  return (
    typeof value === "string" &&
    (EDITORIAL_ARCHETYPE_IDS as readonly string[]).includes(value)
  );
}

export function isDesignStatus(value: unknown): value is DesignStatus {
  return value === "idle" || value === "designing" || value === "ready" || value === "error";
}
