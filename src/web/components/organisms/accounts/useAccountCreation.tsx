import { CreateOption } from "@/components/molecules/CreateOption";
import { useCreation } from "@/hooks/use-creation";
import { useI18n } from "@/i18n";
import type { AccountView } from "@/lib/api";
import { useCallback } from "react";
import { AccountDialog } from "./AccountDialog";

const CREATE_ACCOUNT = "__create:account__";

export function useAccountCreation() {
  const { t } = useI18n();
  const creation = useCreation<AccountView>(CREATE_ACCOUNT);
  const { handler } = creation;

  const onValueChange = useCallback(
    (change: (next: string | null) => void, created: (id: string) => void = (id) => change(id)) =>
      handler(change, (account) => created(account.id)),
    [handler],
  );

  return {
    onValueChange,
    option: <CreateOption value={CREATE_ACCOUNT} label={t("accounts.createOption")} />,
    dialog: (
      <AccountDialog
        target={creation.open ? "create" : null}
        onClose={creation.close}
        onSaved={creation.saved}
      />
    ),
  };
}
