import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  accent?: "default" | "positive" | "warning" | "danger";
}

const ACCENT_RING: Record<NonNullable<SpotlightCardProps["accent"]>, string> = {
  default: "border-[var(--border-subtle)] hover:border-sky-400/40",
  positive: "border-emerald-500/30 hover:border-emerald-400/50",
  warning: "border-amber-500/30 hover:border-amber-400/50",
  danger: "border-rose-500/35 hover:border-rose-400/60",
};

export function SpotlightCard({ children, className, accent = "default" }: SpotlightCardProps) {
  const reduced = useReducedMotion();

  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}
      className={cn(
        "relative overflow-hidden rounded-xl border bg-[var(--bg-surface)] p-5 shadow-sm transition-colors",
        ACCENT_RING[accent],
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/35 to-transparent"
      />
      {children}
    </motion.section>
  );
}
