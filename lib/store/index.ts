import { createSupabaseAdmin, hasSupabaseAdmin } from "@/lib/supabase/admin";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { WorkspaceStore } from "./types";

let localStore: LocalStore | null = null;
let supabaseStore: SupabaseStore | null = null;

export function getStore(): WorkspaceStore {
  if (hasSupabaseAdmin()) {
    if (!supabaseStore) {
      const client = createSupabaseAdmin();
      if (!client) throw new Error("Supabase service client could not be created.");
      supabaseStore = new SupabaseStore(client);
    }
    return supabaseStore;
  }
  if (!localStore) localStore = new LocalStore();
  return localStore;
}

export function getStoreMode(): "supabase" | "local" {
  return hasSupabaseAdmin() ? "supabase" : "local";
}

export type { WorkspaceStore } from "./types";
