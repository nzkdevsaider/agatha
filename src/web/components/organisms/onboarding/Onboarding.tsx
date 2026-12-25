import { AccountForm } from "@/components/organisms/accounts/AccountDialog";
import { BankForm } from "@/components/organisms/banks/BankDialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useState } from "react";
import { AiStep } from "./AiStep";
import { CategoriesStep } from "./CategoriesStep";
import { CurrencyStep } from "./CurrencyStep";
import { DoneStep } from "./DoneStep";
import { FirstCardStep } from "./FirstCardStep";
import { ObligationsStep } from "./ObligationsStep";
import { PreferencesStep } from "./PreferencesStep";
import { StepLayout } from "./StepLayout";
import { ONBOARDING_KEY, type Step, resolveStep } from "./steps";

function focusFirstField(node: HTMLDivElement | null) {
  node?.querySelector("input")?.focus();
}

export function Onboarding({ onDone }: { onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step | null>(null);
  const [bank, setBank] = useState("");

  useEffect(() => {
    const stored = window.localStorage.getItem(ONBOARDING_KEY);
    Promise.all([api.getAccounts(), api.getBanks()])
      .then(([accounts, banks]) =>
        setStep(
          resolveStep(stored, {
            hasAccount: accounts.items.length > 0,
            hasBank: banks.items.length > 0,
          }),
        ),
      )
      .catch(() => setStep("currency"));
  }, []);

  useEffect(() => {
    if (step) window.localStorage.setItem(ONBOARDING_KEY, step);
  }, [step]);

  function finish() {
    window.localStorage.removeItem(ONBOARDING_KEY);
    void onDone();
  }

  function renderStep(current: Step) {
    switch (current) {
      case "currency":
        return <CurrencyStep onDone={() => setStep("bank")} />;
      case "bank":
        return (
          <StepLayout
            segment={2}
            onBack={() => setStep("currency")}
            title={t("onboarding.bank.title")}
            description={t("onboarding.bank.description")}
          >
            <div ref={focusFirstField}>
              <BankForm
                bank={null}
                initialName={bank}
                onSaved={async (saved) => {
                  setBank(saved.name);
                  setStep("account");
                }}
                secondary={
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setBank("");
                      setStep("account");
                    }}
                  >
                    {t("onboarding.skipBank")}
                  </Button>
                }
              />
            </div>
          </StepLayout>
        );
      case "account":
        return (
          <StepLayout
            segment={3}
            title={t("onboarding.account.title")}
            description={t("onboarding.account.description")}
            onBack={() => setStep("bank")}
          >
            <div ref={focusFirstField}>
              <AccountForm
                account={null}
                initialBank={bank}
                onSaved={async () => setStep("categories")}
                secondary={<span />}
              />
            </div>
          </StepLayout>
        );
      case "categories":
        return <CategoriesStep onDone={() => setStep("obligations")} />;
      case "obligations":
        return (
          <ObligationsStep
            onBack={() => setStep("categories")}
            onDone={() => setStep("preferences")}
          />
        );
      case "preferences":
        return (
          <PreferencesStep onBack={() => setStep("obligations")} onDone={() => setStep("ai")} />
        );
      case "ai":
        return (
          <AiStep
            onBack={() => setStep("preferences")}
            onConnected={() => setStep("card")}
            onLater={() => setStep("done")}
          />
        );
      case "card":
        return <FirstCardStep onDone={() => setStep("done")} />;
      case "done":
        return <DoneStep onDone={finish} />;
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex min-h-dvh flex-col items-center overflow-x-hidden bg-background p-4 py-8">
        {step === null ? (
          <Spinner className="my-auto" />
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              className="my-auto w-full"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.15 }}
            >
              {renderStep(step)}
            </motion.div>
          </AnimatePresence>
        )}
      </main>
    </MotionConfig>
  );
}
