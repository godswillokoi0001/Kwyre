import Link from "next/link";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-2.5"
      aria-label="Kwyre home"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-ink text-[13px] font-bold text-canvas">
        K
      </span>
      <span className="leading-tight">
        <span className="block text-[13px] font-semibold tracking-tight text-ink">Kwyre</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.22em] text-muted">
          {compact ? "Studio" : "Digital Product Suite"}
        </span>
      </span>
    </Link>
  );
}