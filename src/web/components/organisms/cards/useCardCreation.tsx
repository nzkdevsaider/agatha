import { CreateOption } from "@/components/molecules/CreateOption";
import { useCreation } from "@/hooks/use-creation";
import { useI18n } from "@/i18n";
import type { AccountView, CardView } from "@/lib/api";
import { useCallback } from "react";
import { CardDialog } from "./CardDialog";

const CREATE_CARD = "__create:card__";

export function useCardCreation(accounts: AccountView[]) {
  const { t } = useI18n();
  const creation = useCreation<CardView>(CREATE_CARD);
  const { handler } = creation;

  const onValueChange = useCallback(
    (change: (next: string | null) => void, created: (id: string) => void = (id) => change(id)) =>
      handler(change, (card) => created(card.id)),
    [handler],
  );

  return {
    onValueChange,
    option: <CreateOption value={CREATE_CARD} label={t("cards.createOption")} />,
    dialog: (
      <CardDialog
        target={creation.open ? "create" : null}
        accounts={accounts}
        onClose={creation.close}
        onSaved={creation.saved}
      />
    ),
  };
}
