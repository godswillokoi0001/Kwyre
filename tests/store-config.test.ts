import { afterEach, describe, expect, it } from "vitest";
import {
  resolveStorageConfig,
  StorageConfigurationError,
} from "@/lib/store/config";
import { getStore, getStoreMode, storeConfigured } from "@/lib/store";
import { LocalStore } from "@/lib/store/local";

const FULL_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};

const AUTH_ONLY_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
};

const original = {
  nodeEnv: process.env.NODE_ENV,
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  service: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

function setNodeEnv(value: string) {
  // NODE_ENV is typed read-only by @types/node; tests need to switch modes.
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

afterEach(() => {
  setEnv({
    NEXT_PUBLIC_SUPABASE_URL: original.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: original.anon,
    SUPABASE_SERVICE_ROLE_KEY: original.service,
  });
  setNodeEnv(original.nodeEnv ?? "test");
});

describe("workspace storage configuration matrix", () => {
  it("keeps local development working with no Supabase credentials", () => {
    const config = resolveStorageConfig({}, "development");
    expect(config.mode).toBe("local");
    expect(config.errors).toEqual([]);

    setEnv({ NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined });
    setNodeEnv("development");
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined });
    expect(getStoreMode()).toBe("local");
    expect(storeConfigured()).toBe(true);
    expect(getStore().mode).toBe("local");
  });

  it("fails explicitly in production with no Supabase credentials", () => {
    const config = resolveStorageConfig({}, "production");
    expect(config.mode).toBe("unconfigured");
    expect(config.errors.join(" ")).toContain("not configured for production");
    expect(config.missing).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]);

    setNodeEnv("production");
    setEnv({
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    });
    expect(storeConfigured()).toBe(false);
    expect(() => getStore()).toThrow(StorageConfigurationError);
    // Never a silent local fallback for production users.
    expect(() => getStore()).toThrow(/Refusing|not configured/i);
  });

  it("refuses production authentication without a service-role key", () => {
    const config = resolveStorageConfig(AUTH_ONLY_ENV, "production");
    expect(config.mode).toBe("unconfigured");
    expect(config.authConfigured).toBe(true);
    expect(config.adminConfigured).toBe(false);
    expect(config.missing).toEqual(["SUPABASE_SERVICE_ROLE_KEY"]);
    expect(config.errors.join(" ")).toContain(
      "Authentication is configured but SUPABASE_SERVICE_ROLE_KEY is missing",
    );

    setNodeEnv("production");
    setEnv({
      NEXT_PUBLIC_SUPABASE_URL: FULL_ENV.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: FULL_ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    });
    expect(() => getStore()).toThrow(StorageConfigurationError);
  });

  it("uses Supabase in production when the complete configuration is present", () => {
    const config = resolveStorageConfig(FULL_ENV, "production");
    expect(config.mode).toBe("supabase");
    expect(config.errors).toEqual([]);
    expect(config.authConfigured).toBe(true);
    expect(config.adminConfigured).toBe(true);

    setNodeEnv("production");
    setEnv(FULL_ENV);
    expect(getStoreMode()).toBe("supabase");
    expect(getStore().mode).toBe("supabase");
  });

  it("never constructs the local JSON store in production", () => {
    setNodeEnv("production");
    expect(() => new LocalStore()).toThrow(StorageConfigurationError);
    // An explicit path is only used by tests, never by production wiring.
    expect(() => new LocalStore("/tmp/kwyre-test-store.json")).not.toThrow();
  });
});

describe("API routes fail safely when storage is unconfigured", () => {
  it("returns a 503 with the missing variable names instead of a 500", async () => {
    const { apiStore } = await import("@/lib/api");
    setNodeEnv("production");
    setEnv({
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
    });

    const result = apiStore();
    expect("response" in result).toBe(true);
    if (!("response" in result)) return;

    expect(result.response.status).toBe(503);
    const body = (await result.response.json()) as {
      ok: boolean;
      error: string;
      code: string;
      missing: string[];
    };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("storage_unconfigured");
    expect(body.missing).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(body.error).toMatch(/not configured for production/i);
  });
});
