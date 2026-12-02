import type { ChapterStatus, EbookStatus } from "@/lib/types";
import { cn } from "@/lib/cn";

const PROJECT_LABELS: Record<EbookStatus, string> = {
  researching: "Researching",
  planned: "Planned",
  writing: "Writing",
  designed: "Designed",
  ready: "Ready",
};

const PROJECT_STYLES: Record<EbookStatus, string> = {
  researching: "border-[#DCD3C2] bg-[#F7F1E4] text-[#7A5A25]",
  planned: "border-[#CFE0D7] bg-[#EEF5F1] text-accent",
  writing: "border-[#CFE0D7] bg-[#EEF5F1] text-accent",
  designed: "border-[#C9D9E8] bg-[#EEF3F8] text-[#2C5B7C]",
  ready: "border-[#BFDCCF] bg-accentSoft text-accent",
};

export function StatusBadge({ status, className }: { status: EbookStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold",
        PROJECT_STYLES[status],
        className,
      )}
    >
      {PROJECT_LABELS[status]}
    </span>
  );
}

const CHAPTER_STYLES: Record<ChapterStatus, string> = {
  pending: "border-line bg-[#F6F4F0] text-muted",
  writing: "border-[#DCD3C2] bg-[#F7F1E4] text-[#7A5A25]",
  done: "border-[#BFDCCF] bg-accentSoft text-accent",
};

export function ChapterBadge({ status }: { status: ChapterStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        CHAPTER_STYLES[status],
      )}
    >
      {status === "done" ? "Written" : status === "writing" ? "Writing" : "Pending"}
    </span>
  );
}
