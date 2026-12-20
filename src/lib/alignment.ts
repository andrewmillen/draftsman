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
  /** More points to line up with, besides the corners (see flushAnchors). */
  extra?: Point[];
};

function candidates(floor: Floor, exclude?: Set<string>, extra: Point[] = []): Point[] {
  return [
    ...Object.values(floor.nodes)
      .filter((n) => !exclude?.has(n.id))
      .map((n) => n.point),
    ...extra,
  ];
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
  const others = candidates(floor, opts.exclude, opts.extra);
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
): { delta: Point; guides: AlignGuide[]; adjust: { x: number | null; y: number | null } } {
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
  return { delta: next, guides, adjust: { x: adjustX, y: adjustY } };
}

/**
 * A straight edge a wall can be set flush against, such as a side of a stair: the line x = `at`
 * (axis "x", running from y = `from` to `to`) or y = `at` (axis "y", from x = `from` to `to`).
 */
export type FlushEdge = {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
  /** Which way is out of the outline it's a side of: toward greater `axis`, or less. */
  out: 1 | -1;
};

/**
 * Where a wall `thickness` thick would have its centerline to sit flush against the outside of
 * each square edge of these outlines (a stair's sides): the edge's two ends, moved out by half
 * the thickness. Lined up with like corners while drawing, a wall started beside a stair lands
 * with its face on the stair's side, and ends square with the stair's end.
 */
export function flushAnchors(outlines: Point[][], thickness: number): Point[] {
  const anchors: Point[] = [];
  for (const poly of outlines) {
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const square = Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6;
      if (!square || len < 1e-6) return;
      // Out: away from the outline's inside.
      let n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (inside({ x: mid.x + n.x * 0.01, y: mid.y + n.y * 0.01 }, poly)) n = { x: -n.x, y: -n.y };
      const off = thickness / 2;
      anchors.push({ x: a.x + n.x * off, y: a.y + n.y * off }, { x: b.x + n.x * off, y: b.y + n.y * off });
    });
  }
  return anchors;
}

/** Even-odd point in polygon (geometry.ts has one too, but imports this module). */
function inside(p: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** The square edges of each outline given (a stair's sides, its landing's), as flush edges. */
export function outlineEdges(outlines: Point[][]): FlushEdge[] {
  const edges: FlushEdge[] = [];
  for (const poly of outlines) {
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const upright = Math.abs(a.x - b.x) < 1e-6;
      if (!upright && Math.abs(a.y - b.y) >= 1e-6) return;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) return;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const beyond = upright ? { x: mid.x + 0.01, y: mid.y } : { x: mid.x, y: mid.y + 0.01 };
      const out = inside(beyond, poly) ? -1 : 1;
      if (upright) edges.push({ axis: "x", at: a.x, from: Math.min(a.y, b.y), to: Math.max(a.y, b.y), out });
      else edges.push({ axis: "y", at: a.y, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x), out });
    });
  }
  return edges;
}

/**
 * For moving a square (up-and-down or across) wall: the smallest extra shift that sets one of its
 * faces flush with an edge running beside it, as a stair well's wall meets the stair's side. Only
 * edges alongside the wall count (overlapping it, give or take `reach` feet), so a stair across
 * the room doesn't pull it. Per axis, null where nothing's in reach.
 */
export function alignFaces(
  start: Point,
  end: Point,
  thickness: number,
  delta: Point,
  edges: FlushEdge[],
  opts: { tolerance: number; reach?: number; lockX?: boolean; lockY?: boolean }
): { adjust: { x: number | null; y: number | null }; guides: AlignGuide[] } {
  const reach = opts.reach ?? 1;
  const vertical = Math.abs(start.x - end.x) < 1e-6;
  const horizontal = Math.abs(start.y - end.y) < 1e-6;
  const adjust: { x: number | null; y: number | null } = { x: null, y: null };
  if (!vertical && !horizontal) return { adjust, guides: [] };
  const axis = vertical ? "x" : "y";
  if ((axis === "x" && opts.lockX) || (axis === "y" && opts.lockY)) return { adjust, guides: [] };

  // Where the wall's centerline sits across, and the stretch it covers along, once moved.
  const across = vertical ? start.x + delta.x : start.y + delta.y;
  const a = vertical ? start.y + delta.y : start.x + delta.x;
  const b = vertical ? end.y + delta.y : end.x + delta.x;
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];

  let best: { d: number; edge: FlushEdge; face: number } | null = null;
  for (const edge of edges) {
    if (edge.axis !== axis || edge.to < lo - reach || edge.from > hi + reach) continue;
    for (const side of [-1, 1]) {
      const face = across + (side * thickness) / 2;
      const d = edge.at - face;
      if (Math.abs(d) < opts.tolerance && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, edge, face: edge.at };
    }
  }
  if (!best) return { adjust, guides: [] };
  adjust[axis] = best.d;

  // A guide down the edge, out to the wall's face where it lines up.
  const { edge, face } = best;
  const near = (v: number) => Math.max(edge.from, Math.min(edge.to, v));
  const along = Math.abs(near(lo) - lo) <= Math.abs(near(hi) - hi) ? lo : hi;
  const fromAlong = near(along) === along ? (Math.abs(edge.from - along) < Math.abs(edge.to - along) ? edge.to : edge.from) : near(along);
  const pt = (alongV: number) => (vertical ? { x: face, y: alongV } : { x: alongV, y: face });
  return { adjust, guides: [{ from: pt(fromAlong), to: pt(along) }] };
}

/**
 * For dragging a wall's corner: where it goes, near an edge, for a wall as thick as one of
 * `thicknesses` to sit flush along the edge's outside, or to end square with the edge's end. Only
 * edges it's beside count (within `reach` feet of them), so a stair across the room doesn't pull
 * it. Per axis, null where nothing's in reach.
 */
export function flushCorner(
  point: Point,
  thicknesses: number[],
  edges: FlushEdge[],
  opts: { tolerance: number; reach?: number }
): { x: number | null; y: number | null; guides: (at: Point) => AlignGuide[] } {
  const reach = opts.reach ?? 1;
  type Hit = { value: number; d: number; from: Point };
  const best: { x: Hit | null; y: Hit | null } = { x: null, y: null };
  const consider = (axis: "x" | "y", value: number, from: Point) => {
    const d = Math.abs(value - point[axis]);
    if (d < opts.tolerance && (!best[axis] || d < best[axis]!.d - 1e-9)) best[axis] = { value, d, from };
  };
  for (const edge of edges) {
    const along = edge.axis === "x" ? "y" : "x";
    const at = (across: number, alongV: number): Point => (edge.axis === "x" ? { x: across, y: alongV } : { x: alongV, y: across });
    if (point[along] < edge.from - reach || point[along] > edge.to + reach) continue;
    for (const t of thicknesses) {
      const line = edge.at + (edge.out * t) / 2;
      if (Math.abs(point[edge.axis] - line) > Math.max(reach, opts.tolerance)) continue;
      // Beside it; and square with whichever of its ends is near.
      const nearEnd = Math.abs(point[along] - edge.from) <= Math.abs(point[along] - edge.to) ? edge.from : edge.to;
      consider(edge.axis, line, at(edge.at, nearEnd === edge.from ? edge.to : edge.from));
      consider(along, nearEnd, at(edge.at, nearEnd));
    }
  }
  const { x, y } = best;
  return {
    x: x?.value ?? null,
    y: y?.value ?? null,
    // From the stair's corner to the wall's, down each axis it settled on.
    guides: (p) =>
      [
        x && { from: { x: p.x, y: x.from.y }, to: p },
        y && { from: { x: y.from.x, y: p.y }, to: p },
      ].filter((g): g is AlignGuide => !!g && Math.hypot(g.from.x - g.to.x, g.from.y - g.to.y) > 1e-6),
  };
}
