import { AstroidIcon } from "@/components/icons/astroid";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { AgathaMark, AgathaWordmark } from "./AgathaLogo";

export function LogoBoard() {
  return (
    <div className="sb-unstyled my-4 grid gap-4 sm:grid-cols-2">
      <div className="flex min-h-40 items-center justify-center rounded-xl border bg-background text-foreground">
        <AgathaWordmark className="h-14" />
      </div>
      <div className="dark flex min-h-40 items-center justify-center rounded-xl border bg-background text-foreground">
        <AgathaWordmark className="h-14" />
      </div>
      <div className="flex min-h-32 items-end justify-center gap-6 rounded-xl border bg-background p-6 text-foreground">
        <AgathaMark className="h-16" />
        <AgathaMark className="h-8" />
        <AgathaMark className="h-4" />
      </div>
      <div className="flex min-h-32 items-center justify-center gap-3 rounded-xl border bg-background text-foreground">
        <AstroidIcon aria-hidden="true" className="size-8" />
        <span className="text-sm text-muted-foreground">
          AstroidIcon marks every AI interaction
        </span>
      </div>
      <div className="flex min-h-32 items-center justify-center gap-4 rounded-xl border bg-background sm:col-span-2">
        <img src="/icon.svg" alt="Agatha app icon" className="size-20" />
        <span className="text-sm text-muted-foreground">App icon</span>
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
    {
      label: "Main figure",
      className: "text-3xl font-semibold tabular-nums",
      sample: "$1,234,567.89",
    },
    { label: "Step title", className: "text-lg font-medium", sample: "Choose your currency" },
    { label: "Dialog title", className: "font-heading text-base font-medium", sample: "New bank" },
    {
      label: "Screen title",
      className: "text-sm font-medium text-muted-foreground",
      sample: "Accounts",
    },
    { label: "Body", className: "text-sm", sample: "Free cash for Q15" },
    { label: "Caption", className: "text-xs text-muted-foreground", sample: "Due on the 15th" },
  ];
  return (
    <div className="sb-unstyled my-4 divide-y rounded-xl border bg-background font-sans text-foreground">
      {rows.map((row) => (
        <div key={row.label} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-3">
          <span className="w-44 shrink-0 font-mono text-xs text-muted-foreground">{row.label}</span>
          <span className={row.className}>{row.sample}</span>
          <span className="ml-auto font-mono text-[11px] text-muted-foreground">
            {row.className}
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
