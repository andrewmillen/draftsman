import type { Floor, Point, SketchStroke } from "./types";
import { noteAt } from "./notes";

/**
 * The sketch: rough red-pencil lines drawn under a floor before (or while) it's planned. It's
 * only lines. Nothing in it is a wall, so nothing snaps to it and nothing checks it.
 */

export function sketchStrokes(floor: Floor): SketchStroke[] {
  return floor.sketch ?? [];
}

/**
 * Where a straight line from `from` toward `raw` goes: level, plumb or at 45°, whichever is
 * nearest, and as far along that way as the cursor has gone.
 */
export function straighten(from: Point, raw: Point): Point {
  const dx = raw.x - from.x;
  const dy = raw.y - from.y;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const along = Math.max(0, dx * ux + dy * uy);
  return { x: from.x + ux * along, y: from.y + uy * along };
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The strokes passing within `tolerance` (feet) of a point. */
export function strokesNear(floor: Floor, at: Point, tolerance: number): string[] {
  return sketchStrokes(floor)
    .filter((s) => s.points.some((p, i) => i > 0 && distanceToSegment(at, s.points[i - 1], p) <= tolerance))
    .map((s) => s.id);
}

/** The strokes the eraser touches moving from `a` to `b`, tested every half tolerance along the way. */
export function strokesAlong(floor: Floor, a: Point, b: Point, tolerance: number): string[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (tolerance / 2)));
  const hit = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    for (const id of strokesNear(floor, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, tolerance)) hit.add(id);
  }
  return [...hit];
}

/** The end of another stroke within `tolerance` of a point, to start a new one from: lines join up. */
export function strokeEndNear(floor: Floor, at: Point, tolerance: number): Point | null {
  let best: Point | null = null;
  let bestD = tolerance;
  for (const s of sketchStrokes(floor)) {
    for (const p of [s.points[0], s.points[s.points.length - 1]]) {
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d <= bestD) {
        best = p;
        bestD = d;
      }
    }
  }
  return best;
}

/** The sketch's notes the eraser touches moving from `a` to `b`. */
export function sketchNotesAlong(floor: Floor, a: Point, b: Point, tolerance: number, font: string): string[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (tolerance / 2)));
  const hit = new Set<string>();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const n = noteAt(floor, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, font, true, tolerance);
    if (n) hit.add(n.id);
  }
  return [...hit];
}
