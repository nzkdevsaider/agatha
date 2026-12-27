import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Sigma, Undo2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, createContext, useContext, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { AstroidIcon } from "../icons/astroid";
import { askAgatha } from "../organisms/agatha-chat/chat-bridge";

export const WidgetIdContext = createContext<string | null>(null);

export function FlipCard({
  title,
  front,
  back,
  className,
}: {
  title: string;
  front: ReactNode;
  back: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  const widgetId = useContext(WidgetIdContext);
  const [flipped, setFlipped] = useState(false);
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);

  function toggle() {
    setFlipped(!flipped);
    requestAnimationFrame(() =>
      containerRef.current
        ?.querySelector<HTMLButtonElement>('[aria-hidden="false"] button[aria-pressed]')
        ?.focus(),
    );
  }
  const label = flipped ? t("dashboard.flip.hide", { title }) : t("dashboard.flip.show", { title });

  return (
    <div ref={containerRef} className={cn("[perspective:1600px]", className)}>
      <motion.div
        className="relative h-full [transform-style:preserve-3d]"
        initial={false}
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.5, ease: "easeOut" }}
      >
        {[false, true].map((isBack) => {
          const hidden = isBack !== flipped;
          return (
            <Card
              key={String(isBack)}
              inert={hidden}
              aria-hidden={hidden}
              className={cn(
                "@container h-full [backface-visibility:hidden]",
                isBack && "absolute inset-0 overflow-y-auto [transform:rotateY(180deg)]",
                hidden && "pointer-events-none",
              )}
            >
              <CardHeader>
                <CardTitle className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">
                  <h2>
                    {title}
                    {isBack && <span className="font-normal"> ({t("dashboard.whereFrom")})</span>}
                  </h2>
                </CardTitle>
                <CardAction className="flex gap-0.5">
                  {widgetId && !isBack && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("dashboard.askAgatha", { title })}
                      title={t("dashboard.askAgatha", { title })}
                      onClick={() =>
                        askAgatha(t("dashboard.askAboutCard", { title, id: widgetId }))
                      }
                    >
                      <AstroidIcon aria-hidden="true" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={label}
                    title={label}
                    aria-pressed={flipped}
                    onClick={toggle}
                  >
                    {isBack ? <Undo2 aria-hidden="true" /> : <Sigma aria-hidden="true" />}
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {isBack ? back : front}
              </CardContent>
            </Card>
          );
        })}
      </motion.div>
    </div>
  );
}
