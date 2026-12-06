/**
 * Workspace storage configuration.
 *
 * Kwyre needs Supabase for two independent things: authentication (public URL
 * + anon key) and persistent application data (service-role key). If only the
 * auth pair is configured, users can sign in while their projects, chapters and
 * keys have nowhere durable to live. In development a local JSON file is fine;
 * in production that mismatch must fail loudly instead of silently writing user
 * data to an ephemeral container filesystem.
 *
 * This module is pure so the matrix can be unit-tested without touching the
 * filesystem or creating network clients.
 */

export type StoreMode = "supabase" | "local" | "unconfigured";

export interface StoreConfigEnv {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export interface StorageConfig {
  mode: StoreMode;
  production: boolean;
  /** Authentication (public URL + anon key) is present. */
  authConfigured: boolean;
  /** Service-role credentials for persistent storage are present. */
  adminConfigured: boolean;
  /** Human-readable configuration failures, empty when usable. */
  errors: string[];
  /** Environment variable names that must be set. */
  missing: string[];
}

export const STORAGE_ENV = {
  url: "NEXT_PUBLIC_SUPABASE_URL",
  anonKey: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  serviceRoleKey: "SUPABASE_SERVICE_ROLE_KEY",
} as const;

export class StorageConfigurationError extends Error {
  readonly code = "storage_unconfigured";
  readonly missing: string[];

  constructor(message: string, missing: string[] = []) {
    super(message);
    this.name = "StorageConfigurationError";
    this.missing = missing;
  }
}

function present(value: string | undefined): boolean {
  return Boolean((value ?? "").trim());
}

/**
 * Resolves which store may be used.
 *
 * - Local development without Supabase: `local` (zero-config workspace).
 * - Any environment with the complete Supabase set: `supabase`.
 * - Production with an incomplete set: `unconfigured` + explicit errors.
 */
function currentEnv(): StoreConfigEnv {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

export function resolveStorageConfig(
  env: StoreConfigEnv = currentEnv(),
  nodeEnv: string | undefined = process.env.NODE_ENV,
): StorageConfig {
  const production = nodeEnv === "production";
  const hasUrl = present(env.NEXT_PUBLIC_SUPABASE_URL);
  const hasAnon = present(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const hasServiceRole = present(env.SUPABASE_SERVICE_ROLE_KEY);
  const authConfigured = hasUrl && hasAnon;
  const adminConfigured = hasUrl && hasServiceRole;

  if (authConfigured && adminConfigured) {
    return {
      mode: "supabase",
      production,
      authConfigured,
      adminConfigured,
      errors: [],
      missing: [],
    };
  }

  if (!production) {
    // `next dev` with no Supabase env at all keeps the local JSON workspace.
    // A partial production-like set is still allowed locally, but the caller
    // is told why it is not using Supabase.
    return {
      mode: "local",
      production,
      authConfigured,
      adminConfigured,
      errors: [],
      missing: [],
    };
  }

  const missing: string[] = [];
  if (!hasUrl) missing.push(STORAGE_ENV.url);
  if (!hasAnon) missing.push(STORAGE_ENV.anonKey);
  if (!hasServiceRole) missing.push(STORAGE_ENV.serviceRoleKey);

  const errors: string[] = [
    `Workspace storage is not configured for production. Missing: ${missing.join(", ")}.`,
  ];
  if (authConfigured && !hasServiceRole) {
    errors.push(
      "Authentication is configured but SUPABASE_SERVICE_ROLE_KEY is missing, so user data could not be persisted. Refusing to fall back to local storage.",
    );
  } else if (!authConfigured && hasServiceRole) {
    errors.push(
      "Storage credentials exist but the public Supabase URL/anon key are missing, so users could not sign in.",
    );
  }
  errors.push(
    "Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to the same Supabase project before deploying.",
  );

  return {
    mode: "unconfigured",
    production,
    authConfigured,
    adminConfigured,
    errors,
    missing,
  };
}

export function storageErrorMessage(config: StorageConfig): string {
  if (config.mode !== "unconfigured") return "";
  return config.errors.join(" ");
}
