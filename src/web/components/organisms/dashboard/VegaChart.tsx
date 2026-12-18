import { type RefObject, useEffect, useRef, useState } from "react";
import embed from "vega-embed";
import type { DatasetRow } from "../../../../core/dashboard";
import { useI18n } from "../../../i18n";
import { fitSpec } from "./fit-spec";

const SERIES_COUNT = 8;
const COMPACT_WIDTH_PX = 320;
const MIN_CHART_HEIGHT_PX = 48;
const WIDE_SCREEN_QUERY = "(min-width: 64rem)";

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function themeConfig(compact: boolean) {
  const foreground = cssVar("--foreground");
  const muted = cssVar("--muted-foreground");
  const border = cssVar("--border");
  const surface = cssVar("--card");
  const font = getComputedStyle(document.body).fontFamily;
  return {
    background: "transparent",
    font,
    range: {
      category: Array.from({ length: SERIES_COUNT }, (_, index) => cssVar(`--series-${index + 1}`)),
    },
    mark: { color: cssVar("--chart-2") },
    text: { color: foreground },
    arc: { stroke: surface, strokeWidth: 2 },
    view: { stroke: null },
    axis: {
      labelColor: muted,
      titleColor: muted,
      domainColor: border,
      gridColor: border,
      tickColor: border,
      labelFont: font,
      titleFont: font,
      ...(compact && {
        labelFontSize: 10,
        tickCount: 3,
        labelLimit: 56,
        titleFontSize: 0,
        titlePadding: 0,
      }),
    },
    legend: {
      disable: compact,
      labelColor: foreground,
      titleColor: muted,
      labelFont: font,
      titleFont: font,
      labelFontSize: 12,
      titleFontSize: 12,
      symbolType: "circle",
      labelLimit: 280,
    },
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

function useBoxSize(ref: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = Math.round(entry.contentRect.width / 4) * 4;
      const height = Math.round(entry.contentRect.height / 4) * 4;
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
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
  const boxRef = useRef<HTMLDivElement>(null);
  const box = useBoxSize(boxRef);
  const fillsCard = box.height > 0 && window.matchMedia(WIDE_SCREEN_QUERY).matches;
  const chartHeight = Math.max(MIN_CHART_HEIGHT_PX, fillsCard ? box.height : height);
  const compact = box.width > 0 && box.width < COMPACT_WIDTH_PX;
  const [error, setError] = useState<string | null>(null);
  const scheme = useColorScheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container || box.width === 0) return;
    let finalize: (() => void) | undefined;
    let cancelled = false;
    setError(null);
    embed(
      container,
      {
        description: label,
        ...fitSpec(spec, { width: box.width, height: chartHeight, compact }),
        data: { values: rows },
        width: box.width,
        height: chartHeight,
        autosize: { type: "fit", contains: "padding" },
        config: themeConfig(compact),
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
  }, [spec, rows, box.width, chartHeight, compact, scheme, label]);

  return (
    <div ref={boxRef} className="w-full overflow-hidden lg:h-full">
      {error && (
        <p role="alert" className="text-danger text-sm [overflow-wrap:anywhere]">
          {t("dashboard.chartError", { message: error })}
        </p>
      )}
      <div ref={containerRef} />
    </div>
  );
}
