import { redirect } from "next/navigation";
import { createSupabaseServerClient, supabaseConfigured } from "@/lib/supabase/server";

/** Stable id used by the local, credential-free workspace. */
export const LOCAL_USER_ID = "00000000-0000-4000-8000-000000000001";

export interface Viewer {
  userId: string;
  email: string;
  mode: "supabase" | "local";
}

function localWorkspaceAllowed(): boolean {
  // A fixed identity must never grant public production access. Local mode is
  // for `next dev` without Supabase credentials only.
  return process.env.NODE_ENV !== "production" && !supabaseConfigured();
}

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    if (!localWorkspaceAllowed()) return null;
    return {
      userId: LOCAL_USER_ID,
      email: "local@workspace",
      mode: "local",
    };
  }

  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;

  return {
    userId: data.user.id,
    email: data.user.email ?? "",
    mode: "supabase",
  };
}

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

export function authConfigured(): boolean {
  return supabaseConfigured();
}
