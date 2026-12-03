"use client";

import { cn } from "@/lib/cn";

export interface StepTab {
  id: string;
  label: string;
  step: string;
  done: boolean;
}

export function StepTabs({
  steps,
  value,
  onChange,
  className,
}: {
  steps: StepTab[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Studio steps"
      className={cn(
        "flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 -mx-4 px-4 sm:mx-0 sm:px-0",
        className,
      )}
    >
      {steps.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "chip-tab border transition-colors",
              active
                ? "border-accent bg-accent text-white"
                : "border-line bg-paper text-ink hover:border-lineHover hover:bg-tint",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                active
                  ? "bg-white/20 text-white"
                  : item.done
                    ? "bg-accentSoft text-accent"
                    : "bg-tint text-muted",
              )}
            >
              {item.done && !active ? "✓" : item.step}
            </span>
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
