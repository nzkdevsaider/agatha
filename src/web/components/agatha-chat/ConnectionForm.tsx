import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import { type AiProvider, type AiPublicConfigView, api } from "../../lib/api";

interface ProviderFields {
  baseUrl: string;
  model: string;
}

const PROVIDERS: AiProvider[] = ["ollama", "gemini", "custom"];

const PRESETS: Record<AiProvider, ProviderFields> = {
  ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  custom: { baseUrl: "", model: "" },
};

function fieldsFor(config: AiPublicConfigView | null, provider: AiProvider): ProviderFields {
  return config?.profiles?.[provider] ?? PRESETS[provider];
}

export function ConnectionForm() {
  const { t, tc } = useI18n();
  const [config, setConfig] = useState<AiPublicConfigView | null>(null);
  const [provider, setProvider] = useState<AiProvider>("ollama");
  const [baseUrl, setBaseUrl] = useState(PRESETS.ollama.baseUrl);
  const [model, setModel] = useState(PRESETS.ollama.model);
  const [apiKey, setApiKey] = useState("");
  const [redactPii, setRedactPii] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const providerItems = PROVIDERS.map((value) => ({ value, label: t(`ai.provider.${value}`) }));

  const applyConfig = useCallback((next: AiPublicConfigView) => {
    setConfig(next);
    setProvider(next.provider);
    setBaseUrl(next.baseUrl);
    setModel(next.model);
    setRedactPii(next.redactPii);
    setApiKey("");
  }, []);

  useEffect(() => {
    api
      .getAiConfig()
      .then(applyConfig)
      .catch((err) => setError(err instanceof Error ? err.message : t("ai.unknownError")));
  }, [applyConfig, t]);

  function selectProvider(next: AiProvider) {
    const fields = fieldsFor(config, next);
    setProvider(next);
    setBaseUrl(fields.baseUrl);
    setModel(fields.model);
    setApiKey("");
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await api.updateAiConfig({
        provider,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        redactPii,
        apiKey: apiKey.trim() || undefined,
      });
      applyConfig(updated);
      toast.add({ title: t("manage.savedNotice"), type: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("ai.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setError(null);
    setTesting(true);
    try {
      const res = await api.testAiConnection();
      if (res.ok) {
        toast.add({ title: tc("ai.connected", res.availableModels.length), type: "success" });
      } else {
        setError(t("ai.disconnected", { error: res.error ?? t("ai.unknownError") }));
      }
    } catch (err) {
      setError(
        t("ai.disconnected", {
          error: err instanceof Error ? err.message : t("ai.unknownError"),
        }),
      );
    } finally {
      setTesting(false);
    }
  }

  const hasApiKey = config?.profiles?.[provider]?.hasApiKey ?? false;

  return (
    <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      <FieldGroup>
        {config && (
          <p className="text-sm text-muted-foreground">
            {t("ai.activeProvider", {
              provider: t(`ai.provider.${config.provider}`),
              model: config.model,
            })}
          </p>
        )}

        <Field>
          <FieldLabel htmlFor="ai-provider">{t("ai.providerLabel")}</FieldLabel>
          <Select
            items={providerItems}
            value={provider}
            onValueChange={(next) => {
              if (next !== null) selectProvider(next);
            }}
          >
            <SelectTrigger id="ai-provider" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {providerItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="ai-base-url">{t("ai.baseUrlLabel")}</FieldLabel>
          <Input
            id="ai-base-url"
            type="url"
            required
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="ai-model">{t("ai.modelLabel")}</FieldLabel>
          <Input
            id="ai-model"
            type="text"
            required
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="ai-api-key">{t("ai.apiKeyLabel")}</FieldLabel>
          <Input
            id="ai-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          {config && (
            <FieldDescription>
              {hasApiKey ? t("ai.apiKeySaved") : t("ai.apiKeyNone")}
            </FieldDescription>
          )}
        </Field>

        <Field orientation="horizontal">
          <Checkbox id="ai-redact-pii" checked={redactPii} onCheckedChange={setRedactPii} />
          <FieldLabel htmlFor="ai-redact-pii" className="font-normal">
            {t("ai.redactPiiLabel")}
          </FieldLabel>
        </Field>

        {error && (
          <Alert variant="destructive">
            <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || testing}>
            {saving && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {saving ? t("ai.saving") : t("ai.saveConfigBtn")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving || testing}
            onClick={() => void handleTest()}
          >
            {testing && <Spinner data-icon="inline-start" aria-hidden="true" />}
            {testing ? t("ai.testing") : t("ai.testConnectionBtn")}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
