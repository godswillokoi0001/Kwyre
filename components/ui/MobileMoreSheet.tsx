"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/login/actions";

export function MobileMoreSheet() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = () => setOpen((v) => !v);
    window.addEventListener("kwyre:more", handler);
    return () => window.removeEventListener("kwyre:more", handler);
  }, []);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="absolute inset-0 bg-ink/40"
        onClick={() => setOpen(false)}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="More"
        className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"
      >
        <div className="sticky top-0 flex h-14 items-center justify-between border-b border-line bg-white px-4">
          <span className="text-[16px] font-semibold text-ink">More</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted"
            aria-label="Close"
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        <div className="divide-y divide-line p-2">
          <Link
            href="/store"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-ink"
          >
            Whop Store
          </Link>
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-ink"
          >
            Settings & API Keys
          </Link>
          <Link
            href="/settings?tab=receipts"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-ink"
          >
            Live Receipts
          </Link>
          <form action={signOut} className="p-1">
            <button type="submit" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink">
              Sign Out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}