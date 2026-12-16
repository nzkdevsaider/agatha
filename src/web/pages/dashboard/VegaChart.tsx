import { useEffect, useRef, useState } from "react";
import embed from "vega-embed";
import type { DatasetRow } from "../../../core/dashboard";
import { useI18n } from "../../i18n";

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function themeConfig() {
  const foreground = cssVar("--foreground");
  const muted = cssVar("--muted-foreground");
  const border = cssVar("--border");
  const font = getComputedStyle(document.body).fontFamily;
  return {
    background: "transparent",
    font,
    range: { category: [1, 2, 3, 4, 5].map((index) => cssVar(`--chart-${index}`)) },
    mark: { color: cssVar("--chart-2") },
    view: { stroke: null },
    axis: {
      labelColor: muted,
      titleColor: muted,
      domainColor: border,
      gridColor: border,
      tickColor: border,
      labelFont: font,
      titleFont: font,
    },
    legend: { labelColor: foreground, titleColor: muted, labelFont: font, titleFont: font },
    title: { color: foreground, font },
  };
}

function useColorScheme(): string {
  const [scheme, setScheme] = useState(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setScheme(document.documentElement.classList.contains("dark") ? "dark" : "light"),
    );
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return scheme;
}

export default function VegaChart({
  spec,
  rows,
  height,
  label,
}: {
  spec: Record<string, unknown>;
  rows: DatasetRow[];
  height: number;
  label: string;
}) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const scheme = useColorScheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let finalize: (() => void) | undefined;
    let cancelled = false;
    setError(null);
    embed(
      container,
      {
        description: label,
        ...spec,
        data: { values: rows },
        width: "container",
        height,
        autosize: { type: "fit", contains: "padding" },
        config: themeConfig(),
      } as Parameters<typeof embed>[1],
      { actions: false, renderer: "svg", tooltip: { theme: scheme === "dark" ? "dark" : "light" } },
    )
      .then((result) => {
        if (cancelled) result.finalize();
        else finalize = result.finalize;
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
      finalize?.();
    };
  }, [spec, rows, height, scheme, label]);

  return (
    <>
      {error && (
        <p role="alert" className="text-danger text-sm [overflow-wrap:anywhere]">
          {t("dashboard.chartError", { message: error })}
        </p>
      )}
      <div ref={containerRef} className="w-full" />
    </>
  );
}
