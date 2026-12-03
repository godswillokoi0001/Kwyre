"use client";

import { useEffect, useState } from "react";
import {
  useDynamicProgress,
  type ProgressStage,
} from "@/lib/ui/useDynamicProgress";
import { cn } from "@/lib/cn";

export function LiveActionLoader({
  title,
  stages,
  isRunning,
  activeStageIndex,
  baselineSeconds,
  onCancel,
  compactOnComplete = false,
  className,
}: {
  title: string;
  stages: ProgressStage[];
  isRunning: boolean;
  activeStageIndex?: number | null;
  baselineSeconds?: number;
  onCancel?: () => void;
  compactOnComplete?: boolean;
  className?: string;
}) {
  const progress = useDynamicProgress({
    isRunning,
    stages,
    activeStageIndex,
    baselineSeconds,
    onCancel,
  });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (isRunning) setExpanded(false);
  }, [isRunning]);

  if (!isRunning && !progress.isComplete) return null;

  if (compactOnComplete && !isRunning && progress.isComplete && !expanded) {
    return (
      <section
        role="status"
        aria-live="polite"
        className={cn(
          "mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BFDCCF] bg-[#EAF3EE]/60 px-4 py-2.5 text-xs text-[#111214]",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-[#0F6E4F]" aria-hidden="true" />
          <span className="truncate font-semibold text-[#0F6E4F]">{title}</span>
          <span className="text-[#5D5A53] tabular-nums">· Complete in {progress.elapsedLabel}</span>
        </div>
        <button
          type="button"
          className="text-[11px] font-semibold text-[#0F6E4F] underline decoration-[#0F6E4F]/40"
          onClick={() => setExpanded(true)}
        >
          Show details
        </button>
      </section>
    );
  }

  return (
    <section
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className={cn(
        "card mt-5 overflow-hidden border-[#E5E2DC] bg-[#FAF9F7] p-5 text-[#111214]",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0F6E4F]">
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 rounded-full bg-[#0F6E4F]",
                isRunning && "animate-pulse",
              )}
            />
            Live action
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#6B6861]">{title}</p>
          <h3 className="mt-2 font-serif text-lg leading-snug text-[#111214]">
            {progress.currentStageLabel}
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#5D5A53]">
            {progress.detailNote}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="inline-flex items-center rounded-full border border-[#BFDCCF] bg-[#EAF3EE] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#0F6E4F]">
            {progress.isComplete ? "Complete" : `Est. ${progress.etaLabel}`}
          </span>
          <span className="text-[11px] font-medium tabular-nums text-[#6B6861]">
            Elapsed {progress.elapsedLabel}
          </span>
        </div>
      </div>

      <div
        className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#EDEAE4]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.progressPercent}
        aria-label={`${title}: ${progress.currentStageLabel}`}
      >
        <span
          className="block h-full rounded-full bg-[#0F6E4F] transition-[width] duration-700 ease-out"
          style={{ width: `${progress.progressPercent}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tabular-nums text-[#111214]">
          {progress.progressPercent}% complete
        </span>
        {progress.canCancel ? (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={progress.cancel}
          >
            Cancel
          </button>
        ) : compactOnComplete && progress.isComplete ? (
          <button
            type="button"
            className="text-[11px] font-semibold text-[#6B6861] underline"
            onClick={() => setExpanded(false)}
          >
            Collapse
          </button>
        ) : (
          <span className="text-[11px] text-[#6B6861]">
            Timing adapts as each step finishes.
          </span>
        )}
      </div>
    </section>
  );
}
