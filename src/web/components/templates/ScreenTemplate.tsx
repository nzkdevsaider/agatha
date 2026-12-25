import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

export interface ScreenEmpty {
  icon: LucideIcon;
  title?: string;
  description: string;
  action?: ReactNode;
}

interface ScreenTemplateProps {
  title: string;
  figure?: string;
  figureLabel?: string;
  actions?: ReactNode;
  error?: string | null;
  loading?: boolean;
  skeleton?: ReactNode;
  empty?: ScreenEmpty | null;
  children?: ReactNode;
}

export function ScreenTemplate({
  title,
  figure,
  figureLabel,
  actions,
  error,
  loading = false,
  skeleton,
  empty,
  children,
}: ScreenTemplateProps) {
  const titleId = useId();
  const ready = !loading && !empty;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="font-medium text-muted-foreground text-sm">
            {title}
          </h2>
          {ready && figure !== undefined && (
            <p className="flex flex-wrap items-baseline gap-x-3" aria-live="polite">
              <span className="font-semibold text-3xl tabular-nums [overflow-wrap:anywhere]">
                {figure}
              </span>
              <span className="text-muted-foreground text-sm tabular-nums">{figureLabel}</span>
            </p>
          )}
        </div>
        {ready && actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading && !error && (skeleton ?? <Skeleton className="h-48 rounded-lg" />)}

      {!loading && empty && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <empty.icon aria-hidden="true" />
            </EmptyMedia>
            {empty.title && <EmptyTitle>{empty.title}</EmptyTitle>}
            <EmptyDescription>{empty.description}</EmptyDescription>
          </EmptyHeader>
          {empty.action && <EmptyContent>{empty.action}</EmptyContent>}
        </Empty>
      )}

      {ready && children}
    </section>
  );
}
