import { DashboardGrid } from "@/components/organisms/dashboard/DashboardGrid";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n";
import { type DashboardView, api } from "@/lib/api";
import { useCatalogRefresh } from "@/lib/catalog-events";
import { useWidgetTitle } from "@/lib/widget-title";
import { Widget } from "@/pages/DashboardPage";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { DashboardWidget } from "../../../../core/dashboard";
import { StepLayout } from "./StepLayout";
import { findGeneratedWidget } from "./generated-widget";

const REVEAL_MS = 1600;
const SETTLE_MS = 600;
const CARD_LAYOUT_ID = "first-card";
const EXAMPLES = ["daysLeft", "obligations", "netWorth"] as const;

function scrollOnceSettled(node: HTMLDivElement | null) {
  if (!node) return;
  const timer = setTimeout(
    () => node.scrollIntoView({ behavior: "smooth", block: "center" }),
    SETTLE_MS,
  );
  return () => clearTimeout(timer);
}

export function FirstCardStep({ onDone }: { onDone: () => void }) {
  const { t, locale } = useI18n();
  const widgetTitle = useWidgetTitle();
  const [dashboard, setDashboard] = useState<DashboardView | null>(null);
  const [idea, setIdea] = useState("");
  const [generating, setGenerating] = useState(false);
  const [card, setCard] = useState<DashboardWidget | null>(null);
  const [placed, setPlaced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadDashboard = useCallback(() => {
    api
      .getDashboard()
      .then(setDashboard)
      .catch((err) => setError(err instanceof Error ? err.message : t("errors.loadDashboard")));
  }, [t]);
  useEffect(() => loadDashboard(), [loadDashboard]);
  useCatalogRefresh(
    useCallback(() => {
      if (!generating) loadDashboard();
    }, [generating, loadDashboard]),
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!card) return;
    const timer = setTimeout(() => setPlaced(true), REVEAL_MS);
    return () => clearTimeout(timer);
  }, [card]);

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!dashboard || !idea.trim()) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setError(null);
    try {
      const { reply } = await api.sendAiChat(
        {
          messages: [
            { role: "user", content: t("onboarding.card.request", { idea: idea.trim() }) },
          ],
          locale,
        },
        controller.signal,
      );
      const next = await api.getDashboard();
      const generated = findGeneratedWidget(dashboard.layout, next.layout);
      if (generated) {
        setDashboard(next);
        setCard(generated);
      } else {
        setError(`${t("onboarding.card.unchanged")} ${reply}`);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : t("onboarding.card.failed"));
      }
    } finally {
      setGenerating(false);
    }
  }

  const layout = dashboard && {
    widgets: dashboard.layout.widgets.filter((widget) => placed || widget.id !== card?.id),
  };
  const content = (widget: DashboardWidget) =>
    dashboard && <Widget widget={widget} dashboard={dashboard} className="h-full" />;
  const ignore = () => undefined;

  return (
    <StepLayout
      segment={7}
      wide
      mood={generating ? "thinking" : card ? "happy" : "listening"}
      title={t("onboarding.card.title")}
      description={t("onboarding.card.description")}
    >
      {!card && (
        <form onSubmit={generate} className="mx-auto flex w-full max-w-md flex-col gap-3">
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((example) => (
              <Button
                key={example}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto md:h-auto min-h-10 rounded-full whitespace-normal py-1"
                disabled={generating}
                onClick={() => setIdea(t(`onboarding.card.example.${example}`))}
              >
                {t(`onboarding.card.example.${example}`)}
              </Button>
            ))}
          </div>
          <Textarea
            aria-label={t("onboarding.card.prompt")}
            placeholder={t("onboarding.card.placeholder")}
            maxLength={500}
            value={idea}
            disabled={generating}
            onChange={(event) => setIdea(event.target.value)}
          />
          <Button type="submit" size="lg" disabled={!dashboard || !idea.trim() || generating}>
            {generating && <Spinner data-icon="inline-start" />}
            {generating ? t("onboarding.card.generating") : t("onboarding.card.generate")}
          </Button>
        </form>
      )}
      {error && (
        <Alert variant="destructive" className="mx-auto max-w-md">
          <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
        </Alert>
      )}
      {layout && (
        <LayoutGroup>
          <AnimatePresence>
            {card && !placed && (
              <motion.div
                layoutId={CARD_LAYOUT_ID}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1.05 }}
                className="mx-auto h-72 w-full max-w-sm shadow-2xl"
              >
                {content(card)}
              </motion.div>
            )}
          </AnimatePresence>
          <div inert aria-hidden={!placed}>
            <DashboardGrid
              layout={layout}
              editing={false}
              onChange={ignore}
              onRemove={ignore}
              onRename={ignore}
              titleOf={widgetTitle}
            >
              {(widget) =>
                widget.id === card?.id ? (
                  <motion.div
                    ref={scrollOnceSettled}
                    layoutId={CARD_LAYOUT_ID}
                    className="h-full rounded-xl ring-2 ring-primary"
                  >
                    {content(widget)}
                  </motion.div>
                ) : (
                  content(widget)
                )
              }
            </DashboardGrid>
          </div>
        </LayoutGroup>
      )}
      <div className="pointer-events-none sticky bottom-4 z-10 flex flex-col items-center gap-2">
        <output className="rounded-full bg-background px-3 text-sm empty:hidden">
          {placed && t("onboarding.card.added")}
        </output>
        <Button
          size="lg"
          variant={placed ? "default" : "secondary"}
          className="pointer-events-auto shadow-lg"
          onClick={() => {
            abortRef.current?.abort();
            onDone();
          }}
        >
          {placed ? t("onboarding.continue") : t("onboarding.skip")}
        </Button>
      </div>
    </StepLayout>
  );
}
