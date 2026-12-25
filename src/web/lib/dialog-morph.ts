export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MorphOrigin {
  anchor: HTMLElement | null;
  rect: Box;
  radius: number;
  color: string;
  plus: Box | null;
}

const CLICKABLE = "button, a, [role=button], [role=menuitem], [role=option]";
const ORIGIN_MAX_AGE_MS = 1000;
const MORPH_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const FADE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
export const OPEN_MS = 450;
const CLOSE_MS = 300;
const CONTENT_DELAY_MS = 120;

let lastClick: (MorphOrigin & { time: number }) | null = null;

const centerX = (box: Box) => box.left + box.width / 2;
const centerY = (box: Box) => box.top + box.height / 2;

export function morphFrames(origin: Box, popup: Box, originRadius: number, popupRadius: number) {
  const x = centerX(origin) - centerX(popup);
  const y = centerY(origin) - centerY(popup);
  const insetX = Math.max(0, (popup.width - origin.width) / 2);
  const insetY = Math.max(0, (popup.height - origin.height) / 2);
  const radius = Math.min(originRadius, origin.width / 2, origin.height / 2);
  return {
    x,
    y,
    from: {
      transform: `translate(${x}px, ${y}px)`,
      clipPath: `inset(${insetY}px ${insetX}px round ${radius}px)`,
    },
    to: {
      transform: "translate(0px, 0px)",
      clipPath: `inset(-1px round ${popupRadius + 1}px)`,
    },
  };
}

function describe(element: HTMLElement, anchor: HTMLElement | null): MorphOrigin {
  const style = getComputedStyle(element);
  return {
    anchor,
    rect: element.getBoundingClientRect(),
    radius: Number.parseFloat(style.borderTopLeftRadius) || 0,
    color: style.backgroundColor,
    plus: element.querySelector(".lucide-plus")?.getBoundingClientRect() ?? null,
  };
}

function anchorFor(element: HTMLElement) {
  if (element.getAttribute("role") === "option") return null;
  if (element.getAttribute("role") !== "menuitem") return element;
  const triggerId = element.closest("[role=menu]")?.getAttribute("aria-labelledby");
  return triggerId ? document.getElementById(triggerId) : null;
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(CLICKABLE) : null;
      if (!(target instanceof HTMLElement) || !target.getBoundingClientRect().width) return;
      lastClick = { ...describe(target, anchorFor(target)), time: performance.now() };
    },
    true,
  );
}

export function takeOrigin(): MorphOrigin | null {
  return lastClick && performance.now() - lastClick.time < ORIGIN_MAX_AGE_MS ? lastClick : null;
}

function visibleAnchor(origin: MorphOrigin | null) {
  const anchor = origin?.anchor;
  if (!anchor?.isConnected) return null;
  const rect = anchor.getBoundingClientRect();
  const onScreen =
    rect.width > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth;
  return onScreen ? describe(anchor, anchor) : null;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isPainted = (color: string) => color !== "transparent" && color !== "rgba(0, 0, 0, 0)";

export function animateDialog(
  popup: HTMLElement,
  opening: boolean,
  origin: MorphOrigin | null,
  running: Animation[],
): Animation[] {
  if (typeof popup.animate !== "function") return [];

  const interrupted = running.some((animation) => animation.playState === "running");
  const style = getComputedStyle(popup);
  const current = interrupted
    ? {
        transform: style.transform,
        clipPath: style.clipPath,
        opacity: style.opacity,
        backgroundColor: style.backgroundColor,
      }
    : null;
  const children = [...popup.children].map((element) => {
    if (!interrupted) return { element, current: null };
    const { opacity, transform } = getComputedStyle(element);
    return { element, current: { opacity, transform } };
  });
  for (const animation of running) animation.cancel();

  const timing: KeyframeAnimationOptions = {
    duration: opening ? OPEN_MS : CLOSE_MS,
    easing: MORPH_EASING,
    fill: opening ? "none" : "forwards",
  };
  const play = (
    element: Element,
    hidden: Keyframe,
    shown: Keyframe,
    options: KeyframeAnimationOptions,
    start: Keyframe | null = null,
  ) => element.animate(opening ? [start ?? hidden, shown] : [start ?? shown, hidden], options);

  if (reducedMotion()) {
    return [
      play(
        popup,
        { opacity: 0 },
        { opacity: 1 },
        { ...timing, duration: opening ? 150 : CLOSE_MS, easing: FADE_EASING },
      ),
    ];
  }

  const source = opening ? origin : visibleAnchor(origin);
  if (!source) {
    return [
      play(
        popup,
        { opacity: 0, transform: "scale(0.96)" },
        { opacity: 1, transform: "scale(1)" },
        { ...timing, duration: opening ? 250 : CLOSE_MS, easing: FADE_EASING },
        current && { opacity: current.opacity, transform: current.transform },
      ),
    ];
  }

  const popupRect = popup.getBoundingClientRect();
  const { x, y, from, to } = morphFrames(
    source.rect,
    popupRect,
    source.radius,
    Number.parseFloat(style.borderTopLeftRadius) || 0,
  );
  const painted = isPainted(source.color);
  const animations = [
    play(
      popup,
      painted ? { ...from, backgroundColor: source.color } : from,
      painted ? { ...to, backgroundColor: style.backgroundColor } : to,
      timing,
      current,
    ),
  ];

  const contentTiming: KeyframeAnimationOptions = opening
    ? { duration: 200, delay: CONTENT_DELAY_MS, easing: FADE_EASING, fill: "backwards" }
    : { duration: CONTENT_DELAY_MS, easing: FADE_EASING, fill: "forwards" };
  for (const { element: child, current: childCurrent } of children) {
    const isClose = child.getAttribute("data-slot") === "dialog-close";
    if (isClose && source.plus) {
      const closeRect = child.getBoundingClientRect();
      const dx = centerX(source.plus) - (centerX(closeRect) + x);
      const dy = centerY(source.plus) - (centerY(closeRect) + y);
      animations.push(
        play(
          child,
          { transform: `translate(${dx}px, ${dy}px) rotate(45deg)` },
          { transform: "translate(0px, 0px) rotate(0deg)" },
          timing,
          childCurrent && { transform: childCurrent.transform },
        ),
      );
    } else {
      const start = childCurrent && { opacity: childCurrent.opacity };
      animations.push(play(child, { opacity: 0 }, { opacity: 1 }, contentTiming, start));
    }
  }
  return animations;
}
