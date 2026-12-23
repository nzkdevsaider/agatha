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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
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
import { fv, useZodForm } from "@/lib/zod-form";
import { EyeIcon, EyeOffIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useI18n } from "../../../i18n";
import { type AiModelView, type AiProvider, type AiPublicConfigView, api } from "../../../lib/api";

interface ProviderFields {
  baseUrl: string;
  model: string;
}

const connectionSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1, "validation.required")
    .url("ai.validation.url")
    .refine((value) => /^https?:\/\//i.test(value), "ai.validation.url"),
  model: fv.text(200),
  apiKey: z
    .string()
    .trim()
    .transform((value) => value || undefined),
});

const API_KEY_REVEAL_MS = 3000;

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

export function ConnectionForm({
  hasHistory = false,
  onClearHistory,
  onSaved,
}: {
  hasHistory?: boolean;
  onClearHistory?: () => void;
  onSaved?: (config: AiPublicConfigView) => Promise<void>;
}) {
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
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const hideApiKeyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const form = useZodForm(connectionSchema, { baseUrl, model, apiKey });

  const [models, setModels] = useState<{ items: AiModelView[]; error?: string } | null>(null);
  const listed = provider !== "custom";

  const loadModels = useCallback(
    async (draft: { provider: AiProvider; baseUrl: string; apiKey?: string }) => {
      setModels(null);
      if (draft.provider === "custom") return;
      setModels(
        await api
          .listAiModels(draft)
          .catch((err) => ({ items: [], error: err instanceof Error ? err.message : "" })),
      );
    },
    [],
  );

  useEffect(() => () => clearTimeout(hideApiKeyTimer.current), []);

  function revealApiKey() {
    clearTimeout(hideApiKeyTimer.current);
    setApiKeyVisible(true);
    hideApiKeyTimer.current = setTimeout(() => setApiKeyVisible(false), API_KEY_REVEAL_MS);
  }

  const providerItems = PROVIDERS.map((value) => ({ value, label: t(`ai.provider.${value}`) }));

  const applyConfig = useCallback(
    (next: AiPublicConfigView) => {
      setConfig(next);
      setProvider(next.provider);
      setBaseUrl(next.baseUrl);
      setModel(next.model);
      setRedactPii(next.redactPii);
      setApiKey("");
      void loadModels({ provider: next.provider, baseUrl: next.baseUrl });
    },
    [loadModels],
  );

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
    form.edit("baseUrl");
    form.edit("model");
    void loadModels({ provider: next, baseUrl: fields.baseUrl });
  }

  async function handleSave(values: z.output<typeof connectionSchema>) {
    setError(null);
    setSaving(true);
    try {
      const updated = await api.updateAiConfig({
        provider,
        baseUrl: values.baseUrl,
        model: values.model,
        redactPii,
        apiKey: values.apiKey,
      });
      applyConfig(updated);
      if (onSaved) await onSaved(updated);
      else toast.add({ title: t("manage.savedNotice"), type: "success" });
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
      const res = await api.testAiConnection({
        provider,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        apiKey: apiKey.trim() || undefined,
      });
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
  const reloadModels = () =>
    void loadModels({ provider, baseUrl: baseUrl.trim(), apiKey: apiKey.trim() || undefined });
  const selected = models?.items.find((item) => item.id === model);
  const modelNote = !listed
    ? t("ai.modelUnverified")
    : !models
      ? t("ai.modelsLoading")
      : models.error
        ? t("ai.modelsFailed", { error: models.error })
        : selected?.vision === true
          ? t("ai.modelVision")
          : selected?.vision === false
            ? t("ai.modelTextOnly")
            : t("ai.modelUnverified");
  const capabilityOf = (item: AiModelView) =>
    item.tools === false
      ? t("ai.modelNoTools")
      : item.vision === true
        ? t("ai.modelVision")
        : item.vision === false
          ? t("ai.modelTextOnly")
          : "";

  return (
    <form
      ref={form.formRef}
      noValidate
      onSubmit={form.handleSubmit(handleSave)}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
    >
      <FieldGroup>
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
              <SelectValue placeholder={t("ai.providerPlaceholder")} />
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

        <Field data-invalid={form.invalid("baseUrl")}>
          <FieldLabel htmlFor={form.field("baseUrl").id}>{t("ai.baseUrlLabel")}</FieldLabel>
          <Input
            {...form.field("baseUrl")}
            type="url"
            required
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            placeholder={t("ai.baseUrlPlaceholder")}
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            onBlur={reloadModels}
          />
          <FieldError id={form.errorId("baseUrl")}>{form.error("baseUrl")}</FieldError>
        </Field>

        <Field data-invalid={form.invalid("model")}>
          <FieldLabel htmlFor={form.field("model").id}>{t("ai.modelLabel")}</FieldLabel>
          {listed && models && models.items.length > 0 ? (
            <Combobox
              items={models.items.map((item) => item.id)}
              value={model}
              onValueChange={(next) => {
                if (next !== null) setModel(next);
              }}
            >
              <ComboboxInput
                {...form.field("model")}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                className="w-full"
              />
              <ComboboxContent>
                <ComboboxEmpty>{t("ai.modelsEmpty")}</ComboboxEmpty>
                <ComboboxList>
                  {(id: string) => {
                    const item = models.items.find((candidate) => candidate.id === id);
                    return (
                      <ComboboxItem key={id} value={id} disabled={item?.tools === false}>
                        <span className="min-w-0 flex-1 truncate">{id}</span>
                        <span className="text-xs text-muted-foreground">
                          {item && capabilityOf(item)}
                        </span>
                      </ComboboxItem>
                    );
                  }}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          ) : (
            <Input
              {...form.field("model")}
              type="text"
              required
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              placeholder={t("ai.modelPlaceholder")}
              value={model}
              onChange={(event) => setModel(event.target.value)}
            />
          )}
          <FieldDescription>{modelNote}</FieldDescription>
          <FieldError id={form.errorId("model")}>{form.error("model")}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor={form.field("apiKey").id}>{t("ai.apiKeyLabel")}</FieldLabel>
          <InputGroup>
            <InputGroupInput
              {...form.field("apiKey")}
              type={apiKeyVisible ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              placeholder={hasApiKey ? t("ai.apiKeySavedPlaceholder") : t("ai.apiKeyPlaceholder")}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              onBlur={() => apiKey.trim() && reloadModels()}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={t("ai.showApiKey")}
                aria-pressed={apiKeyVisible}
                disabled={!apiKey}
                onClick={revealApiKey}
              >
                {apiKeyVisible ? <EyeOffIcon /> : <EyeIcon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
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

        {onClearHistory && (
          <Field className="border-t pt-6">
            <FieldLabel>{t("ai.historyTitle")}</FieldLabel>
            <FieldDescription>{t("ai.historyDescription")}</FieldDescription>
            <AlertDialog>
              <AlertDialogTrigger
                render={<Button type="button" variant="destructive" className="w-fit" />}
                disabled={!hasHistory}
              >
                <Trash2Icon data-icon="inline-start" aria-hidden="true" />
                {t("ai.clearHistoryBtn")}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("ai.clearHistoryTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("ai.clearHistoryBody")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("ai.clearHistoryCancel")}</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={onClearHistory}>
                    {t("ai.clearHistoryConfirm")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </Field>
        )}
      </FieldGroup>
    </form>
  );
}
