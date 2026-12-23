import { AgathaMascot, type MascotMood } from "@/brand/AgathaMascot";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { PROGRESS_SEGMENTS } from "./steps";

export function StepLayout({
  segment,
  mood = "listening",
  title,
  description,
  onBack,
  wide = false,
  children,
}: {
  segment: number;
  mood?: MascotMood;
  title: string;
  description: string;
  onBack?: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="flex w-full max-w-md items-center gap-2">
        <div className="size-11 md:size-10">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("onboarding.back")}
              title={t("onboarding.back")}
              onClick={onBack}
            >
              <ArrowLeft aria-hidden="true" />
            </Button>
          )}
        </div>
        <progress
          className="sr-only"
          aria-label={t("onboarding.progress", { step: segment, total: PROGRESS_SEGMENTS })}
          value={segment}
          max={PROGRESS_SEGMENTS}
        />
        <div aria-hidden="true" className="flex flex-1 justify-center gap-1.5">
          {Array.from({ length: PROGRESS_SEGMENTS }, (_, index) => (
            <span
              key={`segment-${index + 1}`}
              className={cn(
                "h-1 w-8 rounded-full transition-colors",
                index < segment ? "bg-primary" : "bg-muted",
              )}
            />
          ))}
        </div>
        <div className="size-11 md:size-10" />
      </div>
      <div className="flex flex-col items-center gap-3 text-center">
        <AgathaMascot mood={mood} className="size-28" />
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative max-w-sm rounded-2xl bg-primary px-4 py-2 text-primary-foreground before:absolute before:-top-1 before:left-1/2 before:size-3 before:-translate-x-1/2 before:rotate-45 before:bg-primary"
        >
          <h1 className="font-medium text-lg text-balance">{title}</h1>
        </motion.div>
        <p className="max-w-sm text-muted-foreground text-sm text-balance">{description}</p>
      </div>
      <div
        className={cn(
          "flex w-full flex-col gap-4",
          "**:data-[slot=dialog-footer]:m-0 **:data-[slot=dialog-footer]:border-0 **:data-[slot=dialog-footer]:bg-transparent **:data-[slot=dialog-footer]:p-0",
          wide ? "max-w-5xl" : "max-w-md",
        )}
      >
        {children}
      </div>
    </div>
  );
}
