import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GripVertical, MoveDiagonal2, Pencil, Trash2 } from "lucide-react";
import { MotionConfig, motion, useDragControls } from "motion/react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type DashboardLayout,
  type DashboardWidget,
  GRID_COLUMNS,
  type WidgetPlacement,
  arrangeWidgets,
  placeWidget,
  resizeWidget,
} from "../../../../core/dashboard";
import { useI18n } from "../../../i18n";

export const ROW_HEIGHT_PX = 168;
export const MIN_TILE_WIDTH_PX = 170;
const EXTRA_EDIT_ROWS = 2;
const MIN_PINCH_DISTANCE_PX = 40;
const LAYOUT_SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;
const ARROW_STEPS: Record<string, [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

type Point = { x: number; y: number };

function gridArea({ x, y, w, h }: Pick<WidgetPlacement, "x" | "y" | "w" | "h">): CSSProperties {
  return { "--area": `${y + 1} / ${x + 1} / span ${h} / span ${w}` } as CSSProperties;
}

function gridSteps(grid: HTMLElement) {
  const styles = getComputedStyle(grid);
  const columnGap = Number.parseFloat(styles.columnGap) || 0;
  const rowGap = Number.parseFloat(styles.rowGap) || 0;
  const column = (grid.clientWidth - columnGap * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  return { column: column + columnGap, row: ROW_HEIGHT_PX + rowGap };
}

function minSpanFor(grid: HTMLElement) {
  const { column } = gridSteps(grid);
  const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
  return Math.min(GRID_COLUMNS, Math.max(1, Math.ceil((MIN_TILE_WIDTH_PX + gap) / column)));
}

function useMinSpan(gridRef: RefObject<HTMLDivElement | null>) {
  const [minSpan, setMinSpan] = useState(1);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(() => setMinSpan(minSpanFor(grid)));
    observer.observe(grid);
    return () => observer.disconnect();
  }, [gridRef]);
  return minSpan;
}

function nearestCell(grid: HTMLElement, tile: HTMLElement): Point {
  const gridBox = grid.getBoundingClientRect();
  const tileBox = tile.getBoundingClientRect();
  const step = gridSteps(grid);
  return {
    x: Math.round((tileBox.left - gridBox.left) / step.column),
    y: Math.round((tileBox.top - gridBox.top) / step.row),
  };
}

function pinchSpread(points: Point[]) {
  const [first, second] = points as [Point, Point];
  return {
    x: Math.max(Math.abs(first.x - second.x), MIN_PINCH_DISTANCE_PX),
    y: Math.max(Math.abs(first.y - second.y), MIN_PINCH_DISTANCE_PX),
  };
}

export function DashboardGrid({
  layout,
  editing,
  onChange,
  onRemove,
  onRename,
  titleOf,
  children,
}: {
  layout: DashboardLayout;
  editing: boolean;
  onChange: (layout: DashboardLayout) => void;
  onRemove: (widget: DashboardWidget) => void;
  onRename: (widget: DashboardWidget) => void;
  titleOf: (widget: DashboardWidget) => string;
  children: (widget: DashboardWidget) => ReactNode;
}) {
  const { t } = useI18n();
  const gridRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const minSpan = useMinSpan(gridRef);
  const placements = arrangeWidgets(layout.widgets, { minSpan });
  const tiles = layout.widgets
    .map((widget, index) => ({ widget, placement: placements[index] as WidgetPlacement }))
    .sort((a, b) => a.placement.y - b.placement.y || a.placement.x - b.placement.x);
  const usedRows = Math.max(0, ...placements.map(({ y, h }) => y + h));
  const cellRows = editing ? usedRows + EXTRA_EDIT_ROWS : 0;
  const active = tiles.find((tile) => tile.widget.id === activeId);

  function announce(message: string) {
    setAnnouncement(message);
  }

  function placeSelected(cell: Point) {
    const selected = layout.widgets.find((widget) => widget.id === selectedId);
    if (!selected) return;
    onChange(placeWidget(layout, selected.id, cell, minSpan));
    announce(t("dashboard.widgetMoved", { title: titleOf(selected) }));
    setSelectedId(null);
  }

  return (
    <MotionConfig reducedMotion="user" transition={LAYOUT_SPRING}>
      <div
        ref={gridRef}
        className="grid grid-cols-1 items-start gap-4 lg:auto-rows-[10.5rem] lg:grid-cols-12 lg:items-stretch"
      >
        {Array.from({ length: cellRows * GRID_COLUMNS }, (_, index) => {
          const cell = { x: index % GRID_COLUMNS, y: Math.floor(index / GRID_COLUMNS) };
          return (
            <div
              key={`cell-${cell.x}-${cell.y}`}
              aria-hidden="true"
              style={gridArea({ ...cell, w: 1, h: 1 })}
              className={cn(
                "hidden rounded-xl border border-dashed lg:block lg:[grid-area:var(--area)]",
                selectedId && "cursor-pointer hover:bg-primary/10",
              )}
              onPointerUp={() => placeSelected(cell)}
            />
          );
        })}
        {active && (
          <motion.div
            layout
            aria-hidden="true"
            style={gridArea(active.placement)}
            className="hidden rounded-xl bg-primary/10 outline-2 outline-primary outline-dashed lg:block lg:[grid-area:var(--area)]"
          />
        )}
        {tiles.map(({ widget, placement }) => (
          <Tile
            key={widget.id}
            widget={widget}
            placement={placement}
            title={titleOf(widget)}
            layout={layout}
            minSpan={minSpan}
            editing={editing}
            gridRef={gridRef}
            selected={selectedId === widget.id}
            onSelect={() => setSelectedId(selectedId === widget.id ? null : widget.id)}
            onActive={(isActive) => setActiveId(isActive ? widget.id : null)}
            onChange={onChange}
            onRemove={() => onRemove(widget)}
            onRename={() => onRename(widget)}
            onAnnounce={announce}
          >
            {children(widget)}
          </Tile>
        ))}
      </div>
      <output className="sr-only">{announcement}</output>
    </MotionConfig>
  );
}

function Tile({
  widget,
  placement,
  title,
  layout,
  minSpan,
  editing,
  gridRef,
  selected,
  onSelect,
  onActive,
  onChange,
  onRemove,
  onRename,
  onAnnounce,
  children,
}: {
  widget: DashboardWidget;
  placement: WidgetPlacement;
  title: string;
  layout: DashboardLayout;
  minSpan: number;
  editing: boolean;
  gridRef: RefObject<HTMLDivElement | null>;
  selected: boolean;
  onSelect: () => void;
  onActive: (active: boolean) => void;
  onChange: (layout: DashboardLayout) => void;
  onRemove: () => void;
  onRename: () => void;
  onAnnounce: (message: string) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const dragControls = useDragControls();
  const tileRef = useRef<HTMLDivElement>(null);
  const base = useRef(layout);
  const lastCell = useRef<string | null>(null);
  const dragged = useRef(false);
  const resizeStart = useRef<Point | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinchStart = useRef<Point | null>(null);
  const { w: span, h: rows } = placement;
  const startSize = useRef({ span, rows });
  const resizeLabel = t("dashboard.resizeWidget", { title, span, rows });

  function startGesture() {
    base.current = layout;
    startSize.current = { span, rows };
    lastCell.current = null;
    onActive(true);
  }

  function endGesture(message: string) {
    resizeStart.current = null;
    pinchStart.current = null;
    onActive(false);
    onAnnounce(message);
  }

  function resizeBy(columns: number, extraRows: number) {
    const start = startSize.current;
    onChange(
      resizeWidget(
        base.current,
        widget.id,
        {
          span: start.span + columns,
          rows: start.rows + extraRows,
        },
        minSpan,
      ),
    );
  }

  function followDrag() {
    const grid = gridRef.current;
    const tile = tileRef.current;
    if (!grid || !tile) return;
    const cell = nearestCell(grid, tile);
    const key = `${cell.x},${cell.y}`;
    if (key === lastCell.current) return;
    lastCell.current = key;
    onChange(placeWidget(base.current, widget.id, cell, minSpan));
  }

  function moveWithKeys(event: KeyboardEvent<HTMLButtonElement>) {
    const step = ARROW_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const index = layout.widgets.findIndex((candidate) => candidate.id === widget.id);
    for (let distance = 1; distance <= GRID_COLUMNS + placement.y; distance++) {
      const next = placeWidget(
        layout,
        widget.id,
        {
          x: placement.x + step[0] * distance,
          y: placement.y + step[1] * distance,
        },
        minSpan,
      );
      const moved = arrangeWidgets(next.widgets, { minSpan })[index];
      if (moved && (moved.x !== placement.x || moved.y !== placement.y)) {
        onChange(next);
        onAnnounce(t("dashboard.widgetMoved", { title }));
        return;
      }
    }
  }

  function resizeWithKeys(event: KeyboardEvent<HTMLButtonElement>) {
    const step = ARROW_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    base.current = layout;
    startSize.current = { span, rows };
    resizeBy(step[0], step[1]);
    onAnnounce(t("dashboard.resizeWidget", { title, span: span + step[0], rows: rows + step[1] }));
  }

  function resizeFollow(event: PointerEvent<HTMLButtonElement>) {
    const start = resizeStart.current;
    const grid = gridRef.current;
    if (!start || !grid) return;
    const step = gridSteps(grid);
    const columns = Math.round((event.clientX - start.x) / step.column);
    const extraRows = Math.round((event.clientY - start.y) / step.row);
    const key = `${columns},${extraRows}`;
    if (key === lastCell.current) return;
    lastCell.current = key;
    resizeBy(columns, extraRows);
  }

  function pinchDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.current.size !== 2) return;
    startGesture();
    pinchStart.current = pinchSpread([...touches.current.values()]);
  }

  function pinchMove(event: PointerEvent<HTMLDivElement>) {
    if (!touches.current.has(event.pointerId)) return;
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const start = pinchStart.current;
    if (!start || touches.current.size !== 2) return;
    const spread = pinchSpread([...touches.current.values()]);
    const size = startSize.current;
    const columns = Math.round((size.span * spread.x) / start.x) - size.span;
    const extraRows = Math.round((size.rows * spread.y) / start.y) - size.rows;
    const key = `${columns},${extraRows}`;
    if (key === lastCell.current) return;
    lastCell.current = key;
    resizeBy(columns, extraRows);
  }

  function pinchUp(event: PointerEvent<HTMLDivElement>) {
    touches.current.delete(event.pointerId);
    if (pinchStart.current && touches.current.size < 2) endGesture(resizeLabel);
  }

  return (
    <motion.div
      ref={tileRef}
      layout
      layoutDependency={`${placement.x},${placement.y},${placement.w},${placement.h}`}
      drag={editing}
      dragListener={false}
      dragControls={dragControls}
      dragMomentum={false}
      dragSnapToOrigin
      whileDrag={{ scale: 1.02, zIndex: 20, boxShadow: "0 24px 48px -12px rgb(0 0 0 / 0.35)" }}
      onDragStart={() => {
        dragged.current = true;
        startGesture();
      }}
      onDrag={followDrag}
      onDragEnd={() => {
        endGesture(t("dashboard.widgetMoved", { title }));
      }}
      style={gridArea(placement)}
      className="relative rounded-xl lg:[grid-area:var(--area)]"
    >
      <div
        inert={editing}
        className={cn("h-full", editing && "[&_[data-slot=card-action]]:invisible")}
      >
        {children}
      </div>
      {editing && (
        <div
          className={cn(
            "absolute inset-0 touch-none rounded-xl outline-2 outline-dashed",
            selected ? "outline-primary" : "outline-primary/50",
          )}
          onPointerDown={pinchDown}
          onPointerMove={pinchMove}
          onPointerUp={pinchUp}
          onPointerCancel={pinchUp}
        >
          <Button
            variant={selected ? "default" : "secondary"}
            size="icon-sm"
            className="absolute top-3.5 right-3.5 cursor-grab select-none active:cursor-grabbing"
            aria-label={t("dashboard.moveWidget", { title })}
            aria-pressed={selected}
            title={t("dashboard.moveWidget", { title })}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              dragged.current = false;
              dragControls.start(event);
            }}
            onClick={() => {
              if (!dragged.current) onSelect();
              dragged.current = false;
            }}
            onKeyDown={moveWithKeys}
          >
            <GripVertical aria-hidden="true" />
          </Button>
          <Button
            variant="destructive"
            size="icon-sm"
            className="absolute top-3.5 right-12"
            aria-label={t("dashboard.removeWidget", { title })}
            title={t("dashboard.removeWidget", { title })}
            disabled={layout.widgets.length <= 1}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
          <Button
            variant="secondary"
            size="icon-sm"
            className="absolute top-3.5 right-[5.25rem]"
            aria-label={t("dashboard.renameWidget", { title })}
            title={t("dashboard.renameWidget", { title })}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onRename}
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="secondary"
            size="icon-sm"
            className="absolute right-2 bottom-2 cursor-nwse-resize select-none"
            aria-label={resizeLabel}
            title={resizeLabel}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              startGesture();
              resizeStart.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={resizeFollow}
            onLostPointerCapture={() => {
              if (resizeStart.current) endGesture(resizeLabel);
            }}
            onKeyDown={resizeWithKeys}
          >
            <MoveDiagonal2 aria-hidden="true" />
          </Button>
        </div>
      )}
    </motion.div>
  );
}
