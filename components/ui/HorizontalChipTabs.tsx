"use client";

import { cn } from "@/lib/cn";

export function HorizontalChipTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 sm:mx-0 sm:px-0", className)}>
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "chip-tab transition-colors",
              active
                ? "bg-accent text-white"
                : "bg-tint text-ink hover:bg-line",
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className={cn("rounded-full px-1.5 text-[11px]", active ? "bg-white/20" : "bg-paper")}>
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}