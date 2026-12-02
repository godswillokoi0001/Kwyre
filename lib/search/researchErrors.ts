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
