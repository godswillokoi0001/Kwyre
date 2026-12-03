"use client";

import { useEffect, useRef, useState } from "react";
import type { ToastDetail, ToastTone } from "@/lib/ui/toast";
import { cn } from "@/lib/cn";

interface Toast extends ToastDetail {
  id: number;
  tone: ToastTone;
}

const TONES: Record<ToastTone, string> = {
  success: "border-[#BFDCCF] bg-white text-ink",
  info: "border-line bg-white text-ink",
  error: "border-[#E6C9C4] bg-white text-[#8C3A2B]",
};

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastDetail>).detail;
      if (!detail?.message) return;
      const id = nextId.current++;
      const tone = detail.tone ?? "success";
      setToasts((previous) => [...previous.slice(-3), { id, message: detail.message, tone }]);
      window.setTimeout(
        () => setToasts((previous) => previous.filter((item) => item.id !== id)),
        tone === "error" ? 6500 : 4200,
      );
    };
    window.addEventListener("kwyre:toast", onToast as EventListener);
    return () => window.removeEventListener("kwyre:toast", onToast as EventListener);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-24 z-[60] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-96 lg:bottom-6"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            "pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-5 shadow-float",
            TONES[toast.tone],
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
              toast.tone === "error"
                ? "bg-[#A33327]"
                : toast.tone === "info"
                  ? "bg-muted"
                  : "bg-accent",
            )}
          />
          <p className="min-w-0 flex-1 break-words">{toast.message}</p>
          <button
            type="button"
            aria-label="Dismiss notification"
            className="-m-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-tint"
            onClick={() => setToasts((previous) => previous.filter((item) => item.id !== toast.id))}
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
