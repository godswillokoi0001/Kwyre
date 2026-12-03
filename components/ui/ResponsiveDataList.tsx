import { cn } from "@/lib/cn";

export function ResponsiveDataList({
  desktop,
  mobile,
  className,
}: {
  desktop: React.ReactNode;
  mobile: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(className)}>
      <div className="hidden md:block">{desktop}</div>
      <div className="md:hidden">{mobile}</div>
    </div>
  );
}