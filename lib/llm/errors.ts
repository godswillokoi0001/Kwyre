export type FailureKind =
  | "auth"
  | "rate_limit"
  | "quota_exhausted"
  | "model_missing"
  | "model_unsupported"
  | "safety_refusal"
  | "timeout"
  | "server"
  | "network"
  | "unknown";

export interface FailureInput {
  status?: number;
  message?: string;
  retryAfterMs?: number;
}

export interface FailureClassification {
  kind: FailureKind;
  status: number;
  /** How long to bench this key (or key+model) in ms. Null means no cooldown. */
  cooldownMs: number | null;
  /** 404 on a curated model: quarantine it permanently for this process. */
  quarantinesModel: boolean;
  /** Whether another provider hop is worth trying immediately. */
  retryable: boolean;
  message: string;
}

/** A burst 429 clears in about a minute; never bench a key for hours for it. */
export const BURST_COOLDOWN_MIN_MS = 45_000;
export const BURST_COOLDOWN_MAX_MS = 60_000;
export const BURST_COOLDOWN_MS = 50_000;
/** Only explicit daily/monthly exhaustion earns a full-cycle bench. */
export const DAILY_COOLDOWN_MS = 24 * 60 * 60_000;
export const SERVER_COOLDOWN_MS = 120_000;
export const TIMEOUT_COOLDOWN_MS = 120_000;

export function classifyFailure(input: FailureInput): FailureClassification {
  const status = input.status ?? 0;
  const message = (input.message ?? "").replace(/\s+/g, " ").trim();
  const lower = message.toLowerCase();

  const perMinuteBurst =
    /per.?minute|per.?second|\brpm\b|\btpm\b|requests per minute|tokens per minute|retry in \d/i.test(
      message,
    );
  const dailySignal =
    !perMinuteBurst &&
    /per.?day|daily|free allocation|\brpd\b|\btpd\b|resource package|insufficient.*(?:credit|balance|quota|funds)|billing|payment required|quota.*(?:exhaust|exceeded for the day)/i.test(
      message,
    );

  if (status === 401 || status === 403) {
    return {
      kind: "auth",
      status,
      cooldownMs: DAILY_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider rejected the credential.",
    };
  }

  if (status === 402) {
    return {
      kind: "quota_exhausted",
      status,
      cooldownMs: DAILY_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider balance is exhausted.",
    };
  }

  if (status === 429 && dailySignal) {
    return {
      kind: "quota_exhausted",
      status,
      cooldownMs: DAILY_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Daily free quota exhausted.",
    };
  }

  if (status === 429) {
    const retryAfter = input.retryAfterMs;
    const cooldownMs = Math.min(
      BURST_COOLDOWN_MAX_MS,
      Math.max(
        BURST_COOLDOWN_MIN_MS,
        typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter
          : BURST_COOLDOWN_MS,
      ),
    );
    return {
      kind: "rate_limit",
      status,
      cooldownMs,
      quarantinesModel: false,
      retryable: true,
      message: message || "Burst rate limit hit; hopping to another free provider.",
    };
  }

  if (status === 404 || /model.*not found|does not exist|no longer available|decommissioned/i.test(lower)) {
    return {
      kind: "model_missing",
      status: status || 404,
      cooldownMs: DAILY_COOLDOWN_MS,
      quarantinesModel: true,
      retryable: true,
      message: message || "Model is no longer available.",
    };
  }

  if (
    /safety|content_filter|prohibited_content|blocklist|policy refusal|refused this/i.test(lower)
  ) {
    return {
      kind: "safety_refusal",
      status: 422,
      cooldownMs: null,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider safety filter refused this topic phrasing.",
    };
  }

  if (status === 400 || status === 413 || status === 422) {
    return {
      kind: "model_unsupported",
      status,
      cooldownMs: null,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider rejected this request shape for the model.",
    };
  }

  if (status === 408 || status === 504) {
    return {
      kind: "timeout",
      status,
      cooldownMs: TIMEOUT_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider timed out.",
    };
  }

  if (status >= 500) {
    return {
      kind: "server",
      status,
      cooldownMs: SERVER_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Provider is temporarily unavailable.",
    };
  }

  if (!status) {
    return {
      kind: "network",
      status: 502,
      cooldownMs: SERVER_COOLDOWN_MS,
      quarantinesModel: false,
      retryable: true,
      message: message || "Network error reaching the provider.",
    };
  }

  return {
    kind: "unknown",
    status,
    cooldownMs: BURST_COOLDOWN_MS,
    quarantinesModel: false,
    retryable: true,
    message: message || `Provider returned HTTP ${status}.`,
  };
}

export class GatewayProviderError extends Error {
  readonly classification: FailureClassification;
  readonly outputTail: string;

  constructor(classification: FailureClassification, outputTail = "") {
    super(classification.message);
    this.name = "GatewayProviderError";
    this.classification = classification;
    this.outputTail = outputTail.slice(-150);
  }
}

export class GatewayUnavailableError extends Error {
  readonly attempts: { provider: string; model: string; error: string }[];

  constructor(message: string, attempts: { provider: string; model: string; error: string }[]) {
    super(message);
    this.name = "GatewayUnavailableError";
    this.attempts = attempts;
  }
}

export class GatewayRefusalError extends Error {
  readonly attempts: { provider: string; model: string; error: string }[];

  constructor(message: string, attempts: { provider: string; model: string; error: string }[]) {
    super(message);
    this.name = "GatewayRefusalError";
    this.attempts = attempts;
  }
}
