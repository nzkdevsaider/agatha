type Spec = Record<string, unknown>;

const DONUT_HOLE_RATIO = 0.55;
const COMPACT_AXIS = { title: null, labelFontSize: 10, labelLimit: 56, labelOverlap: true };

function isRecord(value: unknown): value is Spec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fitMark(mark: unknown, radius: number): unknown {
  if (!isRecord(mark) || typeof mark.innerRadius !== "number") return mark;
  return {
    ...mark,
    innerRadius: Math.min(mark.innerRadius, Math.floor(radius * DONUT_HOLE_RATIO)),
  };
}

function compactChannel(name: string, channel: unknown): unknown {
  if (!isRecord(channel)) return channel;
  if (name === "x" || name === "y") {
    const axis = isRecord(channel.axis) ? channel.axis : {};
    return channel.axis === null
      ? channel
      : { ...channel, title: null, axis: { ...axis, ...COMPACT_AXIS } };
  }
  return "legend" in channel || ["color", "fill", "shape", "size", "opacity"].includes(name)
    ? { ...channel, legend: null }
    : channel;
}

export function fitSpec(
  spec: Spec,
  { width, height, compact }: { width: number; height: number; compact: boolean },
): Spec {
  const radius = Math.min(width, height) / 2;
  const encoding = isRecord(spec.encoding) ? spec.encoding : undefined;
  return {
    ...spec,
    mark: fitMark(spec.mark, radius),
    ...(compact &&
      encoding && {
        encoding: Object.fromEntries(
          Object.entries(encoding).map(([name, channel]) => [name, compactChannel(name, channel)]),
        ),
      }),
  };
}
