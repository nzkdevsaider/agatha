import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { Check, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../../../i18n";
import type { FieldRow } from "./movements";

export type MovementBusyKind = "approve" | "reject" | null;

function FieldList({ rows }: { rows: FieldRow[] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      {rows.flatMap((row) => [
        <dt key={`${row.label}-label`} className="text-muted-foreground">
          {row.label}
        </dt>,
        <dd
          key={`${row.label}-value`}
          className={cn("[overflow-wrap:anywhere]", row.numeric && "tabular-nums")}
        >
          {row.value}
        </dd>,
      ])}
    </dl>
  );
}

export function MovementCard({
  summary,
  accessibleName,
  staleLabel,
  rows,
  balanceLines,
  busyKind,
  disabled,
  approveDisabled = false,
  children,
  onReject,
  onApprove,
}: {
  summary: string;
  accessibleName: string;
  staleLabel?: string;
  rows: FieldRow[];
  balanceLines: string[];
  busyKind: MovementBusyKind;
  disabled: boolean;
  approveDisabled?: boolean;
  children?: ReactNode;
  onReject: () => void;
  onApprove: () => void;
}) {
  const { t } = useI18n();

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="[overflow-wrap:anywhere]">{summary}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {staleLabel && (
          <Alert>
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="[overflow-wrap:anywhere]">{staleLabel}</AlertDescription>
          </Alert>
        )}
        {rows.length > 0 && <FieldList rows={rows} />}
        {balanceLines.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-muted-foreground tabular-nums">
            {balanceLines.map((line) => (
              <li key={line} className="[overflow-wrap:anywhere]">
                {line}
              </li>
            ))}
          </ul>
        )}
        {children}
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="outline" size="sm" disabled={disabled} onClick={onReject}>
          {busyKind === "reject" ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <X data-icon="inline-start" aria-hidden="true" />
          )}
          {busyKind === "reject" ? t("bell.rejecting") : t("bell.reject")}
          <span className="sr-only"> {accessibleName}</span>
        </Button>
        <Button size="sm" disabled={disabled || approveDisabled} onClick={onApprove}>
          {busyKind === "approve" ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <Check data-icon="inline-start" aria-hidden="true" />
          )}
          {busyKind === "approve" ? t("bell.approving") : t("bell.accept")}
          <span className="sr-only"> {accessibleName}</span>
        </Button>
      </CardFooter>
    </Card>
  );
}
