import { errorResponse, messageOf } from "@/lib/api";

interface ResearchStoreError extends Error {
  code?: string;
  details?: string;
  hint?: string;
  table?: string;
  operation?: string;
}

export function logResearchFailure(route: string, step: string, error: unknown): void {
  const failure = error instanceof Error ? (error as ResearchStoreError) : null;
  console.error(`[${route}] ${step} failed`, {
    step,
    table: failure?.table,
    operation: failure?.operation,
    code: failure?.code,
    details: failure?.details,
    hint: failure?.hint,
    message: failure?.message ?? String(error),
  });
}

export function researchErrorResponse(
  route: string,
  stage: string,
  error: unknown,
  status = 500,
) {
  const failure =
    error && typeof error === "object"
      ? (error as { code?: unknown; details?: unknown; hint?: unknown })
      : null;
  console.error(`[${route}]`, { stage, err: error });
  return errorResponse(messageOf(error) || "Research request failed.", status, {
    stage,
    code: failure?.code ?? null,
    details: failure?.details ?? null,
    hint: failure?.hint ?? null,
  });
}
