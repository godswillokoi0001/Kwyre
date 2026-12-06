import { createSupabaseAdmin, hasSupabaseAdmin } from "@/lib/supabase/admin";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import {
  resolveStorageConfig,
  storageErrorMessage,
  StorageConfigurationError,
  type StoreMode,
  type StorageConfig,
} from "./config";
import type { WorkspaceStore } from "./types";

let localStore: LocalStore | null = null;
let supabaseStore: SupabaseStore | null = null;

export function getStorageConfig(): StorageConfig {
  return resolveStorageConfig();
}

/**
 * Returns the workspace store, or throws a StorageConfigurationError.
 *
 * Production never falls back to the local JSON file: authenticating users
 * while their data lives on an ephemeral disk is data loss, so a missing
 * service-role key is a hard configuration error.
 */
export function getStore(): WorkspaceStore {
  const config = getStorageConfig();

  if (config.mode === "unconfigured") {
    throw new StorageConfigurationError(storageErrorMessage(config), config.missing);
  }

  if (config.mode === "supabase" && hasSupabaseAdmin()) {
    if (!supabaseStore) {
      const client = createSupabaseAdmin();
      if (!client) {
        throw new StorageConfigurationError(
          "Supabase credentials are present but the service client could not be created.",
          [config.missing].flat(),
        );
      }
      supabaseStore = new SupabaseStore(client);
    }
    return supabaseStore;
  }

  if (!localStore) localStore = new LocalStore();
  return localStore;
}

export function getStoreMode(): StoreMode {
  return getStorageConfig().mode;
}

/** True when a store can be created in this environment. */
export function storeConfigured(): boolean {
  return getStorageConfig().mode !== "unconfigured";
}

export { StorageConfigurationError } from "./config";
export type { StorageConfig, StoreMode } from "./config";
export type { WorkspaceStore } from "./types";
