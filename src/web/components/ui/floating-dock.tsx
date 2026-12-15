import { cn } from "@/lib/utils";
import { Menu } from "lucide-react";
import {
  AnimatePresence,
  type MotionValue,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import type { ReactNode } from "react";
import { useRef, useState } from "react";

export interface DockNavItem {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  badge?: number;
  active?: boolean;
  onClick: () => void;
}

export function FloatingDock({
  items,
  desktopClassName,
  mobileClassName,
}: {
  items: DockNavItem[];
  desktopClassName?: string;
  mobileClassName?: string;
}) {
  return (
    <>
      <FloatingDockDesktop items={items} className={desktopClassName} />
      <FloatingDockMobile items={items} className={mobileClassName} />
    </>
  );
}

function FloatingDockMobile({
  items,
  className,
}: {
  items: DockNavItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("relative block md:hidden", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-label="Toggle navigation menu"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
      >
        <Menu className="h-4 w-4" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-xl"
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onClick();
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                  item.active
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]",
                )}
              >
                <span className="mt-0.5 shrink-0">{item.icon}</span>
                <span>
                  <span className="block font-semibold">
                    {item.title}
                    {item.badge !== undefined && item.badge > 0 ? ` (${item.badge})` : ""}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {item.description}
                  </span>
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FloatingDockDesktop({
  items,
  className,
}: {
  items: DockNavItem[];
  className?: string;
}) {
  const mouseX = useMotionValue(Number.POSITIVE_INFINITY);
  return (
    <motion.div
      onMouseMove={(e) => mouseX.set(e.pageX)}
      onMouseLeave={() => mouseX.set(Number.POSITIVE_INFINITY)}
      className={cn(
        "hidden items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-2.5 py-1.5 md:flex",
        className,
      )}
    >
      {items.map((item) => (
        <DockIconButton mouseX={mouseX} key={item.id} item={item} />
      ))}
    </motion.div>
  );
}

function DockIconButton({ mouseX, item }: { mouseX: MotionValue<number>; item: DockNavItem }) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const [showTooltip, setShowTooltip] = useState(false);

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const scaleTransform = useTransform(distance, [-120, 0, 120], [1, reduced ? 1 : 1.08, 1]);
  const scale = useSpring(scaleTransform, { mass: 0.1, stiffness: 220, damping: 16 });

  return (
    <div className="relative">
      <motion.button
        ref={ref}
        type="button"
        style={{ scale }}
        onClick={item.onClick}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
          item.active
            ? "bg-sky-500 text-slate-950 shadow-sm"
            : "text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]",
        )}
      >
        {item.icon}
        <span>{item.title}</span>
        {item.badge !== undefined && item.badge > 0 && (
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
              item.active ? "bg-slate-950/20 text-slate-950" : "bg-sky-500/20 text-sky-300",
            )}
          >
            {item.badge}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {showTooltip && (
          <motion.div
            role="tooltip"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 2 }}
            transition={{ duration: 0.12 }}
            className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-56 -translate-x-1/2 rounded-lg border border-[var(--border-strong)] bg-slate-950/95 px-3 py-2 text-left shadow-xl backdrop-blur"
          >
            <p className="text-xs font-semibold text-white">{item.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-300">{item.description}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
