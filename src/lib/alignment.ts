import type { Floor, Point } from "./types";

/**
 * Smart guides, as in Figma: while you place or move a corner, it lines up with the corners of
 * other walls, even ones it isn't connected to, so two parallel walls can start and end at
 * exactly the same place. A guide line is drawn from the corner it lined up with.
 */

export type AlignGuide = { from: Point; to: Point };

export type Aligned = { point: Point; guides: AlignGuide[] };

/** Coordinates closer than this (feet) count as already aligned, for showing extra guides. */
const EXACT = 1e-6;

type AlignOptions = {
  /** How far (feet) a coordinate may move to line up. */
  tolerance: number;
  /** Corners to ignore: the one being moved, and anything moving with it. */
  exclude?: Set<string>;
  /**
   * The point is confined to a line (a wall drawn at a snapped angle from its start corner):
   * only positions along it are considered.
   */
  ray?: { origin: Point; through: Point };
};

function candidates(floor: Floor, exclude?: Set<string>): Point[] {
  return Object.values(floor.nodes)
    .filter((n) => !exclude?.has(n.id))
    .map((n) => n.point);
}

/** Guides for every corner already lined up with `point` (nearest one per axis). */
function guidesAt(point: Point, others: Point[]): AlignGuide[] {
  const guides: AlignGuide[] = [];
  let bestX: Point | null = null;
  let bestY: Point | null = null;
  for (const p of others) {
    if (Math.abs(p.x - point.x) < 1e-4 && Math.abs(p.y - point.y) > EXACT) {
      if (!bestX || Math.abs(p.y - point.y) < Math.abs(bestX.y - point.y)) bestX = p;
    }
    if (Math.abs(p.y - point.y) < 1e-4 && Math.abs(p.x - point.x) > EXACT) {
      if (!bestY || Math.abs(p.x - point.x) < Math.abs(bestY.x - point.x)) bestY = p;
    }
  }
  if (bestX) guides.push({ from: bestX, to: point });
  if (bestY) guides.push({ from: bestY, to: point });
  return guides;
}

/**
 * Nudges `point` so it lines up horizontally and/or vertically with another corner, if one is
 * within `tolerance`. Off a ray, x and y align independently; on a ray, the point slides along
 * it to where it crosses a corner's vertical or horizontal line.
 */
export function alignPoint(point: Point, floor: Floor, opts: AlignOptions): Aligned {
  const others = candidates(floor, opts.exclude);
  if (others.length === 0) return { point, guides: [] };
  const { tolerance, ray } = opts;

  if (!ray) {
    let x: number | null = null;
    let y: number | null = null;
    for (const p of others) {
      if (Math.abs(p.x - point.x) < tolerance && (x === null || Math.abs(p.x - point.x) < Math.abs(x - point.x))) x = p.x;
      if (Math.abs(p.y - point.y) < tolerance && (y === null || Math.abs(p.y - point.y) < Math.abs(y - point.y))) y = p.y;
    }
    const aligned = { x: x ?? point.x, y: y ?? point.y };
    return { point: aligned, guides: guidesAt(aligned, others) };
  }

  const d = { x: ray.through.x - ray.origin.x, y: ray.through.y - ray.origin.y };
  const len = Math.hypot(d.x, d.y);
  if (len < EXACT) return { point, guides: [] };
  const u = { x: d.x / len, y: d.y / len };

  // Where the ray crosses each corner's vertical (x = c) and horizontal (y = c) lines.
  let best: { point: Point; dist: number } | null = null;
  const consider = (t: number) => {
    if (t <= EXACT) return; // behind or at the start
    const p = { x: ray.origin.x + u.x * t, y: ray.origin.y + u.y * t };
    const dist = Math.hypot(p.x - point.x, p.y - point.y);
    if (dist < tolerance && (!best || dist < best.dist)) best = { point: p, dist };
  };
  for (const c of others) {
    if (Math.abs(u.x) > 1e-3) consider((c.x - ray.origin.x) / u.x);
    if (Math.abs(u.y) > 1e-3) consider((c.y - ray.origin.y) / u.y);
  }
  const chosen: Point = best ? (best as { point: Point }).point : point;
  // Clean up float noise so the coordinate matches the corner it lined up with exactly.
  const exact = { x: snapTo(chosen.x, others.map((p) => p.x)), y: snapTo(chosen.y, others.map((p) => p.y)) };
  return { point: exact, guides: best ? guidesAt(exact, others) : [] };
}

function snapTo(v: number, values: number[]): number {
  for (const c of values) if (Math.abs(c - v) < 1e-6) return c;
  return v;
}

/**
 * For moving a whole wall: the smallest extra shift (per axis) that lines either of its corners
 * up with another corner. Returns the adjusted offset and the guides to show.
 */
export function alignOffset(
  corners: Point[],
  delta: Point,
  floor: Floor,
  opts: { tolerance: number; exclude: Set<string>; lockX?: boolean; lockY?: boolean }
): { delta: Point; guides: AlignGuide[] } {
  const others = candidates(floor, opts.exclude);
  let adjustX: number | null = null;
  let adjustY: number | null = null;
  for (const c of corners) {
    const moved = { x: c.x + delta.x, y: c.y + delta.y };
    for (const p of others) {
      const dx = p.x - moved.x;
      const dy = p.y - moved.y;
      if (!opts.lockX && Math.abs(dx) < opts.tolerance && (adjustX === null || Math.abs(dx) < Math.abs(adjustX))) adjustX = dx;
      if (!opts.lockY && Math.abs(dy) < opts.tolerance && (adjustY === null || Math.abs(dy) < Math.abs(adjustY))) adjustY = dy;
    }
  }
  const next = { x: delta.x + (adjustX ?? 0), y: delta.y + (adjustY ?? 0) };
  const guides = corners.flatMap((c) => guidesAt({ x: c.x + next.x, y: c.y + next.y }, others));
  return { delta: next, guides };
}
