import type { DashboardLayout, DashboardWidget } from "../../../../core/dashboard";

function contentOf({ x, y, span, rows, ...content }: DashboardWidget): string {
  return JSON.stringify(content);
}

export function findGeneratedWidget(
  before: DashboardLayout,
  after: DashboardLayout,
): DashboardWidget | undefined {
  const previous = new Map(before.widgets.map((widget) => [widget.id, contentOf(widget)]));
  return (
    after.widgets.find((widget) => !previous.has(widget.id)) ??
    after.widgets.find((widget) => previous.get(widget.id) !== contentOf(widget))
  );
}
