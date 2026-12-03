import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  subtitle,
  primary,
  secondary,
  more,
  className,
}: {
  title: string;
  subtitle?: string;
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  more?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {title}
        </h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {secondary}
        {more}
        {primary}
      </div>
    </div>
  );
}