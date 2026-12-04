"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export interface ActionMenuItem {
  label: string;
  onSelect?: () => void;
  href?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
}

const EDGE = 12;
const GAP = 8;
const MENU_WIDTH = 224;

export function ActionMenu({
  items,
  label = "More",
  title,
  align = "right",
  className,
}: {
  items: ActionMenuItem[];
  label?: string;
  title?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    setMounted(true);
    const query = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = menuRef.current?.offsetWidth || MENU_WIDTH;
    const height = menuRef.current?.offsetHeight || 0;

    // Prefer right-edge alignment so right-hand triggers never spill right.
    let left = align === "right" ? rect.right - width : rect.left;
    left = Math.min(left, window.innerWidth - width - EDGE);
    left = Math.max(EDGE, left);

    let top = rect.bottom + GAP;
    if (top + height > window.innerHeight - GAP) {
      top = rect.top - height - GAP;
    }
    top = Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE));

    setCoords({ top, left });
  }, [align]);

  useLayoutEffect(() => {
    if (!open || !isDesktop) return;
    place();
  }, [open, isDesktop, place, items.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onDown = (event: MouseEvent | PointerEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      close();
    };
    const onViewport = () => {
      if (window.matchMedia("(min-width: 768px)").matches) place();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onViewport);
    window.addEventListener("scroll", onViewport, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport, true);
    };
  }, [open, close, place]);

  useEffect(() => {
    if (!open || isDesktop) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open, isDesktop]);

  if (items.length === 0) return null;

  const triggerClass =
    "inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-2.5 text-xs font-semibold text-[#3A3D42] transition-colors hover:bg-[#F3F1EC] sm:h-9 sm:min-h-0 sm:min-w-0";

  const itemClass = (item: ActionMenuItem) =>
    cn(
      "flex min-h-[48px] w-full items-center rounded-lg px-3 text-left text-sm font-medium transition-colors",
      item.tone === "danger"
        ? "text-[#8C3A2B] hover:bg-[#FBF0EE]"
        : "text-[#111214] hover:bg-[#F3F1EC]",
      item.disabled ? "cursor-not-allowed opacity-45" : "",
    );

  const sheet = (
    <div className="fixed inset-0 z-50 md:hidden">
      <div className="absolute inset-0 bg-black/35" aria-hidden onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? label}
        className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t border-[#E7E5E0] bg-white px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 shadow-float"
      >
        <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#D8D4CB]" />
        <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
          {title ?? label}
        </p>
        <div className="flex flex-col gap-0.5">
          {items.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                role="menuitem"
                href={item.href}
                onClick={close}
                className={itemClass(item)}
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
                  close();
                  item.onSelect?.();
                }}
                className={itemClass(item)}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          onClick={close}
          className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-xl border border-[#E7E5E0] bg-white text-sm font-semibold text-[#3A3D42]"
        >
          Cancel
        </button>
      </div>
    </div>
  );

  const popover = (
    <div
      ref={menuRef}
      role="menu"
      aria-label={title ?? label}
      style={{
        top: coords?.top ?? 0,
        left: coords?.left ?? 0,
        visibility: coords ? "visible" : "hidden",
      }}
      className="fixed z-[60] w-56 rounded-xl border border-line bg-white p-1 shadow-float"
    >
      {items.map((item) =>
        item.href ? (
          <Link
            key={item.label}
            role="menuitem"
            href={item.href}
            onClick={close}
            className={cn(itemClass(item), "min-h-11")}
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
              close();
              item.onSelect?.();
            }}
            className={cn(itemClass(item), "min-h-11")}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  );

  return (
    <span ref={wrapRef} className={cn("inline-flex shrink-0", className)}>
      <button
        ref={triggerRef}
        className={triggerClass}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setCoords(null);
          setOpen((value) => !value);
        }}
      >
        <span>{label}</span>
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M5.5 8l4.5 4.5L14.5 8" />
        </svg>
      </button>

      {open && mounted ? createPortal(isDesktop ? popover : sheet, document.body) : null}
    </span>
  );
}
