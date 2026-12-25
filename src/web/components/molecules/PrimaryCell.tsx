import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export function CellDetail({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "flex flex-wrap gap-x-3 text-muted-foreground text-xs tabular-nums [overflow-wrap:anywhere]",
        className,
      )}
    >
      {children}
    </span>
  );
}

interface PrimaryCellProps {
  title: ReactNode;
  badges?: ReactNode;
  children?: ReactNode;
}

export function PrimaryCell({ title, badges, children }: PrimaryCellProps) {
  return (
    <div className="flex min-w-0 max-w-96 flex-col gap-0.5 whitespace-normal">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="font-medium [overflow-wrap:anywhere]">{title}</span>
        {badges}
      </div>
      {children}
    </div>
  );
}
