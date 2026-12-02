"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/", label: "Dashboard", short: "Home", icon: "grid" },
  { href: "/ebooks", label: "Ebooks", short: "Ebooks", icon: "book" },
  { href: "/creators", label: "Creators", short: "Creators", icon: "users" },
  { href: "/side-hustles", label: "Side hustles", short: "Hustles", icon: "spark" },
  { href: "/store", label: "Store", short: "Store", icon: "store" },
  { href: "/settings", label: "Settings", short: "Settings", icon: "sliders" },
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
  if (name === "book") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M3 3.5h5.2c1 0 1.8.8 1.8 1.8v11.2c0-.8-.7-1.5-1.5-1.5H3z" />
        <path d="M17 3.5h-5.2c-1 0-1.8.8-1.8 1.8v11.2c0-.8.7-1.5 1.5-1.5H17z" />
      </svg>
    );
  }
  if (name === "users") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="7.5" cy="7" r="2.8" />
        <path d="M2.5 16.5c0-2.6 2.2-4.5 5-4.5s5 1.9 5 4.5" />
        <path d="M13.5 5.2a2.6 2.6 0 0 1 0 5.1M14.2 12.3c2.1.3 3.5 1.9 3.5 4.2" />
      </svg>
    );
  }
  if (name === "spark") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M10 2.5 11.8 7l4.5 1.8-4.5 1.8L10 15l-1.8-4.4L3.7 8.8 8.2 7z" />
        <path d="M15.5 14.5 16.3 16.7 18.5 17.5 16.3 18.3 15.5 20" />
      </svg>
    );
  }
  if (name === "store") {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M4 7.5h12l-1 9H5z" />
        <path d="M7.2 7.5V6a2.8 2.8 0 0 1 5.6 0v1.5" />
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
        variant === "sidebar" ? "mt-8 flex flex-col gap-1" : "grid grid-cols-6 gap-0.5",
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
              variant === "sidebar"
                ? "px-3"
                : "flex-col justify-center gap-0.5 px-0.5 py-1 text-[9px] font-medium",
              active
                ? "bg-[#EFEBE3] font-semibold text-ink"
                : "text-muted hover:bg-[#F2EFE9] hover:text-ink",
            )}
          >
            <Icon name={item.icon} />
            <span className={variant === "mobile" ? "truncate" : ""}>
              {variant === "mobile" ? item.short : item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
