import Link from "next/link";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-2.5"
      aria-label="Digital Product Suite home"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink text-[13px] font-bold text-canvas">
        DS
      </span>
      <span className="leading-tight">
        <span className="block text-[13px] font-semibold tracking-tight">Digital Product</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">
          {compact ? "Suite" : "Studio"}
        </span>
      </span>
    </Link>
  );
}
