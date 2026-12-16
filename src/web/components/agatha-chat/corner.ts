export type ChatCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type SidebarState = "expanded" | "collapsed";

const STORAGE_KEY = "agatha.chatCorner";
const DEFAULT_CORNER: ChatCorner = "bottom-right";
const CORNERS: ChatCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

export function readStoredCorner(): ChatCorner {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return CORNERS.find((corner) => corner === stored) ?? DEFAULT_CORNER;
  } catch {
    return DEFAULT_CORNER;
  }
}

export function storeCorner(corner: ChatCorner) {
  try {
    window.localStorage.setItem(STORAGE_KEY, corner);
  } catch {
    return;
  }
}

export function cornerFromPoint(x: number, y: number): ChatCorner {
  const vertical = y < window.innerHeight / 2 ? "top" : "bottom";
  const horizontal = x < window.innerWidth / 2 ? "left" : "right";
  return `${vertical}-${horizontal}`;
}

export function moveCorner(corner: ChatCorner, direction: "left" | "right" | "up" | "down") {
  const [vertical, horizontal] = corner.split("-");
  if (direction === "left" || direction === "right")
    return `${vertical}-${direction}` as ChatCorner;
  return `${direction === "up" ? "top" : "bottom"}-${horizontal}` as ChatCorner;
}

export function popoverPlacement(corner: ChatCorner) {
  return {
    side: corner.startsWith("bottom") ? ("top" as const) : ("bottom" as const),
    align: corner.endsWith("right") ? ("end" as const) : ("start" as const),
  };
}

const VERTICAL_CLASSES = {
  top: "top-[calc(4.5rem+env(safe-area-inset-top))]",
  bottom: "bottom-[max(1rem,env(safe-area-inset-bottom))]",
};

const HORIZONTAL_CLASSES: Record<"left" | "right", Record<SidebarState, string>> = {
  left: {
    expanded:
      "left-[max(1rem,env(safe-area-inset-left))] md:left-[calc(var(--sidebar-width)+1rem)]",
    collapsed:
      "left-[max(1rem,env(safe-area-inset-left))] md:left-[calc(var(--sidebar-width-icon)+1.5rem)]",
  },
  right: {
    expanded: "right-[max(1rem,env(safe-area-inset-right))]",
    collapsed: "right-[max(1rem,env(safe-area-inset-right))]",
  },
};

export function cornerClasses(corner: ChatCorner, sidebarState: SidebarState) {
  const [vertical, horizontal] = corner.split("-") as ["top" | "bottom", "left" | "right"];
  return `${VERTICAL_CLASSES[vertical]} ${HORIZONTAL_CLASSES[horizontal][sidebarState]}`;
}
