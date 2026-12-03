"use client";

import { useEffect } from "react";
import { cn } from "@/lib/cn";

export function AdaptiveSheet({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden />
      {/* Mobile bottom sheet */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Details"}
        className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-white md:hidden"
      >
        <div className="sticky top-0 flex h-14 items-center justify-between border-b border-line bg-white px-4">
          <span className="text-[16px] font-semibold text-ink">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="p-4">{children}</div>
        {footer ? (
          <div className="sticky bottom-0 border-t border-line bg-white p-4">{footer}</div>
        ) : null}
      </div>
      {/* Desktop slide-over */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Details"}
        className={cn(
          "absolute right-0 top-0 hidden h-full w-full max-w-2xl overflow-y-auto border-l border-line bg-white shadow-float md:block",
          className,
        )}
      >
        <div className="sticky top-0 flex h-14 items-center justify-between border-b border-line bg-white px-6">
          <span className="text-[16px] font-semibold text-ink">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-muted"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="p-6">{children}</div>
        {footer ? <div className="border-t border-line p-6">{footer}</div> : null}
      </div>
    </div>
  );
}