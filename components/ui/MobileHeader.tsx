"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ROUTES: { match: (path: string) => boolean; title: string; parent?: string }[] = [
  { match: (path) => path === "/", title: "Kwyre" },
  { match: (path) => path === "/ebooks", title: "Ebooks", parent: "/" },
  { match: (path) => path === "/ebooks/new", title: "New ebook", parent: "/ebooks" },
  { match: (path) => path.startsWith("/ebooks/"), title: "Studio", parent: "/ebooks" },
  { match: (path) => path === "/creators", title: "Creators", parent: "/" },
  { match: (path) => path === "/side-hustles", title: "Studios", parent: "/" },
  {
    match: (path) => path === "/side-hustles/airbnb",
    title: "Airbnb Photos",
    parent: "/side-hustles",
  },
  { match: (path) => path === "/side-hustles/ads", title: "Local Ads", parent: "/side-hustles" },
  {
    match: (path) => path === "/side-hustles/shorts",
    title: "Faceless Shorts",
    parent: "/side-hustles",
  },
  { match: (path) => path === "/store", title: "Whop Store", parent: "/" },
  { match: (path) => path === "/settings", title: "Settings", parent: "/" },
];

export function MobileHeader() {
  const pathname = usePathname() ?? "/";
  const route = ROUTES.find((item) => item.match(pathname));
  const title = route?.title ?? "Kwyre";
  const parent = route?.parent;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-canvas/95 px-3 backdrop-blur-md lg:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {parent ? (
          <Link
            href={parent}
            aria-label={`Back to ${
              parent === "/"
                ? "dashboard"
                : parent === "/ebooks"
                  ? "ebooks"
                  : parent === "/side-hustles"
                    ? "studios"
                    : "previous page"
            }`}
            className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-tint hover:text-ink"
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11.5 5.5L7 10l4.5 4.5" />
            </svg>
          </Link>
        ) : (
          <span aria-hidden="true" className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ink text-[12px] font-bold text-canvas">
            K
          </span>
        )}
        <span className="min-w-0 truncate text-[16px] font-semibold tracking-tight text-ink">
          {title}
        </span>
      </div>
      <Link
        href="/ebooks/new"
        aria-label="New ebook"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent text-white"
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M10 4v12M4 10h12" />
        </svg>
      </Link>
    </header>
  );
}
