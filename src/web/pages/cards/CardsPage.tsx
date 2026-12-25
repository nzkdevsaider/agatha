import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { RowActions } from "@/components/molecules/RowActions";
import {
  CreditCard,
  CreditCardChip,
  CreditCardFront,
  CreditCardName,
  CreditCardNumber,
  CreditCardServiceProvider,
} from "@/components/molecules/credit-card";
import { ScreenTemplate } from "@/components/templates/ScreenTemplate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import {
  type AccountView,
  type CardView,
  type CreditCardStatusView,
  type DashboardView,
  api,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { CreditCard as CreditCardIcon, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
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
    <article className={cn("flex min-w-0 flex-col gap-3", !card.isActive && "opacity-60")}>
      <div className={cn("rounded-xl", card.isExpired && "ring-2 ring-destructive")}>
        <CardVisual card={card} />
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="truncate font-medium" title={secret(card.label)}>
            {secret(card.label)}
          </h3>
          {card.description !== "" && (
            <p
              className="line-clamp-2 break-words text-muted-foreground text-sm"
              title={secret(card.description)}
            >
              {secret(card.description)}
            </p>
          )}
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{t(`cards.kind.${card.kind}`)}</Badge>
            {!card.isActive && <Badge variant="outline">{t("cards.inactive")}</Badge>}
            {card.isExpired && <Badge variant="destructive">{t("cards.expired")}</Badge>}
          </span>
        </div>
        <RowActions
          label={t("cards.actionsFor", { name: card.label })}
          groups={[
            [
              { label: t("cards.edit"), onSelect: onEdit },
              ...(card.kind === "credit" && card.isActive
                ? [{ label: t("cards.reconcile"), onSelect: onReconcile }]
                : []),
              {
                label: t("cards.movements"),
                href: `#/movements?cardId=${encodeURIComponent(card.id)}`,
              },
            ],
            [
              {
                label: card.isActive ? t("cards.deactivate") : t("cards.reactivate"),
                destructive: card.isActive,
                onSelect: onToggleActive,
              },
            ],
          ]}
        />
      </div>
      <div className="flex flex-col gap-1 border-t pt-3 text-sm">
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
              <p className="flex flex-wrap justify-between gap-x-3 text-muted-foreground text-xs tabular-nums">
                <span>{t("cards.dueOn", { date: date(status.cycle.nextPaymentDueDate) })}</span>
                <span>
                  {t("cards.closesOn", { date: date(status.cycle.currentStatementClose) })}
                </span>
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
      </div>
    </article>
  );
}

interface CardsPageProps {
  dashboard: DashboardView;
  onMutated: () => Promise<void>;
}

async function fetchCards() {
  const [cards, accounts] = await Promise.all([api.getCards(), api.getAccounts()]);
  return { cards: cards.items, accounts: accounts.items };
}

export function CardsPage({ dashboard, onMutated }: CardsPageProps) {
  const { t, money } = useI18n();
  const { data, error, reload } = useResource(fetchCards, t("cards.loadFailed"));
  const cards = data?.cards ?? null;
  const accounts = data?.accounts ?? [];
  const [dialogTarget, setDialogTarget] = useState<CardDialogTarget | null>(null);
  const [reconciling, setReconciling] = useState<CardView | null>(null);
  const [deactivating, setDeactivating] = useState<CardView | null>(null);
  const [bankFilter, setBankFilter] = useState<string | null>(null);

  async function refresh(message: string) {
    await Promise.all([reload(), onMutated()]);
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

  const creditDebtCents = visibleCards.reduce(
    (sum, card) => sum + (card.isActive ? (card.credit?.debtCents ?? 0) : 0),
    0,
  );

  const statusFor = (card: CardView) =>
    dashboard.creditCards.find((status) => status.accountId === card.accountId);

  const newButton = (
    <Button onClick={() => setDialogTarget("create")}>
      <Plus data-icon="inline-start" aria-hidden="true" />
      {t("cards.new")}
    </Button>
  );

  return (
    <>
      <ScreenTemplate
        title={t("common.cardsList")}
        figure={money(creditDebtCents)}
        figureLabel={t("cards.totalDebt")}
        actions={newButton}
        error={error}
        loading={cards === null}
        skeleton={
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1].map((index) => (
              <Skeleton key={index} className="h-80 rounded-xl" />
            ))}
          </div>
        }
        empty={
          cards?.length === 0
            ? {
                icon: CreditCardIcon,
                title: t("cards.emptyTitle"),
                description: t("cards.emptyBody"),
                action: newButton,
              }
            : null
        }
      >
        <div className="max-w-xs">
          <BankFilter id="cards-bank-filter" value={bankFilter} onChange={setBankFilter} />
        </div>

        {visibleCards.length === 0 && (
          <p className="text-muted-foreground text-sm">{t("banks.filter.empty")}</p>
        )}

        {visibleCards.length > 0 && (
          <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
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
      </ScreenTemplate>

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

      <ConfirmDialog
        open={deactivating !== null}
        title={t("cards.deactivateTitle", { name: deactivating?.label ?? "" })}
        description={t("cards.deactivateBody")}
        confirmLabel={t("cards.deactivate")}
        onConfirm={() => {
          const card = deactivating;
          setDeactivating(null);
          if (card) void setActive(card, false);
        }}
        onClose={() => setDeactivating(null)}
      />
    </>
  );
}
