import type { Point } from "@/lib/types";

const EDGE_MARGIN = 8;
/** Keeps panels below the floating header. */
const TOP_MARGIN = 68;

/**
 * Experiment: a selected thing's menu docks in the bottom left corner of the canvas, in line
 * with the tool rail above it, rather than beside the thing. False puts menus back beside it.
 */
export const DOCK_MENUS = true;
/** The docked corner's inset from the left and the bottom, as the floating islands' (Tailwind's 4). */
export const DOCK_INSET = 16;
/** The widest a docked menu gets (the wall's bar, with its join button): the hint keeps right of it. */
export const DOCK_RESERVE = DOCK_INSET + 380 + 12;

/** Where a docked panel of this size sits: bottom left, but never up under the header. */
export function dockedPanel(container: { width: number; height: number }, size: { width: number; height: number }) {
  return { left: DOCK_INSET, top: Math.max(TOP_MARGIN, container.height - size.height - DOCK_INSET) };
}

/**
 * Picks the first candidate side where the whole panel fits in the container, falling back to
 * the first candidate nudged inside the edges. (Or, with DOCK_MENUS, the bottom left corner.)
 */
export function placePanel({
  anchor,
  container,
  size,
  candidates,
}: {
  anchor: Point;
  container: { width: number; height: number };
  size: { width: number; height: number };
  candidates: { dir: Point; distance: number }[];
}): { left: number; top: number } {
  if (DOCK_MENUS) return dockedPanel(container, size);
  const boxFor = ({ dir, distance }: { dir: Point; distance: number }) => {
    const x = anchor.x + dir.x * distance;
    const y = anchor.y + dir.y * distance;
    // Anchor the panel by the edge nearest the opening.
    if (Math.abs(dir.x) > Math.abs(dir.y)) {
      return { left: dir.x > 0 ? x : x - size.width, top: y - size.height / 2 };
    }
    return { left: x - size.width / 2, top: dir.y > 0 ? y : y - size.height };
  };
  const fits = (b: { left: number; top: number }) =>
    b.left >= EDGE_MARGIN &&
    b.top >= TOP_MARGIN &&
    b.left + size.width <= container.width - EDGE_MARGIN &&
    b.top + size.height <= container.height - EDGE_MARGIN;

  const boxes = candidates.map(boxFor);
  const chosen = boxes.find(fits) ?? boxes[0];
  return {
    left: Math.min(Math.max(chosen.left, EDGE_MARGIN), container.width - size.width - EDGE_MARGIN),
    top: Math.min(Math.max(chosen.top, TOP_MARGIN), container.height - size.height - EDGE_MARGIN),
  };
}

