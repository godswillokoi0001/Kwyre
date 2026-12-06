import { signOut } from "@/app/login/actions";
import type { Viewer } from "@/lib/auth";
import type { StoreMode } from "@/lib/store/config";
import { Brand } from "./Brand";
import { NavLinks } from "./NavLinks";
import { MobileMoreSheet } from "./ui/MobileMoreSheet";
import { MobileHeader } from "./ui/MobileHeader";
import { Toaster } from "./ui/Toaster";

export function AppShell({
  children,
  viewer,
  storeMode,
}: {
  children: React.ReactNode;
  viewer: Viewer;
  storeMode: StoreMode;
}) {
  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-white px-4 py-5 lg:flex">
        <div className="px-1">
          <Brand />
        </div>
        <NavLinks variant="sidebar" />
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          <div className="rounded-lg border border-line bg-paper px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              {storeMode === "local"
                ? "Local workspace"
                : storeMode === "unconfigured"
                  ? "Storage not configured"
                  : "Signed in"}
            </p>
            <p className="mt-0.5 truncate text-xs text-ink">
              {storeMode === "unconfigured"
                ? "Supabase storage is required in production"
                : viewer.mode === "local"
                  ? "No Supabase keys needed"
                  : viewer.email}
            </p>
          </div>
          {viewer.mode === "supabase" ? (
            <form action={signOut}>
              <button type="submit" className="btn-ghost w-full justify-start px-3 text-xs">
                Sign out
              </button>
            </form>
          ) : (
            <p className="px-1 text-[11px] leading-4 text-muted">
              Keyless mode: Reddit + DuckDuckGo + SVG covers + Print PDF.
            </p>
          )}
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        {/* Mobile header */}
        <MobileHeader />

        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)] lg:hidden">
        <NavLinks variant="mobile" />
      </div>

      <MobileMoreSheet />
      <Toaster />
    </div>
  );
}