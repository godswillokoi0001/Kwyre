"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { useEffect, useState } from "react";

const SIDEBAR_GROUPS = [
  {
    label: "Workspace",
    items: [
      { href: "/", label: "Dashboard", icon: "grid" },
      { href: "/ebooks", label: "Ebooks", icon: "book" },
      { href: "/creators", label: "Creators", icon: "users" },
    ],
  },
  {
    label: "Studios",
    items: [
      { href: "/side-hustles", label: "Side Hustles", icon: "spark" },
      { href: "/store", label: "Whop Store", icon: "store" },
    ],
  },
] as const;

const MOBILE_TABS = [
  { href: "/", label: "Home", icon: "grid" },
  { href: "/ebooks", label: "Ebooks", icon: "book" },
  { href: "/creators", label: "Creators", icon: "users" },
  { href: "/side-hustles", label: "Studios", icon: "spark" },
] as const;

function Icon({ name }: { name: string }) {
  const common = "h-[18px] w-[18px]";
  if (name === "grid") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="11.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="2.5" y="11.5" width="6" height="6" rx="1" />
        <rect x="11.5" y="11.5" width="6" height="6" rx="1" />
      </svg>
    );
  }
  if (name === "book") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M3 3.5h5.2c1 0 1.8.8 1.8 1.8v11.2c0-.8-.7-1.5-1.5-1.5H3z" />
        <path d="M17 3.5h-5.2c-1 0-1.8.8-1.8 1.8v11.2c0-.8.7-1.5 1.5-1.5H17z" />
      </svg>
    );
  }
  if (name === "users") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="7.5" cy="7" r="2.8" />
        <path d="M2.5 16.5c0-2.6 2.2-4.5 5-4.5s5 1.9 5 4.5" />
        <path d="M13.5 5.2a2.6 2.6 0 0 1 0 5.1M14.2 12.3c2.1.3 3.5 1.9 3.5 4.2" />
      </svg>
    );
  }
  if (name === "spark") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M10 2.5 11.8 7l4.5 1.8-4.5 1.8L10 15l-1.8-4.4L3.7 8.8 8.2 7z" />
      </svg>
    );
  }
  if (name === "store") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M4 7.5h12l-1 9H5z" />
        <path d="M7.2 7.5V6a2.8 2.8 0 0 1 5.6 0v1.5" />
      </svg>
    );
  }
  if (name === "more") {
    return (
      <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="5" cy="10" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none" />
        <circle cx="15" cy="10" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className={common} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 6h14M3 10h14M3 14h14" />
    </svg>
  );
}

export function NavLinks({ variant }: { variant: "sidebar" | "mobile" }) {
  const pathname = usePathname() ?? "/";
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const handler = () => setMoreOpen((v) => !v);
    window.addEventListener("kwyre:more", handler);
    return () => window.removeEventListener("kwyre:more", handler);
  }, []);

  if (variant === "mobile") {
    return (
      <nav aria-label="Primary" className="grid grid-cols-5 gap-0.5">
        {MOBILE_TABS.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[11px] font-medium transition-colors",
                active ? "text-accent" : "text-muted",
              )}
            >
              <Icon name={item.icon} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("kwyre:more"))}
          className={cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[11px] font-medium transition-colors",
            moreOpen ? "text-accent" : "text-muted",
          )}
        >
          <Icon name="more" />
          <span className="truncate">More</span>
        </button>
      </nav>
    );
  }

  return (
    <nav aria-label="Primary" className="mt-6 flex flex-col gap-4">
      {SIDEBAR_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            {group.label}
          </p>
          <div className="mt-1 flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
                    active
                      ? "bg-accentSoft font-semibold text-ink"
                      : "text-muted hover:bg-tint hover:text-ink",
                  )}
                >
                  <Icon name={item.icon} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
      <div className="mt-auto pt-2">
        <Link
          href="/settings"
          className={cn(
            "flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
            pathname.startsWith("/settings")
              ? "bg-accentSoft font-semibold text-ink"
              : "text-muted hover:bg-tint hover:text-ink",
          )}
        >
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M3 6h14M3 10h14M3 14h14" />
            <circle cx="7" cy="6" r="1.6" fill="currentColor" stroke="none" />
            <circle cx="13" cy="10" r="1.6" fill="currentColor" stroke="none" />
            <circle cx="8" cy="14" r="1.6" fill="currentColor" stroke="none" />
          </svg>
          <span className="truncate">Settings</span>
        </Link>
      </div>
    </nav>
  );
}