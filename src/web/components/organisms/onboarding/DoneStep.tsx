import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Confetti } from "./Confetti";
import { StepLayout } from "./StepLayout";
import { PROGRESS_SEGMENTS } from "./steps";

const REDIRECT_SECONDS = 3;

export function DoneStep({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [seconds, setSeconds] = useState(REDIRECT_SECONDS);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  }, [onDone]);

  useEffect(() => {
    if (seconds === 0) {
      finish();
      return;
    }
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds, finish]);

  return (
    <StepLayout
      segment={PROGRESS_SEGMENTS}
      mood="happy"
      title={t("onboarding.done.title")}
      description={t("onboarding.done.description", { seconds })}
    >
      <Confetti />
      <Button size="lg" onClick={finish}>
        {t("onboarding.done.go")}
      </Button>
    </StepLayout>
  );
}
