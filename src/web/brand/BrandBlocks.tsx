import { AstroidIcon } from "@/components/icons/astroid";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

export function WipBanner() {
  return (
    <div className="sb-unstyled my-4 rounded-lg border border-dashed border-warning/60 bg-warning/10 px-4 py-3 text-sm text-foreground">
      Work in progress. Everything on these pages is a placeholder until the brand is defined.
    </div>
  );
}

export function AgathaMark({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex aspect-square items-center justify-center rounded-[28%] bg-primary font-heading font-semibold text-primary-foreground",
        className,
      )}
      style={{ width: size, fontSize: size * 0.55 }}
      aria-label="Agatha"
    >
      A
    </span>
  );
}

export function AgathaLockup({ size = 40 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <AgathaMark size={size} />
      <span className="font-heading font-semibold tracking-tight" style={{ fontSize: size * 0.6 }}>
        Agatha
      </span>
    </span>
  );
}

export function LogoBoard() {
  return (
    <div className="sb-unstyled my-4 grid gap-4 sm:grid-cols-2">
      <div className="flex min-h-40 items-center justify-center rounded-xl border bg-background text-foreground">
        <AgathaLockup />
      </div>
      <div className="dark flex min-h-40 items-center justify-center rounded-xl border bg-background text-foreground">
        <AgathaLockup />
      </div>
      <div className="flex min-h-32 items-center justify-center gap-6 rounded-xl border bg-background">
        <AgathaMark size={64} />
        <AgathaMark size={32} />
        <AgathaMark size={16} />
      </div>
      <div className="flex min-h-32 items-center justify-center gap-3 rounded-xl border bg-background text-foreground">
        <AstroidIcon aria-hidden="true" className="size-8" />
        <span className="text-sm text-muted-foreground">
          AstroidIcon marks every AI interaction
        </span>
      </div>
    </div>
  );
}

function Swatch({ token }: { token: string }) {
  const swatchRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  useEffect(() => {
    if (swatchRef.current) {
      setValue(getComputedStyle(swatchRef.current).getPropertyValue(`--${token}`).trim());
    }
  }, [token]);
  return (
    <div ref={swatchRef} className="overflow-hidden rounded-lg border">
      <div className="h-14" style={{ background: `var(--${token})` }} />
      <div className="space-y-0.5 bg-background px-3 py-2">
        <p className="font-mono text-xs font-medium text-foreground">--{token}</p>
        <p className="truncate font-mono text-[11px] text-muted-foreground">{value}</p>
      </div>
    </div>
  );
}

export function SwatchGrid({ tokens, dark = false }: { tokens: string[]; dark?: boolean }) {
  return (
    <div
      className={cn(
        "sb-unstyled my-4 grid grid-cols-2 gap-3 rounded-xl p-3 sm:grid-cols-4",
        dark && "dark bg-background",
      )}
    >
      {tokens.map((token) => (
        <Swatch key={token} token={token} />
      ))}
    </div>
  );
}

export function TypeScale() {
  const rows = [
    { label: "Display / text-3xl", className: "font-heading text-3xl font-semibold" },
    { label: "Heading / text-xl", className: "font-heading text-xl font-semibold" },
    { label: "Title / text-base", className: "font-heading text-base font-medium" },
    { label: "Body / text-sm", className: "font-sans text-sm" },
    { label: "Caption / text-xs", className: "font-sans text-xs text-muted-foreground" },
    { label: "Figures / tabular-nums", className: "font-sans text-xl tabular-nums" },
  ];
  return (
    <div className="sb-unstyled my-4 divide-y rounded-xl border bg-background text-foreground">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline gap-6 px-4 py-3">
          <span className="w-44 shrink-0 font-mono text-xs text-muted-foreground">{row.label}</span>
          <span className={row.className}>
            {row.label.startsWith("Figures") ? "$1,234,567.89  $950.00" : "Free cash for Q15"}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RadiusScale() {
  const radii = ["sm", "md", "lg", "xl", "2xl", "3xl", "4xl"];
  return (
    <div className="sb-unstyled my-4 flex flex-wrap gap-4">
      {radii.map((radius) => (
        <div key={radius} className="flex flex-col items-center gap-2">
          <div
            className="size-16 border-2 border-primary bg-muted"
            style={{ borderRadius: `var(--radius-${radius})` }}
          />
          <span className="font-mono text-xs text-muted-foreground">rounded-{radius}</span>
        </div>
      ))}
    </div>
  );
}
