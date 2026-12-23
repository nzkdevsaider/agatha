import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { CreditCard, Landmark, type LucideIcon, Receipt, Repeat } from "lucide-react";

export const OBLIGATION_KINDS = ["cards", "subscriptions", "services", "accounts"] as const;
export type ObligationKind = (typeof OBLIGATION_KINDS)[number];

const KIND_ICONS: Record<ObligationKind, LucideIcon> = {
  cards: CreditCard,
  subscriptions: Repeat,
  services: Receipt,
  accounts: Landmark,
};

interface ObligationKindDialogProps {
  open: boolean;
  onClose: () => void;
  onPick: (kind: ObligationKind) => void;
}

export function ObligationKindDialog({ open, onClose, onPick }: ObligationKindDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={t("common.close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("obligations.kindTitle")}</DialogTitle>
          <DialogDescription>{t("obligations.kindDescription")}</DialogDescription>
        </DialogHeader>
        <ol className="flex flex-col gap-2">
          {OBLIGATION_KINDS.map((kind) => {
            const Icon = KIND_ICONS[kind];
            return (
              <li key={kind}>
                <Button
                  variant="outline"
                  className="h-auto md:h-auto w-full justify-start gap-3 px-3 py-3 text-left whitespace-normal"
                  onClick={() => onPick(kind)}
                >
                  <Icon aria-hidden="true" className="text-muted-foreground" />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium">{t(`obligations.kind.${kind}`)}</span>
                    <span className="font-normal text-muted-foreground text-xs">
                      {t(`obligations.kind.${kind}.description`)}
                    </span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
