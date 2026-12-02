"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/", label: "Dashboard", icon: "grid" },
  { href: "/ebooks/new", label: "New ebook", icon: "plus" },
  { href: "/settings", label: "Settings", icon: "sliders" },
] as const;

function Icon({ name }: { name: (typeof ITEMS)[number]["icon"] }) {
  if (name === "grid") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="11.5" y="2.5" width="6" height="6" rx="1" />
        <rect x="2.5" y="11.5" width="6" height="6" rx="1" />
        <rect x="11.5" y="11.5" width="6" height="6" rx="1" />
      </svg>
    );
  }
  if (name === "plus") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M10 4v12M4 10h12" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 6h14M3 10h14M3 14h14" />
      <circle cx="7" cy="6" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="13" cy="10" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="8" cy="14" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function NavLinks({ variant }: { variant: "sidebar" | "mobile" }) {
  const pathname = usePathname() ?? "/";

  return (
    <nav
      aria-label="Primary"
      className={cn(
        variant === "sidebar" ? "mt-8 flex flex-col gap-1" : "grid grid-cols-3 gap-1",
      )}
    >
      {ITEMS.map((item) => {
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
              "flex min-h-11 items-center gap-2.5 rounded-lg text-sm transition-colors",
              variant === "sidebar" ? "px-3" : "flex-col justify-center gap-1 py-1 text-[10px] font-medium",
              active
                ? "bg-[#EFEBE3] font-semibold text-ink"
                : "text-muted hover:bg-[#F2EFE9] hover:text-ink",
            )}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
