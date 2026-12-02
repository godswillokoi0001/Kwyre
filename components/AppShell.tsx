import Link from "next/link";
import { signOut } from "@/app/login/actions";
import type { Viewer } from "@/lib/auth";
import { Brand } from "./Brand";
import { NavLinks } from "./NavLinks";

export function AppShell({
  children,
  viewer,
  storeMode,
}: {
  children: React.ReactNode;
  viewer: Viewer;
  storeMode: "local" | "supabase";
}) {
  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-[#F7F5F1] px-4 py-6 xl:flex">
        <div className="px-2">
          <Brand />
        </div>
        <NavLinks variant="sidebar" />
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          <div className="rounded-lg border border-line bg-paper px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              {storeMode === "local" ? "Local workspace" : "Signed in"}
            </p>
            <p className="mt-0.5 truncate text-xs text-ink">
              {viewer.mode === "local" ? "No Supabase keys needed" : viewer.email}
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

      <div className="xl:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-canvas/95 px-4 backdrop-blur xl:hidden">
          <Brand compact />
          <Link
            href="/settings"
            aria-label="Settings"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-paper text-muted"
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M3 6h14M3 10h14M3 14h14" />
              <circle cx="7" cy="6" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="13" cy="10" r="1.6" fill="currentColor" stroke="none" />
              <circle cx="8" cy="14" r="1.6" fill="currentColor" stroke="none" />
            </svg>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 xl:pb-12">{children}</main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 px-3 pb-[max(8px,env(safe-area-inset-bottom))] pt-1 backdrop-blur xl:hidden">
        <NavLinks variant="mobile" />
      </div>
    </div>
  );
}
