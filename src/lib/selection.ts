import type { Floor, Point } from "./types";
import type { MultiSelection } from "./store";
import { distance, pointInPolygon, projectOntoSegment, wallPolygon } from "./geometry";
import { fixtureOutline } from "./fixtures";
import { counterPieces } from "./counters";

/**
 * Picking with a selection box, the way CAD programs do it:
 * - drag to the right (a "window"): only what's wholly inside the box,
 * - drag to the left (a "crossing"): anything the box touches.
 * Walls are tested as their full thickness; doors and windows as the gap they cut in the wall;
 * fixtures and counters as their outlines.
 */

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type BoxMode = "window" | "crossing";

export function boxFrom(a: Point, b: Point): Box {
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}

function inside(p: Point, box: Box) {
  return p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;
}

/** Whether a convex polygon and a box overlap (separating axis test). */
function overlaps(poly: Point[], box: Box): boolean {
  const rect = [
    { x: box.x0, y: box.y0 },
    { x: box.x1, y: box.y0 },
    { x: box.x1, y: box.y1 },
    { x: box.x0, y: box.y1 },
  ];
  const axes: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    axes.push({ x: -(q.y - p.y), y: q.x - p.x });
  });
  return axes.every((axis) => {
    const proj = (pts: Point[]) => pts.map((p) => p.x * axis.x + p.y * axis.y);
    const a = proj(poly);
    const b = proj(rect);
    return Math.max(...a) >= Math.min(...b) && Math.max(...b) >= Math.min(...a);
  });
}

/** The outline of each wall and each door or window, in plan coordinates. */
function shapes(floor: Floor) {
  const walls: { id: string; poly: Point[]; start: Point; end: Point; half: number }[] = [];
  const openings: { id: string; poly: Point[] }[] = [];
  for (const wall of floor.walls) {
    const start = floor.nodes[wall.startNodeId]?.point;
    const end = floor.nodes[wall.endNodeId]?.point;
    if (!start || !end || distance(start, end) < 1e-9) continue;
    walls.push({ id: wall.id, poly: wallPolygon(start, end, wall.thickness), start, end, half: wall.thickness / 2 });
    const len = distance(start, end);
    const dir = { x: (end.x - start.x) / len, y: (end.y - start.y) / len };
    for (const o of floor.openings) {
      if (o.wallId !== wall.id) continue;
      const a = { x: start.x + dir.x * (o.offset - o.width / 2), y: start.y + dir.y * (o.offset - o.width / 2) };
      const b = { x: start.x + dir.x * (o.offset + o.width / 2), y: start.y + dir.y * (o.offset + o.width / 2) };
      openings.push({ id: o.id, poly: wallPolygon(a, b, wall.thickness) });
    }
  }
  return { walls, openings };
}

/** Everything a selection box picks. */
export function itemsInBox(floor: Floor, box: Box, mode: BoxMode): MultiSelection {
  const { walls, openings } = shapes(floor);
  const hit = (poly: Point[]) => (mode === "window" ? poly.every((p) => inside(p, box)) : overlaps(poly, box));
  return {
    walls: walls.filter((w) => hit(w.poly)).map((w) => w.id),
    openings: openings.filter((o) => hit(o.poly)).map((o) => o.id),
    fixtures: floor.fixtures.filter((f) => hit(fixtureOutline(f))).map((f) => f.id),
    counters: floor.counters
      .filter((c) => {
        const pieces = counterPieces(c);
        return mode === "window" ? pieces.every(hit) : pieces.some(hit);
      })
      .map((c) => c.id),
  };
}

/** The door, window, fixture or wall under a point (doors and windows first: they sit in walls). */
export function itemAt(
  floor: Floor,
  point: Point,
  tolerance: number
): { kind: "wall" | "opening" | "fixture" | "counter"; id: string } | null {
  const { walls, openings } = shapes(floor);
  for (const o of openings) if (pointInPolygon(point, o.poly)) return { kind: "opening", id: o.id };
  for (let i = floor.fixtures.length - 1; i >= 0; i--) {
    const f = floor.fixtures[i];
    if (pointInPolygon(point, fixtureOutline(f))) return { kind: "fixture", id: f.id };
  }
  for (const c of floor.counters) {
    if (counterPieces(c).some((piece) => pointInPolygon(point, piece))) return { kind: "counter", id: c.id };
  }
  let best: { id: string; d: number } | null = null;
  for (const w of walls) {
    const t = projectOntoSegment(point, w.start, w.end);
    const len = distance(w.start, w.end);
    const on = { x: w.start.x + ((w.end.x - w.start.x) * t) / len, y: w.start.y + ((w.end.y - w.start.y) * t) / len };
    const d = distance(point, on);
    if (d <= w.half + tolerance && (!best || d < best.d)) best = { id: w.id, d };
  }
  return best ? { kind: "wall", id: best.id } : null;
}

/** Adds `b` to `a`, or with `toggle`, flips each of b's items in or out of a. */
export function combine(a: MultiSelection, b: MultiSelection, toggle = false): MultiSelection {
  const merge = (x: string[], y: string[]) => {
    const set = new Set(x);
    for (const id of y) {
      if (toggle && set.has(id)) set.delete(id);
      else set.add(id);
    }
    return [...set];
  };
  return { walls: merge(a.walls, b.walls), openings: merge(a.openings, b.openings), fixtures: merge(a.fixtures, b.fixtures), counters: merge(a.counters, b.counters) };
}
