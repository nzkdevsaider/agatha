import { cn } from "@/lib/utils";
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { useState } from "react";

export interface SidebarNavItem {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  badge?: number;
  active?: boolean;
  onClick: () => void;
}

interface SidebarProps {
  brand: ReactNode;
  brandCompact: ReactNode;
  items: SidebarNavItem[];
  footer: (collapsed: boolean) => ReactNode;
  navAriaLabel: string;
  collapseLabel: string;
  expandLabel: string;
}

export function Sidebar({
  brand,
  brandCompact,
  items,
  footer,
  navAriaLabel,
  collapseLabel,
  expandLabel,
}: SidebarProps) {
  const reduced = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-4 py-3 backdrop-blur md:hidden">
        <div>{brand}</div>
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-label={navAriaLabel}
          onClick={() => setMobileOpen(true)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>

      {/* Mobile slide-over sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            />
            <motion.aside
              aria-label={navAriaLabel}
              initial={reduced ? { x: 0 } : { x: "-100%" }}
              animate={{ x: 0 }}
              exit={reduced ? { opacity: 0 } : { x: "-100%" }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative flex h-full w-72 flex-col justify-between border-r border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 shadow-2xl"
            >
              <div>
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                  <div>{brand}</div>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <nav className="mt-4 space-y-1.5">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={item.active ? "page" : undefined}
                      onClick={() => {
                        item.onClick();
                        setMobileOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                        item.active
                          ? "bg-sky-500 text-slate-950"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]",
                      )}
                    >
                      <span className="mt-0.5 shrink-0">{item.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span>{item.title}</span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                item.active
                                  ? "bg-slate-950/20 text-slate-950"
                                  : "bg-sky-500/20 text-sky-300",
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 block text-[11px] leading-snug",
                            item.active ? "text-slate-900/80" : "text-[var(--text-muted)]",
                          )}
                        >
                          {item.description}
                        </span>
                      </span>
                    </button>
                  ))}
                </nav>
              </div>
              <div className="border-t border-[var(--border-subtle)] pt-3">{footer(false)}</div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop persistent collapsible sidebar */}
      <motion.aside
        aria-label={navAriaLabel}
        animate={{ width: collapsed ? 76 : 264 }}
        transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}
        className="sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 md:flex"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="min-w-0 overflow-hidden">{collapsed ? brandCompact : brand}</div>
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? expandLabel : collapseLabel}
              title={collapsed ? expandLabel : collapseLabel}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-sky-400/50 hover:text-white"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="space-y-1">
            {items.map((item) => (
              <SidebarItemButton key={item.id} item={item} collapsed={collapsed} />
            ))}
          </nav>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-3">{footer(collapsed)}</div>
      </motion.aside>
    </>
  );
}

function SidebarItemButton({ item, collapsed }: { item: SidebarNavItem; collapsed: boolean }) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={item.onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors",
          collapsed && "justify-center px-2",
          item.active
            ? "bg-sky-500 text-slate-950 shadow-sm"
            : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]",
        )}
      >
        <span className="shrink-0">{item.icon}</span>
        {!collapsed && <span className="flex-1 truncate text-left">{item.title}</span>}
        {!collapsed && item.badge !== undefined && item.badge > 0 && (
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
              item.active ? "bg-slate-950/20 text-slate-950" : "bg-sky-500/20 text-sky-300",
            )}
          >
            {item.badge}
          </span>
        )}
      </button>

      <AnimatePresence>
        {hovered && (
          <motion.div
            role="tooltip"
            initial={reduced ? { opacity: 1 } : { opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -2 }}
            transition={{ duration: 0.12 }}
            className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 w-60 -translate-y-1/2 rounded-lg border border-[var(--border-strong)] bg-slate-950/95 px-3 py-2 text-left shadow-xl backdrop-blur"
          >
            <p className="text-xs font-semibold text-white">{item.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-300">{item.description}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
