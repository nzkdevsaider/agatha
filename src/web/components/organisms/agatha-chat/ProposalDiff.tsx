import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { ChevronDownIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useState } from "react";
import { useI18n } from "../../../i18n";
import { type ProposalChangeView, api } from "../../../lib/api";

const KIND_LABEL = {
  rename: "ai.diff.rename",
  merge: "ai.diff.merge",
  assign: "ai.diff.assign",
  balance: "ai.diff.balance",
  createBank: "ai.diff.createBank",
  updateBank: "ai.diff.updateBank",
  createAccount: "ai.diff.createAccount",
  updateAccount: "ai.diff.updateAccount",
} as const;

const MotionChevronDown = motion.create(ChevronDownIcon);

export function ProposalDiff({ proposalId }: { proposalId: string }) {
  const { t, tc } = useI18n();
  const [open, setOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const [changes, setChanges] = useState<ProposalChangeView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const panelId = `diff-${proposalId}`;

  const load = useCallback(async () => {
    try {
      setChanges((await api.getProposalChanges(proposalId)).items);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [proposalId]);
  useCatalogRefresh(
    useCallback(() => {
      if (open) void load();
    }, [open, load]),
  );

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void load();
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="self-start px-1"
      >
        <MotionChevronDown
          data-icon="inline-start"
          aria-hidden="true"
          initial={false}
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
        />
        {open ? t("ai.diff.hide") : t("ai.diff.show")}
      </Button>
      {open && (
        <section
          id={panelId}
          aria-label={t("ai.diff.show")}
          tabIndex={0}
          className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {failed && <p className="text-xs text-destructive">{t("ai.diff.failed")}</p>}
          {!failed && !changes && <Spinner aria-label={t("ai.diff.loading")} />}
          {changes && (
            <>
              <p className="text-xs text-muted-foreground">{tc("ai.diff.count", changes.length)}</p>
              <ul className="flex flex-col gap-1.5 font-mono text-xs">
                {changes.map((change, index) => (
                  <li key={`${change.kind}-${index}`} className="overflow-hidden rounded-md border">
                    <p className="bg-muted px-2 py-1 font-sans text-muted-foreground [overflow-wrap:anywhere]">
                      {t(KIND_LABEL[change.kind])}
                      {change.subject && ` · ${change.subject}`}
                    </p>
                    <p className="bg-destructive/10 px-2 py-0.5 text-destructive [overflow-wrap:anywhere]">
                      <span aria-hidden="true">- </span>
                      <span className="sr-only">{t("ai.diff.before")}: </span>
                      {change.before || "—"}
                    </p>
                    <p className="bg-positive/10 px-2 py-0.5 text-positive [overflow-wrap:anywhere]">
                      <span aria-hidden="true">+ </span>
                      <span className="sr-only">{t("ai.diff.after")}: </span>
                      {change.after}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
