"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface MoreMenuAction {
  label: string;
  onSelect?: () => void;
  href?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
}

export function MoreMenu({
  items,
  label = "More",
  align = "right",
  className,
}: {
  items: MoreMenuAction[];
  label?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={wrapRef} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-xs font-semibold text-muted transition-colors hover:border-line hover:bg-tint hover:text-ink"
      >
        <span>{label}</span>
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M5.5 8l4.5 4.5L14.5 8" />
        </svg>
      </button>

      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute top-full z-40 mt-1 w-56 rounded-xl border border-line bg-white p-1 shadow-float",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                role="menuitem"
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex min-h-11 w-full items-center rounded-lg px-3 text-sm",
                  item.tone === "danger" ? "text-[#8C3A2B]" : "text-ink",
                  "hover:bg-tint",
                )}
              >
                {item.label}
              </Link>
            ) : (
              <button
                key={item.label}
                role="menuitem"
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
                className={cn(
                  "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm transition-colors hover:bg-tint disabled:cursor-not-allowed disabled:opacity-45",
                  item.tone === "danger" ? "text-[#8C3A2B]" : "text-ink",
                )}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
