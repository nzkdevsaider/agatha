import {
  CreditCard,
  CreditCardChip,
  CreditCardFront,
  CreditCardName,
  CreditCardNumber,
  CreditCardServiceProvider,
} from "@/components/molecules/credit-card";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type CreditCardStatusView,
  type DashboardView,
  api,
} from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { cn } from "@/lib/utils";
import { CreditCard as CreditCardIcon, EllipsisVertical, Plus, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { BankFilter, matchesBankFilter } from "../../components/molecules/BankFilter";
import { CardDialog, type CardDialogTarget } from "../../components/organisms/cards/CardDialog";
import { ReconcileDialog } from "../../components/organisms/cards/ReconcileDialog";

const NETWORK_ICONS = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "Amex",
  discover: "Discover",
} as const;

function networkIcon(network: string | null) {
  const key = network?.toLowerCase() as keyof typeof NETWORK_ICONS | undefined;
  return key ? NETWORK_ICONS[key] : undefined;
}

function CardVisual({ card }: { card: CardView }) {
  const { secret } = useI18n();
  const icon = networkIcon(card.network);
  const expiry =
    card.expiryMonth && card.expiryYear
      ? `${String(card.expiryMonth).padStart(2, "0")}/${String(card.expiryYear).slice(-2)}`
      : null;
  return (
    <CreditCard className="text-primary-foreground" aria-hidden="true">
      <CreditCardFront className="bg-primary" safeArea={18}>
        <CreditCardName className="absolute top-0 left-0 max-w-[75%] truncate text-sm">
          {secret(card.bank ?? card.label)}
        </CreditCardName>
        <CreditCardChip />
        <div className="absolute bottom-0 left-0 flex flex-col gap-1">
          <CreditCardNumber className="text-base tabular-nums tracking-widest">
            •••• {secret(card.last4) ?? "····"}
          </CreditCardNumber>
          {(card.holderName || expiry) && (
            <p className="max-w-[60cqw] truncate font-mono text-xs uppercase opacity-80">
              {[secret(card.holderName), expiry].filter(Boolean).join("  ")}
            </p>
          )}
        </div>
        {icon && <CreditCardServiceProvider type={icon} format="logo" />}
      </CreditCardFront>
    </CreditCard>
  );
}

interface CardTileProps {
  card: CardView;
  status: CreditCardStatusView | undefined;
  onEdit: () => void;
  onReconcile: () => void;
  onToggleActive: () => void;
}

function CardTile({ card, status, onEdit, onReconcile, onToggleActive }: CardTileProps) {
  const { t, money, date, secret } = useI18n();
  return (
    <Card
      className={cn(
        !card.isActive && "opacity-60",
        card.isExpired && "bg-destructive/5 ring-2 ring-destructive",
      )}
    >
      <CardHeader>
        <CardTitle className="truncate" title={secret(card.label)}>
          {secret(card.label)}
        </CardTitle>
        <CardDescription className="flex flex-col gap-1.5">
          {card.description !== "" && (
            <p className="line-clamp-2 break-words" title={secret(card.description)}>
              {secret(card.description)}
            </p>
          )}
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{t(`cards.kind.${card.kind}`)}</Badge>
            {!card.isActive && <Badge variant="outline">{t("cards.inactive")}</Badge>}
            {card.isExpired && <Badge variant="destructive">{t("cards.expired")}</Badge>}
          </span>
        </CardDescription>
        <CardAction>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("cards.actionsFor", { name: card.label })}
                />
              }
            >
              <EllipsisVertical aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onEdit}>{t("cards.edit")}</DropdownMenuItem>
                {card.kind === "credit" && card.isActive && (
                  <DropdownMenuItem onClick={onReconcile}>{t("cards.reconcile")}</DropdownMenuItem>
                )}
                <DropdownMenuItem
                  render={(props) => (
                    <a {...props} href={`#/movements?cardId=${encodeURIComponent(card.id)}`} />
                  )}
                >
                  {t("cards.movements")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant={card.isActive ? "destructive" : "default"}
                  onClick={onToggleActive}
                >
                  {card.isActive ? t("cards.deactivate") : t("cards.reactivate")}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
      <CardContent>
        <CardVisual card={card} />
      </CardContent>
      <CardFooter className="flex flex-col items-start gap-1">
        {card.credit ? (
          <>
            <p className="flex w-full items-baseline justify-between gap-2">
              <span className="text-muted-foreground">{t("cards.debt")}</span>
              <span className="font-semibold tabular-nums">
                {card.credit.limitCents != null
                  ? t("cards.debtOfLimit", {
                      debt: money(card.credit.debtCents),
                      limit: money(card.credit.limitCents),
                    })
                  : money(card.credit.debtCents)}
              </span>
            </p>
            {status && (
              <p className="text-muted-foreground text-xs tabular-nums">
                {t("cards.dueOn", { date: date(status.cycle.nextPaymentDueDate) })} ·{" "}
                {t("cards.closesOn", { date: date(status.cycle.currentStatementClose) })}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="flex w-full items-baseline justify-between gap-2">
              <span className="text-muted-foreground">{t("cards.balance")}</span>
              <span className="font-semibold tabular-nums">{money(card.balanceCents)}</span>
            </p>
            <p
              className="max-w-full truncate text-muted-foreground text-xs"
              title={secret(card.accountName)}
            >
              {t("cards.drawsFrom", { account: secret(card.accountName) })}
            </p>
          </>
        )}
        {card.credit?.overLimit && (
          <Alert variant="destructive" className="mt-2">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>{t("cards.overLimitWarning")}</AlertDescription>
          </Alert>
        )}
        {card.isExpired && (
          <Alert variant="destructive" className="mt-2">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>{t("cards.expiredWarning")}</AlertDescription>
          </Alert>
        )}
      </CardFooter>
    </Card>
  );
}

interface CardsPageProps {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}

export function CardsPage({ dashboard, onMutated }: CardsPageProps) {
  const { t } = useI18n();
  const [cards, setCards] = useState<CardView[] | null>(null);
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogTarget, setDialogTarget] = useState<CardDialogTarget | null>(null);
  const [reconciling, setReconciling] = useState<CardView | null>(null);
  const [deactivating, setDeactivating] = useState<CardView | null>(null);
  const [bankFilter, setBankFilter] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [cardList, accountList] = await Promise.all([api.getCards(), api.getAccounts()]);
      setCards(cardList.items);
      setAccounts(accountList.items);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("cards.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useCatalogRefresh(load);

  async function refresh(message: string) {
    await Promise.all([load(), onMutated()]);
    toast.add({ title: message, type: "success" });
  }

  async function setActive(card: CardView, isActive: boolean) {
    try {
      await api.updateCard(card.id, { isActive });
      await refresh(t("cards.saved"));
    } catch (err) {
      toast.add({
        title: err instanceof Error ? err.message : t("cards.saveFailed"),
        type: "error",
      });
    }
  }

  const visibleCards = (cards ?? []).filter((card) => matchesBankFilter(card.bank, bankFilter));

  const statusFor = (card: CardView) =>
    dashboard.creditCards.find((status) => status.accountId === card.accountId);

  return (
    <section aria-labelledby="cards-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cards-title" className="font-semibold text-base">
          {t("common.cardsList")}
        </h2>
        {cards && cards.length > 0 && (
          <Button onClick={() => setDialogTarget("create")}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("cards.new")}
          </Button>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {cards === null && !loadError && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1].map((index) => (
            <Skeleton key={index} className="h-80 rounded-xl" />
          ))}
        </div>
      )}

      {cards?.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CreditCardIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("cards.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("cards.emptyBody")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setDialogTarget("create")}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("cards.new")}
            </Button>
          </EmptyContent>
        </Empty>
      )}

      {cards && cards.length > 0 && (
        <div className="max-w-xs">
          <BankFilter id="cards-bank-filter" value={bankFilter} onChange={setBankFilter} />
        </div>
      )}

      {cards && cards.length > 0 && visibleCards.length === 0 && (
        <p className="text-muted-foreground text-sm">{t("banks.filter.empty")}</p>
      )}

      {cards && visibleCards.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[...visibleCards]
            .sort((a, b) => Number(b.isActive) - Number(a.isActive))
            .map((card) => (
              <CardTile
                key={card.id}
                card={card}
                status={statusFor(card)}
                onEdit={() => setDialogTarget(card)}
                onReconcile={() => setReconciling(card)}
                onToggleActive={() =>
                  card.isActive ? setDeactivating(card) : void setActive(card, true)
                }
              />
            ))}
        </div>
      )}

      <CardDialog
        target={dialogTarget}
        accounts={accounts}
        onClose={() => setDialogTarget(null)}
        onSaved={async () => {
          setDialogTarget(null);
          await refresh(t("cards.saved"));
        }}
      />

      <ReconcileDialog
        card={reconciling}
        status={reconciling ? statusFor(reconciling) : undefined}
        onClose={() => setReconciling(null)}
        onReconciled={async () => {
          setReconciling(null);
          await refresh(t("cards.reconciled"));
        }}
      />

      <AlertDialog
        open={deactivating !== null}
        onOpenChange={(open) => !open && setDeactivating(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("cards.deactivateTitle", { name: deactivating?.label ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("cards.deactivateBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cards.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const card = deactivating;
                setDeactivating(null);
                if (card) void setActive(card, false);
              }}
            >
              {t("cards.deactivate")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
