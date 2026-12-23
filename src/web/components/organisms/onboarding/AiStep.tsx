import { ConnectionForm } from "@/components/organisms/agatha-chat/ConnectionForm";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { StepLayout } from "./StepLayout";

export function AiStep({
  onConnected,
  onLater,
  onBack,
}: {
  onConnected: () => void;
  onLater: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  return (
    <StepLayout
      segment={6}
      title={t("onboarding.ai.title")}
      description={t("onboarding.ai.description")}
      onBack={onBack}
    >
      <ConnectionForm
        onSaved={async ({ provider, baseUrl, model }) => {
          await api.testAiConnection({ provider, baseUrl, model });
          onConnected();
        }}
      />
      <Button variant="ghost" onClick={onLater}>
        {t("onboarding.ai.later")}
      </Button>
    </StepLayout>
  );
}
