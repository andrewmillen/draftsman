import type { Floor, Opening, Point, Wall } from "./types";
import { distance } from "./geometry";

/**
 * Smart spacing for doors and windows, as in Figma: while one is placed or slid along its wall,
 * it settles where the spacing comes out even, and pink guides show the equal gaps.
 *
 * Gaps are measured in the clear, from the face of the wall at a corner (not the centerline
 * corner point) to the edge of the opening, because that's what you see and what a builder
 * lays out.
 */

/** A measured stretch along a wall, from `a` to `b`. */
export type GapGuide = { a: Point; b: Point; length: number };

export type OpeningGuides = {
  /** Gaps the opening snapped to make equal (pink). */
  equal: GapGuide[];
  /** Openings on parallel walls it lined up with: a dashed line from that one's center to this one's. */
  aligns: { from: Point; to: Point }[];
  /** The clear distance to whatever's on each side (shown while you move it, to read off). */
  measures: GapGuide[];
};

export type OpeningSnap = { offset: number; guides: OpeningGuides };

export const NO_GUIDES: OpeningGuides = { equal: [], aligns: [], measures: [] };

/** Walls meeting at less than this sine of an angle count as running straight on, not a corner. */
const MIN_CORNER_SIN = 0.3;
/** Corner symmetry is only offered across roughly square corners. */
const SQUARE_CORNER_SIN = 0.7;
const SAME = 1e-4;

type WallGeo = { wall: Wall; start: Point; end: Point; length: number; dir: Point };

function wallGeo(floor: Floor, wall: Wall): WallGeo | null {
  const start = floor.nodes[wall.startNodeId]?.point;
  const end = floor.nodes[wall.endNodeId]?.point;
  if (!start || !end) return null;
  const length = distance(start, end);
  if (length < 1e-9) return null;
  return { wall, start, end, length, dir: { x: (end.x - start.x) / length, y: (end.y - start.y) / length } };
}

const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const along = (g: WallGeo, t: number): Point => ({ x: g.start.x + g.dir.x * t, y: g.start.y + g.dir.y * t });

/** Walls meeting `g` at one of its ends, with how squarely they meet it. */
function wallsAt(floor: Floor, g: WallGeo, atStart: boolean): { geo: WallGeo; sin: number; nodeAtStart: boolean }[] {
  const nodeId = atStart ? g.wall.startNodeId : g.wall.endNodeId;
  const out: { geo: WallGeo; sin: number; nodeAtStart: boolean }[] = [];
  for (const other of floor.walls) {
    if (other.id === g.wall.id || (other.startNodeId !== nodeId && other.endNodeId !== nodeId)) continue;
    const og = wallGeo(floor, other);
    if (og) out.push({ geo: og, sin: Math.abs(cross(g.dir, og.dir)), nodeAtStart: other.startNodeId === nodeId });
  }
  return out;
}

/**
 * How far in from a wall's end (feet along it) its clear span begins: the face of the walls it
 * meets there. A free end, or a wall carrying straight on, starts right at the corner.
 */
function clearInset(floor: Floor, g: WallGeo, atStart: boolean): number {
  let inset = 0;
  for (const { geo, sin } of wallsAt(floor, g, atStart)) {
    if (sin < MIN_CORNER_SIN) continue;
    inset = Math.max(inset, geo.wall.thickness / 2 / sin);
  }
  return inset;
}

/** The clear span of a wall: offsets from its start node between the faces of the walls at its ends. */
export function clearSpan(floor: Floor, wallId: string): { from: number; to: number } | null {
  const wall = floor.walls.find((w) => w.id === wallId);
  const g = wall && wallGeo(floor, wall);
  if (!g) return null;
  return { from: clearInset(floor, g, true), to: g.length - clearInset(floor, g, false) };
}

type Span = { id: string; l: number; r: number; offset: number };

type Candidate = { c: number; equal: GapGuide[]; aligns: { from: Point; to: Point }[] };

type SnapOptions = {
  /** How far (feet) the opening may move to snap. */
  tolerance: number;
  /** The opening being moved, so it doesn't snap to itself. */
  excludeId?: string;
  /** Skip snapping (a modifier key held): just round to the inch. */
  free?: boolean;
};

/**
 * Where an opening of `width` on `wallId` should settle for a raw center `raw` (feet from the
 * wall's start): the nearest even-spacing position within reach, else the nearest inch.
 */
export function snapOpeningOffset(
  floor: Floor,
  wallId: string,
  width: number,
  raw: number,
  opts: SnapOptions
): OpeningSnap {
  const wall = floor.walls.find((w) => w.id === wallId);
  const g = wall && wallGeo(floor, wall);
  if (!g) return { offset: raw, guides: NO_GUIDES };

  const h = width / 2;
  const s0 = clearInset(floor, g, true);
  const s1 = g.length - clearInset(floor, g, false);
  const gap = (t0: number, t1: number): GapGuide => ({ a: along(g, t0), b: along(g, t1), length: t1 - t0 });

  const others: Span[] = floor.openings
    .filter((o) => o.wallId === wallId && o.id !== opts.excludeId)
    .map((o) => ({ id: o.id, l: o.offset - o.width / 2, r: o.offset + o.width / 2, offset: o.offset }))
    .sort((a, b) => a.l - b.l);

  /** The openings either side of a center, and the clear edges they (or the corners) leave. */
  const neighbours = (c: number) => {
    const leftIdx = others.findLastIndex((o) => o.offset <= c);
    const left = leftIdx >= 0 ? others[leftIdx] : null;
    const right = others[leftIdx + 1] ?? null;
    return {
      left,
      right,
      leftIdx,
      lo: left ? left.r : s0,
      hi: right ? right.l : s1,
    };
  };

  const fits = (c: number) =>
    c - h >= -1e-6 &&
    c + h <= g.length + 1e-6 &&
    others.every((o) => Math.abs(c - o.offset) >= (o.r - o.l + width) / 2 - 1e-6);

  const candidates: Candidate[] = [];
  const n = neighbours(raw);

  if (!opts.free) {
    // Centered in the space it's in: between the corners, or between its neighbours.
    const mid = (n.lo + n.hi) / 2;
    if (n.hi - n.lo >= width) candidates.push({ c: mid, equal: [gap(n.lo, mid - h), gap(mid + h, n.hi)], aligns: [] });

    // Even spacing: the same gap to the neighbour as the neighbour has on its far side.
    if (n.left) {
      const before = n.leftIdx > 0 ? others[n.leftIdx - 1].r : s0;
      const spacing = n.left.l - before;
      const c = n.left.r + spacing + h;
      if (spacing > SAME) candidates.push({ c, equal: [gap(before, n.left.l), gap(n.left.r, c - h)], aligns: [] });
    }
    if (n.right) {
      const after = others[n.leftIdx + 2]?.l ?? s1;
      const spacing = after - n.right.r;
      const c = n.right.l - spacing - h;
      if (spacing > SAME) candidates.push({ c, equal: [gap(c + h, n.right.l), gap(n.right.r, after)], aligns: [] });
    }

    // Corner symmetry: as far from an inside corner as the nearest opening on the other wall.
    for (const atStart of [true, false]) {
      if (atStart ? n.left : n.right) continue; // another opening sits between this one and the corner
      for (const { geo: p, sin, nodeAtStart } of wallsAt(floor, g, atStart)) {
        if (sin < SQUARE_CORNER_SIN) continue;
        const pInset = clearInset(floor, p, nodeAtStart);
        let nearest: { d: number; edge: number } | null = null;
        for (const o of floor.openings) {
          if (o.wallId !== p.wall.id) continue;
          // Distance from the corner node to the opening's near edge, along the other wall.
          const edge = nodeAtStart ? o.offset - o.width / 2 : p.length - (o.offset + o.width / 2);
          const d = edge - pInset;
          if (d >= 0 && (!nearest || d < nearest.d)) nearest = { d, edge };
        }
        if (!nearest) continue;
        const c = atStart ? s0 + nearest.d + h : s1 - nearest.d - h;
        const onP = (t: number) => along(p, nodeAtStart ? t : p.length - t);
        const theirs: GapGuide = { a: onP(pInset), b: onP(nearest.edge), length: nearest.d };
        const mine = atStart ? gap(s0, c - h) : gap(c + h, s1);
        candidates.push({ c, equal: [mine, theirs], aligns: [] });
      }
    }

    // Lined up with a door or window on a parallel wall (a door straight across from a window).
    for (const o of floor.openings) {
      if (o.wallId === wallId || o.id === opts.excludeId) continue;
      const ow = floor.walls.find((w) => w.id === o.wallId);
      const og = ow && wallGeo(floor, ow);
      if (!og || Math.abs(cross(g.dir, og.dir)) > 1e-3) continue;
      const center = along(og, o.offset);
      const c = (center.x - g.start.x) * g.dir.x + (center.y - g.start.y) * g.dir.y;
      candidates.push({ c, equal: [], aligns: [{ from: center, to: along(g, c) }] });
    }
  }

  const valid = candidates.filter((k) => fits(k.c) && Math.abs(k.c - raw) <= opts.tolerance);
  valid.sort((a, b) => Math.abs(a.c - raw) - Math.abs(b.c - raw));
  const best = valid[0];

  let offset: number;
  if (best) {
    offset = best.c;
  } else {
    // No guide nearby: keep the clear distance from the nearer side to a whole inch.
    const fromLo = Math.round((raw - h - n.lo) * 12) / 12;
    offset = n.lo + fromLo + h;
    if (!fits(offset)) offset = raw;
  }

  // Every guide that agrees with where it landed (centered and lined up, say) is shown. Gaps in
  // a group are equal by construction; give them one length so rounding can't label them apart.
  const agreeing = (best ? valid.filter((k) => Math.abs(k.c - offset) < SAME) : []).map((k) => {
    const mean = k.equal.reduce((sum, e) => sum + e.length, 0) / (k.equal.length || 1);
    return { ...k, equal: k.equal.map((e) => ({ ...e, length: mean })) };
  });
  const landed = neighbours(offset);
  const measures = [gap(landed.lo, offset - h), gap(offset + h, landed.hi)].filter((m) => m.length > 1 / 48);

  return {
    offset,
    guides: {
      equal: agreeing.flatMap((k) => k.equal).filter((m) => m.length > 1 / 48),
      aligns: agreeing.flatMap((k) => k.aligns),
      measures,
    },
  };
}

/**
 * New centers for every opening on a wall, spaced so every clear gap (corner to opening, and
 * opening to opening) is the same. Keeps their order. Null if they don't fit.
 */
export function evenlySpaced(floor: Floor, wallId: string): Record<string, number> | null {
  const span = clearSpan(floor, wallId);
  const onWall = floor.openings.filter((o: Opening) => o.wallId === wallId).sort((a, b) => a.offset - b.offset);
  if (!span || onWall.length === 0) return null;
  const total = onWall.reduce((sum, o) => sum + o.width, 0);
  const spacing = (span.to - span.from - total) / (onWall.length + 1);
  if (spacing < 0) return null;
  const result: Record<string, number> = {};
  let cursor = span.from + spacing;
  for (const o of onWall) {
    result[o.id] = cursor + o.width / 2;
    cursor += o.width + spacing;
  }
  return result;
}
