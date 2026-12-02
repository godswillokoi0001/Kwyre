import type { AiProviderId, ExecutionLogInput } from "@/lib/types";
import { estimateTokens } from "@/lib/text";
import { callProvider } from "./adapters";
import {
  classifyFailure,
  GatewayProviderError,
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

export { GatewayUnavailableError } from "./errors";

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

export interface GatewayRequest {
  taskName: TaskName;
  seat?: ModelSeat;
  system?: string;
  prompt: string;
  json?: boolean;
  maxTokens?: number;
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

  async complete(request: GatewayRequest): Promise<GatewayResult> {
    const now = this.deps.now ?? (() => Date.now());
    const seat = request.seat ?? seatForTask(request.taskName);
    const estimated = estimateTokens(`${request.system ?? ""}\n${request.prompt}`);
    const candidates = buildCandidateOrder(this.deps.keys, seat, estimated, now());
    const maxAttempts = this.deps.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const timeoutMs = request.timeoutMs ?? this.deps.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;

    if (candidates.length === 0) {
      throw new GatewayUnavailableError(
        "No free AI engine is available right now. Add at least one free provider key in Settings.",
        [],
      );
    }

    const attempts: GatewayAttempt[] = [];
    const startedAt = now();

    for (const candidate of candidates.slice(0, maxAttempts)) {
      const key = this.deps.keys.find((item) => item.id === candidate.keyId);
      if (!key) continue;
      const attemptStart = now();

      try {
        const { text } = await callProvider({
          provider: candidate.provider,
          model: candidate.model,
          apiKey: key.apiKey,
          accountId: key.accountId,
          system: request.system,
          prompt: request.prompt,
          json: request.json,
          maxTokens: request.maxTokens,
          thinkingLevel: thinkingLevelForTask(request.taskName),
          timeoutMs,
          fetchImpl: this.deps.fetchImpl,
        });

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
          errorMessage: `${classification.status}: ${classification.message}`.slice(0, 300),
          projectId: request.projectId ?? null,
        });
      }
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

  async completeJSON<T>(request: GatewayRequest): Promise<{ data: T; result: GatewayResult }> {
    const result = await this.complete({ ...request, json: true });
    try {
      return { data: parseJsonLoose<T>(result.text), result };
    } catch (error) {
      throw new GatewayFormatError(
        error instanceof Error ? error.message : "The AI response was not valid JSON.",
      );
    }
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
