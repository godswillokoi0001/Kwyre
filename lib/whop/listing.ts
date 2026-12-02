import type { EbookOutline, EbookProject, WhopListing, WhopListingStatus } from "@/lib/types";
import { truncate } from "@/lib/text";

export const WHOP_API_BASE = "https://api.whop.com/api/v1";
export const DEFAULT_CURRENCY = "usd";

export interface WhopProductDraft {
  title: string;
  description: string;
  accessNote: string;
  price: number;
  currency: string;
}

export interface ListingCopyOverrides {
  title?: string | null;
  description?: string | null;
  accessNote?: string | null;
}

export interface WhopPublishSuccess {
  ok: true;
  productId: string;
  storeUrl: string | null;
  checkoutUrl: string | null;
  note: string;
}

export interface WhopPublishFailure {
  ok: false;
  error: string;
}

export type WhopPublishResult = WhopPublishSuccess | WhopPublishFailure;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function httpUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function errorMessage(parsed: unknown, raw: string, status: number): string {
  const body = asRecord(parsed);
  const error = body.error;
  if (typeof error === "string" && error) return error;
  const errorRecord = asRecord(error);
  if (typeof errorRecord.message === "string" && errorRecord.message) return errorRecord.message;
  if (typeof body.message === "string" && body.message) return body.message;
  const cleaned = sanitizePlain(raw);
  return cleaned || `Whop returned HTTP ${status}.`;
}

function sanitizePlain(value: string): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
}

async function whopRequest(
  path: string,
  input: { apiKey: string; method?: string; body?: unknown; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<{ ok: boolean; status: number; parsed: Record<string, unknown> | null; raw: string }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 9_000);
  try {
    const res = await fetchImpl(`${WHOP_API_BASE}${path}`, {
      method: input.method ?? "GET",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        Accept: "application/json",
        ...(input.body ? { "Content-Type": "application/json" } : {}),
      },
      body: input.body ? JSON.stringify(input.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
    const raw = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }
    return { ok: res.ok, status: res.status, parsed, raw };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "Whop did not respond in time."
        : error instanceof Error
          ? error.message
          : String(error);
    return { ok: false, status: 0, parsed: null, raw: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Publishes (or updates) one product on Whop. Never invents a URL: store and
 * checkout links come only from the API response.
 */
export async function publishWhopProduct(input: {
  apiKey: string;
  draft: WhopProductDraft;
  existingProductId?: string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<WhopPublishResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) return { ok: false, error: "No Whop API key is configured." };

  const account = await whopRequest("/accounts/me", {
    apiKey,
    timeoutMs: input.timeoutMs,
    fetchImpl: input.fetchImpl,
  });
  if (!account.ok) {
    return {
      ok: false,
      error: `Whop rejected the API key (${account.status}): ${errorMessage(account.parsed, account.raw, account.status)}`,
    };
  }

  const accountRecord = asRecord(account.parsed);
  const accountId = text(accountRecord.id);
  const accountRoute = text(accountRecord.route);

  const description = input.draft.accessNote.trim()
    ? `${input.draft.description}\n\nAccess: ${input.draft.accessNote.trim()}`
    : input.draft.description;

  const payload: Record<string, unknown> = {
    title: truncate(input.draft.title, 80),
    description,
    visibility: "visible",
  };
  if (accountId) payload.account_id = accountId;

  const existing = (input.existingProductId ?? "").trim();
  const saved = await whopRequest(existing ? `/products/${encodeURIComponent(existing)}` : "/products", {
    apiKey,
    method: existing ? "PATCH" : "POST",
    body: payload,
    timeoutMs: input.timeoutMs,
    fetchImpl: input.fetchImpl,
  });
  if (!saved.ok) {
    return {
      ok: false,
      error: `Whop could not save the product (${saved.status}): ${errorMessage(saved.parsed, saved.raw, saved.status)}`,
    };
  }

  const product = asRecord(saved.parsed);
  const productId = text(product.id) ?? existing ?? null;
  const variant = asRecord(product.default_variant);
  const checkoutUrl =
    httpUrl(variant.purchase_url) ?? httpUrl(product.checkout_url) ?? httpUrl(product.purchase_url);

  const productRoute = text(product.route);
  const storeUrl =
    httpUrl(product.store_url) ??
    (accountRoute
      ? httpUrl(`https://whop.com/${accountRoute.replace(/^\/+/, "")}`)
      : productRoute
        ? httpUrl(`https://whop.com/${productRoute.replace(/^\/+/, "")}`)
        : null);

  const notes = ["Product saved on Whop."];
  if (input.draft.price > 0) {
    notes.push(
      `Confirm the ${input.draft.price} ${input.draft.currency.toUpperCase()} price on the product's variant in your Whop dashboard.`,
    );
  }
  if (checkoutUrl) notes.push("Checkout link came back from Whop.");

  return {
    ok: true,
    productId: productId ?? "",
    storeUrl,
    checkoutUrl,
    note: notes.join(" "),
  };
}

export interface WhopSalesResult {
  ok: boolean;
  sales: number | null;
  revenue: number | null;
  currency: string;
  error: string | null;
}

function sumRevenue(payments: Record<string, unknown>[]): { sales: number; revenue: number | null } {
  let sales = 0;
  let revenue = 0;
  let hasAmount = false;
  for (const payment of payments) {
    const status = text(payment.status) ?? text(payment.substatus);
    const isPaid = !status || /paid|succeeded|completed/i.test(status);
    if (!isPaid) continue;
    sales += 1;
    const amount = [payment.total, payment.amount, payment.amount_after_fees, payment.subtotal]
      .map((value) => (typeof value === "number" ? value : Number(value)))
      .find((value) => Number.isFinite(value) && value > 0);
    if (typeof amount === "number" && Number.isFinite(amount)) {
      revenue += amount;
      hasAmount = true;
    }
  }
  return { sales, revenue: hasAmount ? Math.round(revenue * 100) / 100 : null };
}

/** Reads real payments for the authenticated account. Returns nulls when the
 * response has no usable totals, so the UI never shows a made-up number. */
export async function fetchWhopSales(input: {
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<WhopSalesResult> {
  const apiKey = (input.apiKey ?? "").trim();
  if (!apiKey) {
    return { ok: false, sales: null, revenue: null, currency: DEFAULT_CURRENCY, error: "No Whop API key is configured." };
  }

  const payments = await whopRequest("/payments", {
    apiKey,
    timeoutMs: input.timeoutMs,
    fetchImpl: input.fetchImpl,
  });
  if (!payments.ok) {
    return {
      ok: false,
      sales: null,
      revenue: null,
      currency: DEFAULT_CURRENCY,
      error: `Whop sales could not be read (${payments.status}): ${errorMessage(payments.parsed, payments.raw, payments.status)}`,
    };
  }

  const parsed = asRecord(payments.parsed);
  const rows = Array.isArray(parsed.data)
    ? (parsed.data as Record<string, unknown>[])
    : Array.isArray(payments.parsed)
      ? (payments.parsed as unknown as Record<string, unknown>[])
      : [];
  const { sales, revenue } = sumRevenue(rows);
  const currency = text(rows[0]?.currency)?.toLowerCase() ?? DEFAULT_CURRENCY;

  return {
    ok: true,
    sales,
    revenue,
    currency,
    error: rows.length === 0 ? "No Whop payments yet." : null,
  };
}

export function clampPrice(value: unknown, fallback = 19): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(999, Math.max(1, Math.round(num * 100) / 100));
}

export function normalizeCurrency(value: unknown): string {
  const clean = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[a-z]{3}$/.test(clean) ? clean : DEFAULT_CURRENCY;
}

/** Builds the listing copy from the project. Contains no invented claims. */
export function buildListingDraft(
  project: EbookProject,
  outline: EbookOutline | null,
  price: unknown,
  currency: unknown,
  overrides: ListingCopyOverrides = {},
): WhopProductDraft {
  const title = truncate(
    overrides.title?.trim() ||
      outline?.title ||
      project.outline?.title ||
      project.selectedTopic ||
      "Untitled guide",
    80,
  );
  const promise =
    project.corePromise ||
    outline?.core_promise ||
    project.research?.ideas[0]?.core_promise ||
    "";
  const buyer = project.targetBuyer || outline?.target_buyer || "";
  const chapterList = (outline ?? project.outline)?.chapters ?? [];

  const lines = [
    promise || title,
    buyer ? `Written for: ${buyer}.` : "",
    `Inside: ${chapterList.length} chapters, each with a concrete action checklist.`,
    chapterList.length > 0
      ? chapterList
          .slice(0, 10)
          .map((chapter) => `${chapter.index}. ${chapter.title}`)
          .join("\n")
      : "",
    "Instant digital download. No inflated claims, no invented results.",
  ].filter(Boolean);

  return {
    title,
    description: truncate(overrides.description?.trim() || lines.join("\n\n"), 4_000),
    accessNote: truncate(
      overrides.accessNote?.trim() ||
        "Instant digital download (PDF) plus the printable tracker and checklists.",
      240,
    ),
    price: clampPrice(price),
    currency: normalizeCurrency(currency),
  };
}

export interface StageListingInput {
  projectId: string;
  draft: WhopProductDraft;
  mode: "preview" | "live";
  status: WhopListingStatus;
  existing: WhopListing | null;
  note: string | null;
  whopProductId?: string | null;
  storeUrl?: string | null;
  checkoutUrl?: string | null;
  now?: string;
}

/** Builds a listing row for either a staged preview or a live publish. */
export function stageListing(input: StageListingInput): WhopListing {
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.existing?.id || crypto.randomUUID(),
    projectId: input.projectId,
    title: input.draft.title,
    description: input.draft.description,
    accessNote: input.draft.accessNote,
    price: input.draft.price,
    currency: input.draft.currency,
    mode: input.mode,
    status: input.status,
    whopProductId: input.whopProductId ?? input.existing?.whopProductId ?? null,
    storeUrl: input.storeUrl ?? input.existing?.storeUrl ?? null,
    checkoutUrl: input.checkoutUrl ?? input.existing?.checkoutUrl ?? null,
    salesCount: input.existing?.salesCount ?? 0,
    revenue: input.existing?.revenue ?? null,
    note: input.note,
    createdAt: input.existing?.createdAt || now,
    updatedAt: now,
  };
}
