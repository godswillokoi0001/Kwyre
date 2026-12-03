/**
 * Strips NUL bytes (\u0000) and unpaired UTF-16 lone surrogates (0xD800-0xDFFF)
 * while preserving valid surrogate pairs (0xD800-0xDBFF followed by 0xDC00-0xDFFF).
 * Uses a UTF-16 code-unit loop instead of String.prototype.toWellFormed for ES2022 compatibility.
 */
export function stripLoneSurrogatesAndNul(input: string): string {
  if (!input) return input;

  let hasIssue = false;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 0) {
      hasIssue = true;
      break;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : -1;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
      } else {
        hasIssue = true;
        break;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      hasIssue = true;
      break;
    }
  }

  if (!hasIssue) return input;

  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 0) {
      continue;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : -1;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    out += input[i];
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively sanitizes values before sending JSON payloads to Postgres/PostgREST:
 * - Cleans strings of NUL bytes and unpaired UTF-16 surrogates
 * - Converts NaN / Infinity / -Infinity to null
 * - Strips undefined properties from objects (and converts undefined array elements to null)
 */
export function sanitizeForPostgresJson<T>(value: T): T {
  const walk = (node: unknown, seen: WeakSet<object>): unknown => {
    if (typeof node === "string") {
      return stripLoneSurrogatesAndNul(node);
    }
    if (typeof node === "number") {
      return Number.isFinite(node) ? node : null;
    }
    if (node === null || typeof node === "boolean") {
      return node;
    }
    if (typeof node === "bigint") {
      return Number.isSafeInteger(Number(node)) ? Number(node) : node.toString();
    }
    if (node instanceof Date) {
      return Number.isNaN(node.getTime()) ? null : node.toISOString();
    }
    if (typeof node !== "object") {
      return undefined;
    }

    if (seen.has(node)) {
      throw new Error("Cannot sanitize circular reference for Postgres JSON.");
    }
    seen.add(node);

    try {
      if (Array.isArray(node)) {
        return node.map((item) => {
          const cleaned = walk(item, seen);
          return cleaned === undefined ? null : cleaned;
        });
      }

      if (typeof (node as { toJSON?: unknown }).toJSON === "function") {
        const jsonVal = (node as { toJSON: () => unknown }).toJSON();
        return walk(jsonVal, seen);
      }

      if (!isPlainObject(node)) {
        // Fallback for non-plain object records
        const entries = Object.entries(node as Record<string, unknown>);
        const out: Record<string, unknown> = {};
        for (const [k, v] of entries) {
          if (v === undefined) continue;
          const cleaned = walk(v, seen);
          if (cleaned !== undefined) {
            out[stripLoneSurrogatesAndNul(k)] = cleaned;
          }
        }
        return out;
      }

      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        if (v === undefined) continue;
        const cleaned = walk(v, seen);
        if (cleaned !== undefined) {
          out[stripLoneSurrogatesAndNul(k)] = cleaned;
        }
      }
      return out;
    } finally {
      seen.delete(node);
    }
  };

  return walk(value, new WeakSet<object>()) as T;
}
