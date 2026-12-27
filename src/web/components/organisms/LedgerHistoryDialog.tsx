import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { type AccountView, ApiError, type LedgerCommitsView, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { HEADER_ACTION_IDS, focusAfterHeaderAction } from "@/lib/header-actions";
import { HistoryIcon } from "lucide-react";
import { useState } from "react";

type Commit = LedgerCommitsView["commits"][number];
type Mode = "drop" | "reset";

interface History extends LedgerCommitsView {
  accounts: AccountView[];
}

const ERROR_KEYS = {
  STALE_HEAD: "history.stale",
  DEPENDENT_COMMIT: "history.dependent",
  CHAIN_BROKEN: "history.broken",
} as const;

export function LedgerHistoryDialog({ onChanged }: { onChanged: () => void }) {
  const { t, tc, money, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<History | null>(null);
  const [target, setTarget] = useState<{ mode: Mode; index: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchHistory() {
    const [ledger, accounts] = await Promise.all([api.getLedgerCommits(), api.getAccounts()]);
    return { ...ledger, accounts: accounts.items };
  }

  useCatalogRefresh(async () => {
    if (!open || confirming) return;
    const next = await fetchHistory().catch(() => null);
    if (!next) return;
    if (next.head !== history?.head) setTarget(null);
    setHistory(next);
  });

  async function load() {
    setHistory(null);
    setTarget(null);
    try {
      setHistory(await fetchHistory());
    } catch {
      setError(t("history.loadFailed"));
    }
  }

  const commits = history?.commits ?? [];
  const removed = !target
    ? []
    : target.mode === "drop"
      ? commits.slice(target.index, target.index + 1)
      : commits.slice(0, target.index);
  const legs = removed.flatMap((commit) => commit.movements);
  const balances = (history?.accounts ?? []).flatMap((account) => {
    const change = legs
      .filter((leg) => leg.accountId === account.id)
      .reduce((sum, leg) => sum + leg.amountCents, 0);
    return change ? [{ account, after: account.balanceCents - change }] : [];
  });
  const verified = history?.verification.ok ?? false;

  async function remove() {
    const operationId = target && commits[target.index]?.operationId;
    if (!target || !operationId || !history?.head) return;
    setError(null);
    try {
      await api.deleteLedgerCommits(target.mode, { operationId, expectedHead: history.head });
      setOpen(false);
      onChanged();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      if (code === "STALE_HEAD") await load();
      setError(t(ERROR_KEYS[code as keyof typeof ERROR_KEYS] ?? "history.failed"));
    }
  }

  const title = (commit: Commit) =>
    [...new Set(commit.movements.map((leg) => leg.description))].join(", ") ||
    t("history.reconciliation");

  const summary = (commit: Commit) => (
    <div className="min-w-0 flex-1 text-sm">
      <p className="truncate font-medium">{title(commit)}</p>
      <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        <code>{commit.hash.slice(0, 7)}</code>
        <span>
          {new Date(commit.createdAt).toLocaleString(locale, {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
        <span>{tc("history.movementCount", new Set(commit.movements.map(movementKey)).size)}</span>
      </p>
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
        if (next) void load();
      }}
    >
      <DialogTrigger
        render={
          <Button
            id={HEADER_ACTION_IDS.history}
            variant="ghost"
            size="icon"
            className="text-muted-foreground @max-md/header:hidden"
            aria-label={t("history.trigger")}
            title={t("history.trigger")}
          />
        }
      >
        <HistoryIcon aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg" finalFocus={focusAfterHeaderAction}>
        <DialogHeader>
          <DialogTitle>{t("history.title")}</DialogTitle>
          <DialogDescription>
            {t(target ? "history.reviewDescription" : "history.description")}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {history && !verified && (
          <Alert variant="destructive">
            <AlertDescription>{t("history.broken")}</AlertDescription>
          </Alert>
        )}
        {verified && commits.length > 0 && (
          <p className="text-xs text-muted-foreground">{t("history.verified")}</p>
        )}
        {history && commits.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("history.empty")}</p>
        )}
        <ul className="-mx-1 flex max-h-[50dvh] flex-col gap-2 overflow-y-auto px-1 tabular-nums">
          {(target ? removed : commits).map((commit, index) => (
            <li
              key={commit.operationId}
              className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
            >
              {summary(commit)}
              {!target && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!verified || index === 0}
                    onClick={() => setTarget({ mode: "reset", index })}
                  >
                    {t("history.reset")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!verified}
                    onClick={() => setTarget({ mode: "drop", index })}
                  >
                    {t("history.drop")}
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
        {target && (
          <>
            <ul aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
              {balances.map(({ account, after }) => (
                <li key={account.id}>
                  {t("history.balanceChange", {
                    account: account.name,
                    before: money(account.balanceCents),
                    after: money(after),
                  })}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="outline" onClick={() => setTarget(null)}>
                {t("history.back")}
              </Button>
              <Button variant="destructive" onClick={() => setConfirming(true)}>
                {tc("history.apply", removed.length)}
              </Button>
            </DialogFooter>
          </>
        )}
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("history.confirmTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("history.confirmDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("history.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  setConfirming(false);
                  void remove();
                }}
              >
                {tc("history.apply", removed.length)}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

const movementKey = (leg: Commit["movements"][number]) => leg.transferGroupId ?? leg.id;
