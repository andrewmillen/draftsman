import type { Floor, Outdoor, OutdoorKind, OutdoorMaterial, Point } from "./types";
import { constrainToAngle, distance, lockedDirection, onLine, pointInPolygon, polygonArea } from "./geometry";
import { computeWallOutlines } from "./wallOutlines";
import { isRoomLine } from "./wallTypes";

/** What the Patio tool draws: outlines built on. (A bed's outline is drawn with Landscape.) */
export type SurfaceKind = "patio" | "deck" | "porch";
export const SURFACE_KINDS: SurfaceKind[] = ["patio", "deck", "porch"];

export const OUTDOOR_KINDS: Record<
  OutdoorKind,
  { label: string; description: string; materials: OutdoorMaterial[] }
> = {
  patio: {
    label: "Patio",
    description: "Lay it against the house or out in the yard.",
    materials: ["pavers", "concrete", "gravel"],
  },
  deck: {
    label: "Deck",
    description: "The boards run along its longest side.",
    materials: ["boards"],
  },
  porch: {
    label: "Porch",
    description: "Adds a post at each corner that stands clear of the house, to hold up the roof.",
    materials: ["boards", "concrete"],
  },
  bed: {
    label: "Planting bed",
    description: "A bed for planting, mulched or graveled between the plants. Put shrubs and trees in it.",
    materials: ["mulch", "gravel"],
  },
  path: {
    label: "Path",
    description: "A path or walk, drawn along its middle: concrete, pavers, gravel or stepping stones.",
    materials: ["concrete", "pavers", "gravel", "stones"],
  },
};

export const OUTDOOR_MATERIALS: Record<OutdoorMaterial, { label: string }> = {
  concrete: { label: "Concrete" },
  pavers: { label: "Pavers" },
  gravel: { label: "Gravel" },
  boards: { label: "Boards" },
  stones: { label: "Stepping stones" },
  mulch: { label: "Mulch" },
};

/** Path widths on offer (inches): a garden path, a walk, a front walk two can use side by side. */
export const PATH_WIDTHS_IN = [24, 36, 48, 60];
export const DEFAULT_PATH_WIDTH_IN = 36;
/** A porch post's size (a 6×6). */
export const PORCH_POST_FT = 5.5 / 12;

/** Whether it's an outline (a patio, deck, porch or bed), as against a path drawn along its middle. */
export function isSurface(kind: OutdoorKind): boolean {
  return kind !== "path";
}

/** A patio, deck or porch: what the Patio tool draws, and its key steps through. */
export function isPatioKind(kind: OutdoorKind): kind is SurfaceKind {
  return (SURFACE_KINDS as OutdoorKind[]).includes(kind);
}

export function outdoorMaterial(o: Pick<Outdoor, "kind" | "material">): OutdoorMaterial {
  const allowed = OUTDOOR_KINDS[o.kind].materials;
  return o.material && allowed.includes(o.material) ? o.material : allowed[0];
}

export function outdoorWidth(o: Pick<Outdoor, "width">): number {
  return o.width ?? DEFAULT_PATH_WIDTH_IN / 12;
}

export function outdoors(floor: Floor): Outdoor[] {
  return floor.outdoors ?? [];
}

/** How long a path is, along its middle. */
export function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** A path's pieces: one four-sided slab per straight stretch, meeting its neighbours on the miter. */
export function pathPieces(points: Point[], width: number): Point[][] {
  const pts = points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 1e-6);
  if (pts.length < 2) return [];
  const half = width / 2;
  const normals = pts.slice(1).map((b, i) => {
    const a = pts[i];
    const len = distance(a, b);
    return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  });
  // At each point, the offset to either side: square at the ends, mitered (and capped) at bends.
  const offsets = pts.map((_, i) => {
    const before = normals[i - 1];
    const after = normals[i];
    if (!before) return after;
    if (!after) return before;
    const mx = before.x + after.x;
    const my = before.y + after.y;
    const len = Math.hypot(mx, my);
    if (len < 1e-6) return after;
    const cos = (mx / len) * after.x + (my / len) * after.y;
    const scale = 1 / Math.max(cos, 0.35);
    return { x: (mx / len) * scale, y: (my / len) * scale };
  });
  const side = (i: number, s: 1 | -1) => ({ x: pts[i].x + offsets[i].x * half * s, y: pts[i].y + offsets[i].y * half * s });
  return pts.slice(1).map((_, i) => [side(i, 1), side(i + 1, 1), side(i + 1, -1), side(i, -1)]);
}

/** Whether any of its corners is rounded off into a curve. */
export function isCurved(o: Pick<Outdoor, "curves">): boolean {
  return !!o.curves?.some(Boolean);
}

/** How far a curve's handles reach along a side: what makes a square with every corner curved a circle. */
const CURVE_REACH = 0.39;

/**
 * Side `i` of an outline, from its corner to the next, as a line of points. Between two square
 * corners it's straight. At a curved corner the edge runs smoothly through, turning evenly from
 * the side before to the side after; at a square one it just ends.
 */
export function outdoorSide(o: Pick<Outdoor, "points" | "curves">, i: number): Point[] {
  const pts = o.points;
  const n = pts.length;
  const j = (i + 1) % n;
  const [a, b] = [pts[i], pts[j]];
  const [curvedA, curvedB] = [!!o.curves?.[i], !!o.curves?.[j]];
  const len = distance(a, b);
  if (n < 3 || len < 1e-6 || (!curvedA && !curvedB)) return [a, b];
  // Which way the edge runs through a curved corner: midway between its two sides' directions.
  const through = (k: number): Point => {
    const prev = pts[(k + n - 1) % n];
    const next = pts[(k + 1) % n];
    const [l1, l2] = [distance(prev, pts[k]) || 1, distance(pts[k], next) || 1];
    const d1 = { x: (pts[k].x - prev.x) / l1, y: (pts[k].y - prev.y) / l1 };
    const sum = { x: d1.x + (next.x - pts[k].x) / l2, y: d1.y + (next.y - pts[k].y) / l2 };
    const l = Math.hypot(sum.x, sum.y);
    // Doubling straight back: across the spike, rather than no way at all.
    return l < 1e-6 ? { x: -d1.y, y: d1.x } : { x: sum.x / l, y: sum.y / l };
  };
  const reach = len * CURVE_REACH;
  const ta = curvedA ? through(i) : null;
  const tb = curvedB ? through(j) : null;
  let c1 = ta && { x: a.x + ta.x * reach, y: a.y + ta.y * reach };
  let c2 = tb && { x: b.x - tb.x * reach, y: b.y - tb.y * reach };
  // Out of a square corner, it heads straight for the curve at the other end.
  c1 ??= { x: a.x + (c2!.x - a.x) * 0.5, y: a.y + (c2!.y - a.y) * 0.5 };
  c2 ??= { x: b.x + (c1.x - b.x) * 0.5, y: b.y + (c1.y - b.y) * 0.5 };
  const steps = Math.max(8, Math.min(32, Math.ceil(len * 3)));
  return Array.from({ length: steps + 1 }, (_, k) => {
    if (k === 0) return a;
    if (k === steps) return b;
    const t = k / steps;
    const [w0, w1, w2, w3] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
    return {
      x: w0 * a.x + w1 * c1.x + w2 * c2.x + w3 * b.x,
      y: w0 * a.y + w1 * c1.y + w2 * c2.y + w3 * b.y,
    };
  });
}

/** A surface's outline as it's built, its curves followed. */
export function outdoorOutline(o: Pick<Outdoor, "points" | "curves">): Point[] {
  if (!isCurved(o)) return o.points;
  return o.points.flatMap((_, i) => outdoorSide(o, i).slice(0, -1));
}

/** Whether a point is against a wall of the house. */
function againstWall(faces: [Point, Point][], p: Point): boolean {
  return faces.some(([a, b]) => distance(p, nearestOnSegment(p, a, b)) < 0.1);
}

/** Whether a corner is against a wall of the house. */
export function onWallFace(floor: Floor, p: Point): boolean {
  return againstWall(wallFaces(floor), p);
}

/**
 * Which corners to curve when a bed's edges are: all those clear of the house. The ones against
 * its walls stay square, so the side along a wall stays straight.
 */
export function curvesFor(floor: Floor, points: Point[]): boolean[] {
  const faces = wallFaces(floor);
  return points.map((p) => !againstWall(faces, p));
}

/** The ground it covers: its outline, or for a path, its slabs. */
export function outdoorPolygons(o: Outdoor): Point[][] {
  if (isSurface(o.kind)) return o.points.length >= 3 ? [outdoorOutline(o)] : [];
  return pathPieces(o.points, outdoorWidth(o));
}

export function outdoorArea(o: Outdoor): number {
  if (isSurface(o.kind)) return polygonArea(outdoorOutline(o));
  return pathLength(o.points) * outdoorWidth(o);
}

/** The width and depth of what it covers, squared to the page. */
export function outdoorExtent(o: Outdoor): { width: number; depth: number } {
  const pts = outdoorPolygons(o).flat();
  if (pts.length === 0) return { width: 0, depth: 0 };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...ys) - Math.min(...ys) };
}

/** The one under a point: the last drawn first (surfaces over paths), as you see them. */
export function outdoorAt(floor: Floor, p: Point): Outdoor | null {
  const list = drawOrder(outdoors(floor));
  for (let i = list.length - 1; i >= 0; i--) {
    if (outdoorPolygons(list[i]).some((poly) => pointInPolygon(p, poly))) return list[i];
  }
  return null;
}

/**
 * Beds first, then paths over them (a path can run through a bed), then patios, decks and
 * porches (a path runs up to a patio's edge).
 */
export function drawOrder(list: Outdoor[]): Outdoor[] {
  return [
    ...list.filter((o) => o.kind === "bed"),
    ...list.filter((o) => o.kind === "path"),
    ...list.filter((o) => isPatioKind(o.kind)),
  ];
}

/** The faces of the floor's walls (not room lines), as segments. */
export function wallFaces(floor: Floor): [Point, Point][] {
  const { outlines } = computeWallOutlines(floor);
  const faces: [Point, Point][] = [];
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue;
    const o = outlines.get(wall.id);
    if (!o) continue;
    faces.push([o.startLeft, o.endLeft], [o.startRight, o.endRight]);
  }
  return faces;
}

function nearestOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/**
 * A porch's posts: one at each corner that stands clear of the house (a corner against a wall
 * is carried by the wall), set in from the edge by half a post.
 */
export function porchPosts(floor: Floor, o: Outdoor): Point[] {
  if (o.kind !== "porch" || o.points.length < 3) return [];
  const faces = wallFaces(floor);
  const pts = o.points;
  // Which way the outline turns, so "in" is the same side at every corner.
  let signed = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    signed += a.x * b.y - b.x * a.y;
  });
  const inward = signed > 0 ? 1 : -1;
  const inset = PORCH_POST_FT / 2 + 1 / 12;
  return pts.flatMap((p, i) => {
    const near = faces.some(([a, b]) => distance(p, nearestOnSegment(p, a, b)) < 0.25);
    if (near) return [];
    const prev = pts[(i + pts.length - 1) % pts.length];
    const next = pts[(i + 1) % pts.length];
    // Only outside corners get a post; one at an inside corner would stand in the porch.
    const turn = (p.x - prev.x) * (next.y - p.y) - (p.y - prev.y) * (next.x - p.x);
    if (turn * (signed > 0 ? 1 : -1) < 0) return [];
    const n1 = unitNormal(prev, p, inward);
    const n2 = unitNormal(p, next, inward);
    return [{ x: p.x + (n1.x + n2.x) * inset, y: p.y + (n1.y + n2.y) * inset }];
  });
}

/** The unit normal of a–b toward the inside of an outline wound as `inward` says. */
function unitNormal(a: Point, b: Point, inward: number): Point {
  const len = distance(a, b) || 1;
  return { x: (-(b.y - a.y) / len) * inward, y: ((b.x - a.x) / len) * inward };
}

export type OutdoorSnap = {
  point: Point;
  /** Settled on the outline's first corner: the next click closes it. */
  closes: boolean;
  /** What it lined up with, for guides: a corner, or a line along x or y. */
  guides: { from: Point; to: Point }[];
};

/**
 * Where a corner of a patio or a point on a path goes: onto a corner of the house or of another
 * outdoor shape; onto a wall's face; square with the corner before it (or after it); in line
 * with a corner nearby; else onto the grid.
 */
export function snapOutdoorPoint(
  floor: Floor,
  raw: Point,
  opts: {
    tolerance: number;
    /** The grid's spacing (feet), or null to go to the inch. */
    grid: number | null;
    /** Corners to square up with: the one before, and when moving a corner, the one after. */
    anchors?: Point[];
    /** The outline's first corner, which closes it. */
    first?: Point | null;
    /** Leave this one's corners out (it's being edited). */
    excludeId?: string;
    free?: boolean;
    /** Shift held: keep it on a line from this point (the one before) at a multiple of 45°. */
    lockFrom?: Point | null;
  }
): OutdoorSnap {
  const tol = opts.tolerance;
  const lockFrom = opts.lockFrom;
  if (opts.free) return { point: lockFrom ? constrainToAngle(lockFrom, raw) : raw, closes: false, guides: [] };
  const faces = wallFaces(floor);
  const corners: Point[] = [
    ...faces.flatMap(([a, b]) => [a, b]),
    ...outdoors(floor)
      .filter((o) => o.id !== opts.excludeId)
      .flatMap((o) => (isSurface(o.kind) ? o.points : outdoorPolygons(o).flat())),
  ];
  const anchors = opts.anchors ?? [];

  if (lockFrom) return snapOnLine(raw, lockFrom, corners, opts.first ?? null, tol, opts.grid);

  if (opts.first && distance(raw, opts.first) <= tol) return { point: opts.first, closes: true, guides: [] };
  const corner = nearestWithin(raw, [...corners, ...anchors], tol);
  if (corner) return { point: corner, closes: false, guides: [] };

  // In line with a corner before or after (square), else with any corner nearby.
  const lineX = nearestAxis(raw, anchors, "x", tol) ?? nearestAxis(raw, corners, "x", tol);
  const lineY = nearestAxis(raw, anchors, "y", tol) ?? nearestAxis(raw, corners, "y", tol);

  // On a wall's face: slide along it, keeping any line-up across it.
  let best: { p: Point; d: number; a: Point; b: Point } | null = null;
  for (const [a, b] of faces) {
    const q = nearestOnSegment(raw, a, b);
    const d = distance(raw, q);
    if (d <= tol && (!best || d < best.d)) best = { p: q, d, a, b };
  }
  if (best) {
    const { a, b } = best;
    const along = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? "x" : "y";
    const line = along === "x" ? lineX : lineY;
    let p = best.p;
    if (line) {
      const t = along === "x" ? (line.value - a.x) / (b.x - a.x) : (line.value - a.y) / (b.y - a.y);
      if (t >= 0 && t <= 1) p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    return { point: p, closes: false, guides: line ? [{ from: line.source, to: p }] : [] };
  }

  const step = opts.grid ?? 1 / 12;
  const point = {
    x: lineX ? lineX.value : Math.round(raw.x / step) * step,
    y: lineY ? lineY.value : Math.round(raw.y / step) * step,
  };
  const guides = [lineX, lineY].filter((l): l is AxisLine => !!l).map((l) => ({ from: l.source, to: point }));
  return { point, closes: false, guides };
}

/**
 * With Shift: on the line from `from` at the nearest multiple of 45°, catching only what lies
 * on it (the first corner, to close; a corner of the house or another shape), else lined up
 * along it with a corner nearby, else stepped along it on the grid.
 */
function snapOnLine(raw: Point, from: Point, corners: Point[], first: Point | null, tol: number, grid: number | null): OutdoorSnap {
  const dir = lockedDirection(from, raw);
  const locked = constrainToAngle(from, raw, grid ?? 1 / 12);
  const on = (p: Point) => onLine(p, from, dir) && (p.x - from.x) * dir.x + (p.y - from.y) * dir.y > 1e-6;
  if (first && on(first) && distance(locked, first) <= tol) return { point: first, closes: true, guides: [] };
  const corner = nearestWithin(locked, corners.filter(on), tol);
  if (corner) return { point: corner, closes: false, guides: [] };
  // Where the line crosses a corner's x or y, if one's close: lined up with it.
  let best: { point: Point; source: Point; d: number } | null = null;
  for (const c of corners) {
    for (const t of [dir.x !== 0 ? (c.x - from.x) / dir.x : NaN, dir.y !== 0 ? (c.y - from.y) / dir.y : NaN]) {
      if (!(t > 1e-6)) continue;
      const p = { x: from.x + dir.x * t, y: from.y + dir.y * t };
      const d = distance(p, locked);
      if (d <= tol && (!best || d < best.d)) best = { point: p, source: c, d };
    }
  }
  if (best) return { point: best.point, closes: false, guides: [{ from: best.source, to: best.point }] };
  return { point: locked, closes: false, guides: [] };
}

type AxisLine = { value: number; source: Point };

function nearestWithin(p: Point, candidates: Point[], tol: number): Point | null {
  let best: Point | null = null;
  let bestD = tol;
  for (const c of candidates) {
    const d = distance(p, c);
    if (d <= bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

function nearestAxis(p: Point, candidates: Point[], axis: "x" | "y", tol: number): AxisLine | null {
  let best: AxisLine | null = null;
  let bestD = tol;
  for (const c of candidates) {
    const d = Math.abs(p[axis] - c[axis]);
    if (d <= bestD) {
      best = { value: c[axis], source: c };
      bestD = d;
    }
  }
  return best;
}

/** An outline with a corner that's on top of the one before it dropped, along with whether it was curved. */
export function mergeCorners(points: Point[], curves?: boolean[]): { points: Point[]; curves?: boolean[] } {
  const n = points.length;
  const keep = points.map((p, i) => distance(p, points[(i + n - 1) % n]) > 1e-3);
  return { points: points.filter((_, i) => keep[i]), ...(curves && { curves: curves.filter((_, i) => keep[i]) }) };
}

/** Drops repeated points (a double-click lands twice) and, for an outline, a last point back on the first. */
export function cleanPoints(points: Point[], closed: boolean): Point[] {
  const out = points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 1e-3);
  if (closed && out.length > 1 && distance(out[0], out[out.length - 1]) <= 1e-3) out.pop();
  return out;
}

/**
 * Moving a whole shape by `delta`: if one of its corners comes near a corner or face of the
 * house (or of another outdoor shape), it catches there; otherwise the move goes to the inch.
 */
export function snapOutdoorMove(floor: Floor, o: Outdoor, origin: Point[], delta: Point, tolerance: number, free: boolean): Point {
  if (free) return delta;
  const moved = { ...o, points: origin.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y })) };
  const corners = isSurface(o.kind) ? moved.points : outdoorPolygons(moved).flat();
  let best: Point | null = null;
  for (const c of corners) {
    const snap = snapOutdoorPoint(floor, c, { tolerance, grid: null, excludeId: o.id });
    const fix = { x: snap.point.x - c.x, y: snap.point.y - c.y };
    // Only a catch on something, not the inch grid.
    if (Math.hypot(fix.x, fix.y) < 1e-9 || snap.guides.length > 0) continue;
    const onGrid = Math.abs(fix.x) <= 1 / 24 + 1e-9 && Math.abs(fix.y) <= 1 / 24 + 1e-9;
    if (onGrid) continue;
    if (!best || Math.hypot(fix.x, fix.y) < Math.hypot(best.x, best.y)) best = fix;
  }
  if (best) return { x: delta.x + best.x, y: delta.y + best.y };
  return { x: Math.round(delta.x * 12) / 12, y: Math.round(delta.y * 12) / 12 };
}
