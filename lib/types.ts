// Shared domain types for the Digital Product Suite.

export type EbookStatus =
  | "researching"
  | "planned"
  | "writing"
  | "designed"
  | "ready";

export type ThemeId = "editorial_serif" | "modern_minimal" | "bold_playbook";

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

export type ProviderId = AiProviderId | SearchProviderId | "apify" | "whop";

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
  coverImageUrl: string | null;
  pdfStoragePath: string | null;
  pdfPublicUrl: string | null;
  wordCount: number;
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
