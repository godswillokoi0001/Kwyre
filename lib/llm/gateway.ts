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
  isModelAllowed,
  seatForTask,
  thinkingLevelForTask,
  type ModelSeat,
  type TaskName,
} from "./types";

export { GatewayRefusalError, GatewayUnavailableError } from "./errors";

export const DEFAULT_ATTEMPT_TIMEOUT_MS = 12_000;
export const DEFAULT_MAX_ATTEMPTS = 8;

/** Process-local runtime state. Persisted cooldowns come in on the key records. */
const modelCooldowns = new Map<string, number>();
const keyCooldowns = new Map<string, number>();
const quarantinedModels = new Set<string>();

export function clearGatewayRuntimeState(): void {
  modelCooldowns.clear();
  keyCooldowns.clear();
  quarantinedModels.clear();
}

export function getGatewayRuntimeState(): {
  modelCooldowns: Record<string, number>;
  keyCooldowns: Record<string, number>;
  quarantinedModels: string[];
} {
  return {
    modelCooldowns: Object.fromEntries(modelCooldowns),
    keyCooldowns: Object.fromEntries(keyCooldowns),
    quarantinedModels: Array.from(quarantinedModels),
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
}

interface CompleteOptions {
  excludedProviders?: AiProviderId[];
  maxDistinctProviders?: number;
}

const candidateSignature = (keyId: string, model: string) => `${keyId}:${model}`;
const quarantineSignature = (provider: AiProviderId, model: string) => `${provider}:${model}`;

function modelCoolingDown(keyId: string, model: string, now: number): boolean {
  const until = modelCooldowns.get(candidateSignature(keyId, model));
  return typeof until === "number" && until > now;
}

function keyCoolingDown(keyId: string, now: number): boolean {
  const until = keyCooldowns.get(keyId);
  return typeof until === "number" && until > now;
}

/**
 * Interleaves providers (A,B,C,A,B,C) so one provider's burst cannot consume
 * every attempt while healthy peers sit untried. Google and Cerebras lead;
 * Groq drops behind NVIDIA/OpenRouter for payloads over 2,000 tokens.
 */
export function buildCandidateOrder(
  keys: GatewayKey[],
  seat: ModelSeat,
  estimatedTokens: number,
  now = Date.now(),
): GatewayCandidate[] {
  const groups = new Map<AiProviderId, GatewayCandidate[]>();
  const seen = new Set<string>();

  for (const key of keys) {
    if (!key.apiKey.trim()) continue;
    if (keyCoolingDown(key.id, now)) continue;
    const persistedUntil = key.cooldownUntil ? Date.parse(key.cooldownUntil) : NaN;
    if (Number.isFinite(persistedUntil) && persistedUntil > now) continue;

    const meta = getAiProviderMeta(key.provider);
    for (const model of meta.models) {
      if (!model.seats.includes(seat)) continue;
      if (!isModelAllowed(key.provider, model.id)) continue;
      if (quarantinedModels.has(quarantineSignature(key.provider, model.id))) continue;
      if (modelCoolingDown(key.id, model.id, now)) continue;

      const signature = `${key.provider}:${model.id}`;
      if (seen.has(signature)) continue;
      seen.add(signature);

      const list = groups.get(key.provider) ?? [];
      list.push({ keyId: key.id, provider: key.provider, model: model.id });
      groups.set(key.provider, list);
    }
  }

  const providerOrder: AiProviderId[] = ["google", "cerebras", "groq", "nvidia", "openrouter", "cloudflare"];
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
  if (classification.quarantinesModel) {
    quarantinedModels.add(quarantineSignature(candidate.provider, candidate.model));
  }
  if (!classification.cooldownMs) return;

  if (classification.kind === "auth" || classification.kind === "quota_exhausted") {
    keyCooldowns.set(candidate.keyId, now + classification.cooldownMs);
    return;
  }
  modelCooldowns.set(candidateSignature(candidate.keyId, candidate.model), now + classification.cooldownMs);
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
    const candidates = buildCandidateOrder(
      this.deps.keys.filter((key) => !excludedProviders.has(key.provider)),
      seat,
      estimated,
      now(),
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
      ) break;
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
    const maxProviders = Math.min(
      3,
      Math.max(1, Math.floor(request.maxJsonProviderAttempts ?? 1)),
    );
    const excludedProviders = new Set<AiProviderId>();
    let lastFormatError = "Model output was not valid JSON.";

    while (excludedProviders.size < maxProviders) {
      const result = await this.complete(
        { ...request, json: true },
        {
          excludedProviders: [...excludedProviders],
          maxDistinctProviders: maxProviders - excludedProviders.size,
        },
      );
      for (const attempt of result.attempts) {
        if (attempt.status === "failed") excludedProviders.add(attempt.provider);
      }

      try {
        const parsed = parseJsonLoose<unknown>(result.text);
        const data = request.validateJSON
          ? request.validateJSON(parsed)
          : parsed as T;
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
        excludedProviders.add(result.provider);
      }
    }

    throw new GatewayFormatError(
      `The AI response was not valid JSON after trying ${excludedProviders.size} provider${
        excludedProviders.size === 1 ? "" : "s"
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
