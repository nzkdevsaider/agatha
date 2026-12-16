import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import {
  type ChatCorner,
  cornerFromPoint,
  moveCorner,
  readStoredCorner,
  storeCorner,
} from "./corner";

const DRAG_THRESHOLD_PX = 6;
const SNAP_DURATION_MS = 200;

const ARROW_DIRECTIONS = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
} as const;

interface Gesture {
  startX: number;
  startY: number;
  moved: boolean;
}

function animateSnap(element: HTMLElement, from: DOMRect) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = element.getBoundingClientRect();
  element.animate(
    [
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
      { transform: "none" },
    ],
    { duration: SNAP_DURATION_MS, easing: "ease-out" },
  );
}

export function useDraggableCorner({ onDragStart }: { onDragStart: () => void }) {
  const [corner, setCorner] = useState<ChatCorner>(readStoredCorner);
  const elementRef = useRef<HTMLButtonElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const snapFromRef = useRef<DOMRect | null>(null);
  const clickSuppressedRef = useRef(false);

  useLayoutEffect(() => {
    storeCorner(corner);
    document.documentElement.dataset.chatCorner = corner;
    const element = elementRef.current;
    const from = snapFromRef.current;
    snapFromRef.current = null;
    if (element && from) animateSnap(element, from);
  }, [corner]);

  useLayoutEffect(
    () => () => {
      delete document.documentElement.dataset.chatCorner;
    },
    [],
  );

  function moveTo(next: ChatCorner, from: DOMRect) {
    const element = elementRef.current;
    if (!element) return;
    element.style.transform = "";
    if (next === corner) {
      animateSnap(element, from);
      return;
    }
    snapFromRef.current = from;
    setCorner(next);
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    clickSuppressedRef.current = false;
    gestureRef.current = { startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      gesture.moved = true;
      onDragStart();
    }
    event.currentTarget.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function endGesture(event: PointerEvent<HTMLButtonElement>) {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (!gesture?.moved) return;
    clickSuppressedRef.current = true;
    const from = event.currentTarget.getBoundingClientRect();
    moveTo(cornerFromPoint(from.left + from.width / 2, from.top + from.height / 2), from);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const direction = ARROW_DIRECTIONS[event.key as keyof typeof ARROW_DIRECTIONS];
    if (!event.altKey || !direction) return;
    event.preventDefault();
    moveTo(moveCorner(corner, direction), event.currentTarget.getBoundingClientRect());
  }

  function consumeSuppressedClick() {
    const suppressed = clickSuppressedRef.current;
    clickSuppressedRef.current = false;
    return suppressed;
  }

  return {
    corner,
    elementRef,
    consumeSuppressedClick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endGesture,
      onPointerCancel: endGesture,
      onKeyDown,
    },
  };
}
