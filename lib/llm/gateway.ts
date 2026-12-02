import type { AiProviderId, ExecutionLogInput } from "@/lib/types";
import { detectSafetyRefusal } from "@/lib/ebooks/topicGuard";
import { estimateTokens } from "@/lib/text";
import { callProvider } from "./adapters";
import {
  classifyFailure,
  GatewayProviderError,
  GatewayRefusalError,
  GatewayUnavailableError,
  type FailureClassification,
} from "./errors";
import { parseJsonLoose } from "./normalize";
import {
  getAiProviderMeta,
  isDiscoveredModelEligible,
  isModelAllowed,
  seatForTask,
  thinkingLevelForTask,
  type ModelSeat,
  type TaskName,
} from "./types";

export { GatewayRefusalError, GatewayUnavailableError } from "./errors";

export const DEFAULT_ATTEMPT_TIMEOUT_MS = 12_000;
export const DEFAULT_MAX_ATTEMPTS = 12;

const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1_000; // 6 hours
const DISCOVERY_TIMEOUT_MS = 3_500;
const QUARANTINE_TTL_MS = 24 * 60 * 60 * 1_000; // 24 hours
const MAX_EXTRA_DISCOVERED_MODELS = 3;

type DiscoveredModelMap = Map<string, string[]>;

interface DiscoveryCacheEntry {
  models: string[];
  expiresAt: number;
}

/** Process-local runtime state. Persisted cooldowns come in on the key records. */
const modelCooldowns = new Map<string, number>();
const keyCooldowns = new Map<string, number>();
const quarantinedModels = new Map<string, number>();
const discoveryCache = new Map<string, DiscoveryCacheEntry>();
const discoveryInFlight = new Map<string, Promise<string[] | null>>();

export function clearGatewayRuntimeState(): void {
  modelCooldowns.clear();
  keyCooldowns.clear();
  quarantinedModels.clear();
  discoveryCache.clear();
  discoveryInFlight.clear();
}

export function getGatewayRuntimeState(): {
  modelCooldowns: Record<string, number>;
  keyCooldowns: Record<string, number>;
  quarantinedModels: string[];
} {
  const now = Date.now();
  const activeQuarantined: string[] = [];
  for (const [sig, until] of quarantinedModels.entries()) {
    if (until > now) activeQuarantined.push(sig);
  }
  return {
    modelCooldowns: Object.fromEntries(modelCooldowns),
    keyCooldowns: Object.fromEntries(keyCooldowns),
    quarantinedModels: activeQuarantined,
  };
}

export interface GatewayKey {
  id: string;
  provider: AiProviderId;
  apiKey: string;
  accountId?: string | null;
  /** Persisted cooldown from workspace_provider_keys. */
  cooldownUntil?: string | null;
}

export interface GatewayCandidate {
  keyId: string;
  provider: AiProviderId;
  model: string;
}

export interface GatewayRequest<T = unknown> {
  taskName: TaskName;
  seat?: ModelSeat;
  system?: string;
  prompt: string;
  json?: boolean;
  maxTokens?: number;
  responseSchema?: Record<string, unknown>;
  thinkingLevel?: "LOW" | "MEDIUM";
  maxJsonProviderAttempts?: number;
  validateJSON?: (value: unknown) => T;
  projectId?: string | null;
  timeoutMs?: number;
}

export interface GatewayAttempt {
  provider: AiProviderId;
  model: string;
  status: "success" | "failed";
  latencyMs: number;
  error?: string;
  kind?: FailureClassification["kind"];
}

export interface GatewayResult {
  text: string;
  finishReason?: string;
  provider: AiProviderId;
  model: string;
  seat: ModelSeat;
  latencyMs: number;
  fallbackHops: number;
  attempts: GatewayAttempt[];
}

export interface GatewayDeps {
  keys: GatewayKey[];
  log?: (entry: ExecutionLogInput) => Promise<void> | void;
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxAttempts?: number;
  attemptTimeoutMs?: number;
  enableLiveDiscovery?: boolean;
}

interface CompleteOptions {
  excludedProviders?: AiProviderId[];
  maxDistinctProviders?: number;
}

const candidateSignature = (keyId: string, model: string) => `${keyId}:${model}`;
const quarantineSignature = (provider: AiProviderId, model: string) => `${provider}:${model}`;
const discoveryKey = (key: GatewayKey) => `${key.provider}:${key.id}`;

function modelCoolingDown(keyId: string, model: string, now: number): boolean {
  const until = modelCooldowns.get(candidateSignature(keyId, model));
  return typeof until === "number" && until > now;
}

function keyCoolingDown(keyId: string, now: number): boolean {
  const until = keyCooldowns.get(keyId);
  return typeof until === "number" && until > now;
}

function isQuarantined(provider: AiProviderId, model: string, now: number): boolean {
  const until = quarantinedModels.get(quarantineSignature(provider, model));
  if (typeof until !== "number") return false;
  if (until <= now) {
    quarantinedModels.delete(quarantineSignature(provider, model));
    return false;
  }
  return true;
}

/** Rank live-discovered models when static seed models are missing or retired. */
function scoreDiscoveredModel(modelId: string, seat: ModelSeat): number {
  const id = modelId.toLowerCase();
  let score = 0;

  if (id === "openrouter/free") return 1_000;
  if (/gpt-oss-120b|nemotron-3\.5-super|deepseek-v4|gemini-3\.8-flash|gemini-4/.test(id)) score += 60;
  if (/qwen[-/]?3\.8|gemma-4-31b|nemotron-3\.5-lightning|minimax-m3|llama-3\.3-70b|llama-4/.test(id)) score += 45;
  if (/120b|72b|70b|32b|31b|27b/.test(id)) score += seat === "fast" ? 10 : 30;
  if (/lite|mini|20b|8b|fast|lightning/.test(id)) score += seat === "fast" ? 40 : 5;
  if (/preview|exp|experimental/.test(id)) score -= 10;

  return score;
}

async function fetchLiveModelsForKey(
  key: GatewayKey,
  fetchImpl: typeof fetch,
  now: number,
): Promise<string[] | null> {
  const meta = getAiProviderMeta(key.provider);
  if (!meta.modelsPath || !key.apiKey.trim()) return null;

  const cacheId = discoveryKey(key);
  const cached = discoveryCache.get(cacheId);
  if (cached && cached.expiresAt > now) {
    return cached.models;
  }

  const existing = discoveryInFlight.get(cacheId);
  if (existing) return existing;

  const task = (async (): Promise<string[] | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);

    try {
      const url = `${meta.baseUrl.replace(/\/$/, "")}${meta.modelsPath}`;
      const headers: Record<string, string> = { Accept: "application/json" };

      if (key.provider === "google") {
        headers["x-goog-api-key"] = key.apiKey.trim();
      } else {
        headers.Authorization = `Bearer ${key.apiKey.trim()}`;
      }

      const res = await fetchImpl(url, {
        method: "GET",
        headers,
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const payload = (await res.json()) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };

      const rawIds: string[] = [];

      if (key.provider === "google" && Array.isArray(payload.models)) {
        for (const item of payload.models) {
          if (!item.name) continue;
          if (
            Array.isArray(item.supportedGenerationMethods) &&
            !item.supportedGenerationMethods.includes("generateContent")
          ) {
            continue;
          }
          rawIds.push(item.name.replace(/^models\//, "").trim());
        }
      } else if (Array.isArray(payload.data)) {
        for (const item of payload.data) {
          if (typeof item.id === "string" && item.id.trim()) {
            rawIds.push(item.id.trim());
          }
        }
      }

      const eligible = Array.from(
        new Set(rawIds.filter((id) => isDiscoveredModelEligible(key.provider, id))),
      );

      // Keep OpenRouter's free meta-router available even if omitted from /models.
      if (key.provider === "openrouter" && !eligible.includes("openrouter/free")) {
        eligible.unshift("openrouter/free");
      }

      if (eligible.length === 0) return null;

      discoveryCache.set(cacheId, {
        models: eligible,
        expiresAt: now + DISCOVERY_TTL_MS,
      });
      return eligible;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      discoveryInFlight.delete(cacheId);
    }
  })();

  discoveryInFlight.set(cacheId, task);
  return task;
}

async function resolveDiscoveredModels(
  keys: GatewayKey[],
  fetchImpl: typeof fetch,
  now: number,
): Promise<DiscoveredModelMap> {
  const results: DiscoveredModelMap = new Map();
  const activeKeys = keys.filter((key) => {
    if (!key.apiKey.trim()) return false;
    if (keyCoolingDown(key.id, now)) return false;
    const persistedUntil = key.cooldownUntil ? Date.parse(key.cooldownUntil) : NaN;
    return !(Number.isFinite(persistedUntil) && persistedUntil > now);
  });

  await Promise.all(
    activeKeys.map(async (key) => {
      const models = await fetchLiveModelsForKey(key, fetchImpl, now);
      if (models && models.length > 0) {
        results.set(discoveryKey(key), models);
      }
    }),
  );

  return results;
}

/**
 * Interleaves providers (A,B,C,A,B,C) so one provider's burst cannot consume
 * every attempt while healthy peers sit untried. When live /models discovery
 * is available for a key, retired seed models are dropped automatically and
 * top live eligible models are appended as self-healing backups.
 */
export function buildCandidateOrder(
  keys: GatewayKey[],
  seat: ModelSeat,
  estimatedTokens: number,
  now = Date.now(),
  discoveredModels?: DiscoveredModelMap,
): GatewayCandidate[] {
  const groups = new Map<AiProviderId, GatewayCandidate[]>();
  const seen = new Set<string>();

  for (const key of keys) {
    if (!key.apiKey.trim()) continue;
    if (keyCoolingDown(key.id, now)) continue;
    const persistedUntil = key.cooldownUntil ? Date.parse(key.cooldownUntil) : NaN;
    if (Number.isFinite(persistedUntil) && persistedUntil > now) continue;

    const meta = getAiProviderMeta(key.provider);
    const liveList = discoveredModels?.get(discoveryKey(key)) ?? null;
    const liveSet = liveList ? new Set(liveList) : null;

    const resolvedIds: string[] = [];

    // 1. Curated seed models for this seat — if live discovery succeeded, only keep live ones.
    for (const model of meta.models) {
      if (!model.seats.includes(seat)) continue;
      if (liveSet && !liveSet.has(model.id) && model.id !== "openrouter/free") continue;
      resolvedIds.push(model.id);
    }

    // 2. Self-healing fallback: append top live-discovered models not already in the seed list.
    if (liveList) {
      const extras = liveList
        .filter((id) => !resolvedIds.includes(id))
        .sort((a, b) => scoreDiscoveredModel(b, seat) - scoreDiscoveredModel(a, seat))
        .slice(0, MAX_EXTRA_DISCOVERED_MODELS);
      resolvedIds.push(...extras);
    }

    // 3. Safety net: if live filtering excluded everything, fall back to static seat models.
    if (resolvedIds.length === 0) {
      for (const model of meta.models) {
        if (model.seats.includes(seat)) resolvedIds.push(model.id);
      }
    }

    for (const modelId of resolvedIds) {
      if (!isModelAllowed(key.provider, modelId)) continue;
      if (isQuarantined(key.provider, modelId, now)) continue;
      if (modelCoolingDown(key.id, modelId, now)) continue;

      const signature = `${key.provider}:${modelId}`;
      if (seen.has(signature)) continue;
      seen.add(signature);

      const list = groups.get(key.provider) ?? [];
      list.push({ keyId: key.id, provider: key.provider, model: modelId });
      groups.set(key.provider, list);
    }
  }

  const providerOrder: AiProviderId[] = [
    "google",
    "cerebras",
    "groq",
    "nvidia",
    "openrouter",
    "cloudflare",
  ];
  const groupOrder = [...groups.keys()].sort((a, b) => {
    const adjust = (provider: AiProviderId) =>
      provider === "groq" && estimatedTokens > 2_000 ? 6 : 0;
    return (
      providerOrder.indexOf(a) + adjust(a) - (providerOrder.indexOf(b) + adjust(b))
    );
  });

  const queues = groupOrder.map((provider) => groups.get(provider) ?? []);
  const ordered: GatewayCandidate[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        ordered.push(next);
        added = true;
      }
    }
  }
  return ordered;
}

function applyFailure(
  candidate: GatewayCandidate,
  classification: FailureClassification,
  now: number,
): void {
  if (
    classification.quarantinesModel ||
    classification.status === 404 ||
    classification.status === 410
  ) {
    quarantinedModels.set(
      quarantineSignature(candidate.provider, candidate.model),
      now + QUARANTINE_TTL_MS,
    );
    // Invalidate cached discovery for this key so the next call re-checks live models.
    discoveryCache.delete(`${candidate.provider}:${candidate.keyId}`);
  }
  if (!classification.cooldownMs) return;

  if (classification.kind === "auth" || classification.kind === "quota_exhausted") {
    keyCooldowns.set(candidate.keyId, now + classification.cooldownMs);
    return;
  }
  modelCooldowns.set(
    candidateSignature(candidate.keyId, candidate.model),
    now + classification.cooldownMs,
  );
}

export class GatewayFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewayFormatError";
  }
}

export class LLMGateway {
  private readonly deps: GatewayDeps;

  constructor(deps: GatewayDeps) {
    this.deps = deps;
  }

  get configured(): boolean {
    return this.deps.keys.some((key) => key.apiKey.trim().length > 0);
  }

  async complete(
    request: GatewayRequest,
    options: CompleteOptions = {},
  ): Promise<GatewayResult> {
    const now = this.deps.now ?? (() => Date.now());
    const seat = request.seat ?? seatForTask(request.taskName);
    const estimated = estimateTokens(`${request.system ?? ""}\n${request.prompt}`);
    const excludedProviders = new Set(options.excludedProviders ?? []);
    const activeKeys = this.deps.keys.filter((key) => !excludedProviders.has(key.provider));

    const fetchImpl = this.deps.fetchImpl ?? fetch;
    const discoveredModels =
      this.deps.enableLiveDiscovery === false
        ? undefined
        : await resolveDiscoveredModels(activeKeys, fetchImpl, now());

    const candidates = buildCandidateOrder(
      activeKeys,
      seat,
      estimated,
      now(),
      discoveredModels,
    );
    const maxAttempts = this.deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const maxDistinctProviders = options.maxDistinctProviders ?? Number.POSITIVE_INFINITY;
    const timeoutMs = request.timeoutMs ?? this.deps.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;

    if (candidates.length === 0) {
      throw new GatewayUnavailableError(
        "No free AI engine is available right now. Add at least one free provider key in Settings.",
        [],
      );
    }

    const attempts: GatewayAttempt[] = [];
    const attemptedProviders = new Set<AiProviderId>();
    const startedAt = now();

    for (const candidate of candidates) {
      if (attempts.length >= maxAttempts) break;
      if (
        !attemptedProviders.has(candidate.provider) &&
        attemptedProviders.size >= maxDistinctProviders
      ) {
        break;
      }
      attemptedProviders.add(candidate.provider);
      const key = this.deps.keys.find((item) => item.id === candidate.keyId);
      if (!key) continue;
      const attemptStart = now();

      try {
        const { text, finishReason } = await callProvider({
          provider: candidate.provider,
          model: candidate.model,
          apiKey: key.apiKey,
          accountId: key.accountId,
          system: request.system,
          prompt: request.prompt,
          json: request.json,
          maxTokens: request.maxTokens,
          thinkingLevel: request.thinkingLevel ?? thinkingLevelForTask(request.taskName),
          responseSchema: request.responseSchema,
          timeoutMs,
          fetchImpl: this.deps.fetchImpl,
        });
        if (/^(?:length|max_tokens|max_output_tokens)$/i.test(finishReason ?? "")) {
          throw new GatewayProviderError(
            classifyFailure({
              status: 422,
              message: `${candidate.provider} returned truncated output (finish_reason=${finishReason}).`,
            }),
            text.slice(-150),
          );
        }
        const safetyRefusal = detectSafetyRefusal({ text, finishReason });
        if (safetyRefusal.refused) {
          throw new GatewayProviderError(
            {
              kind: "safety_refusal",
              status: 422,
              cooldownMs: null,
              quarantinesModel: false,
              retryable: true,
              message: `${candidate.provider} refused this prompt (${safetyRefusal.reason})`,
            },
            text.slice(-150),
          );
        }

        const latencyMs = Math.max(0, now() - attemptStart);
        modelCooldowns.delete(candidateSignature(candidate.keyId, candidate.model));
        attempts.push({
          provider: candidate.provider,
          model: candidate.model,
          status: "success",
          latencyMs,
        });
        await this.log({
          provider: candidate.provider,
          model: candidate.model,
          seat,
          taskName: request.taskName,
          latencyMs,
          status: "success",
          projectId: request.projectId ?? null,
        });

        return {
          text,
          finishReason,
          provider: candidate.provider,
          model: candidate.model,
          seat,
          latencyMs: Math.max(0, now() - startedAt),
          fallbackHops: attempts.length - 1,
          attempts,
        };
      } catch (error) {
        const classification =
          error instanceof GatewayProviderError
            ? error.classification
            : classifyFailure({
                status: 0,
                message: error instanceof Error ? error.message : String(error),
              });

        const latencyMs = Math.max(0, now() - attemptStart);
        applyFailure(candidate, classification, now());
        attempts.push({
          provider: candidate.provider,
          model: candidate.model,
          status: "failed",
          latencyMs,
          error: classification.message.slice(0, 240),
          kind: classification.kind,
        });
        await this.log({
          provider: candidate.provider,
          model: candidate.model,
          seat,
          taskName: request.taskName,
          latencyMs,
          status: "failed",
          errorMessage: `${classification.status}: ${classification.message}${
            error instanceof GatewayProviderError && error.outputTail
              ? ` | output tail: ${error.outputTail}`
              : ""
          }`.slice(0, 300),
          projectId: request.projectId ?? null,
        });
      }
    }

    const allRefused =
      attempts.length > 0 && attempts.every((attempt) => attempt.kind === "safety_refusal");
    if (allRefused) {
      throw new GatewayRefusalError(
        "The free AI providers refused this topic phrasing due to content safety filters. Rephrase the topic angle in neutral educational/creator-business terms and retry.",
        attempts.map((attempt) => ({
          provider: attempt.provider,
          model: attempt.model,
          error: attempt.error ?? "",
        })),
      );
    }

    const last = attempts[attempts.length - 1];
    throw new GatewayUnavailableError(
      `Every free AI engine failed for this step.${
        last?.error ? ` Last error: ${last.error}` : ""
      } Add or test another key in Settings, then retry.`,
      attempts.map((attempt) => ({
        provider: attempt.provider,
        model: attempt.model,
        error: attempt.error ?? "",
      })),
    );
  }

  async completeJSON<T>(
    request: GatewayRequest<T>,
  ): Promise<{ data: T; result: GatewayResult }> {
    const maxFormatRetries = Math.min(
      5,
      Math.max(1, Math.floor(request.maxJsonProviderAttempts ?? 3)),
    );
    const badJsonProviders = new Set<AiProviderId>();
    let lastFormatError = "Model output was not valid JSON.";

    while (badJsonProviders.size < maxFormatRetries) {
      // Do NOT cap maxDistinctProviders here: let complete() fail over across
      // all configured providers when hitting 404/410/429 transport errors.
      const result = await this.complete(
        { ...request, json: true },
        { excludedProviders: [...badJsonProviders] },
      );

      try {
        const parsed = parseJsonLoose<unknown>(result.text);
        const data = request.validateJSON
          ? request.validateJSON(parsed)
          : (parsed as T);
        return { data, result };
      } catch (error) {
        lastFormatError = error instanceof Error ? error.message : lastFormatError;
        const tail = result.text.slice(-150).replace(/\s+/g, " ");
        await this.log({
          provider: result.provider,
          model: result.model,
          seat: result.seat,
          taskName: request.taskName,
          latencyMs: result.latencyMs,
          status: "failed",
          errorMessage: `422: Malformed JSON response: ${tail}`.slice(0, 300),
          projectId: request.projectId ?? null,
        });
        badJsonProviders.add(result.provider);
      }
    }

    throw new GatewayFormatError(
      `The AI response was not valid JSON after trying ${badJsonProviders.size} provider${
        badJsonProviders.size === 1 ? "" : "s"
      }. ${lastFormatError}`,
    );
  }

  private async log(entry: ExecutionLogInput): Promise<void> {
    if (!this.deps.log) return;
    try {
      await this.deps.log(entry);
    } catch {
      // A receipt write must never fail the generation step.
    }
  }
}