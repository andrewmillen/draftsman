import type { Floor, Point } from "./types";
import { pointAlongSegment } from "./geometry";
import { bayGeometry, bayMiter, bayWallParts, type Local } from "./bay";
import { wallShifts } from "./wallAxis";
import { isRoomLine } from "./wallTypes";

/**
 * The four outline corners of a wall after mitering against its neighbours.
 * "Left" is the +normal side, where normal = (-dy, dx) for the start -> end direction.
 */
export type WallOutline = {
  wallId: string;
  start: Point; // the middle line of the wall's body
  end: Point;
  thickness: number;
  normal: Point;
  startLeft: Point;
  startRight: Point;
  endLeft: Point;
  endRight: Point;
  /** True when nothing else joins the wall at that end, so it needs a drawn end cap. */
  startFree: boolean;
  endFree: boolean;
};

const PARALLEL_EPSILON = 1e-6;
/** Miters on very sharp angles would spike out far beyond the wall; cap them. */
const MITER_LIMIT = 4;

function add(a: Point, b: Point, scale = 1): Point {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale };
}

/** Intersection of line p + s*d and line q + t*e, or null if (nearly) parallel. */
function intersectLines(p: Point, d: Point, q: Point, e: Point): Point | null {
  const cross = d.x * e.y - d.y * e.x;
  if (Math.abs(cross) < PARALLEL_EPSILON) return null;
  const s = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / cross;
  return { x: p.x + d.x * s, y: p.y + d.y * s };
}

type Incident = {
  wallId: string;
  /** The node, moved over with the wall's body when it sits off its line (see wallAxis). */
  origin: Point;
  /** Unit direction pointing away from the node along the wall. */
  dir: Point;
  /** dir rotated +90deg: toward the next wall in increasing-angle order. */
  normal: Point;
  half: number;
  angle: number;
  atStart: boolean;
};

/**
 * Computes mitered outlines for every wall on a floor. At each node, walls are sorted by
 * angle, and each pair of angular neighbours meets where their facing sides intersect, so
 * L-corners, T-junctions and crossings all come out clean, the way a drafter would draw them.
 */
/** The core where three or more walls meet, and which walls meet there. */
export type Junction = { polygon: Point[]; wallIds: string[] };

/**
 * A short return line where a wall carries straight on at a different thickness (an exterior
 * wall continuing as a partition): the faces jog, and the jog is drawn.
 */
export type Step = { a: Point; b: Point };

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y;
}

export function computeWallOutlines(floor: Floor): {
  outlines: Map<string, WallOutline>;
  junctions: Junction[];
  steps: Step[];
} {
  const incidentByNode = new Map<string, Incident[]>();
  const base = new Map<string, Omit<WallOutline, "startLeft" | "startRight" | "endLeft" | "endRight" | "startFree" | "endFree">>();

  const shifts = wallShifts(floor);
  for (const wall of floor.walls) {
    // A room line has no faces: walls it meets run on past it as if it weren't there.
    if (isRoomLine(wall)) continue;
    const from = floor.nodes[wall.startNodeId]?.point;
    const to = floor.nodes[wall.endNodeId]?.point;
    if (!from || !to) continue;
    const shift = shifts.get(wall.id);
    const start = shift ? add(from, shift) : from;
    const end = shift ? add(to, shift) : to;
    const len = Math.hypot(end.x - start.x, end.y - start.y);
    if (len < 1e-9) continue;
    const dir = { x: (end.x - start.x) / len, y: (end.y - start.y) / len };
    const normal = { x: -dir.y, y: dir.x };
    const half = wall.thickness / 2;
    base.set(wall.id, { wallId: wall.id, start, end, thickness: wall.thickness, normal });

    const fromStart: Incident = { wallId: wall.id, origin: start, dir, normal, half, angle: Math.atan2(dir.y, dir.x), atStart: true };
    const rev = { x: -dir.x, y: -dir.y };
    const fromEnd: Incident = { wallId: wall.id, origin: end, dir: rev, normal: { x: -rev.y, y: rev.x }, half, angle: Math.atan2(rev.y, rev.x), atStart: false };

    if (!incidentByNode.has(wall.startNodeId)) incidentByNode.set(wall.startNodeId, []);
    if (!incidentByNode.has(wall.endNodeId)) incidentByNode.set(wall.endNodeId, []);
    incidentByNode.get(wall.startNodeId)!.push(fromStart);
    incidentByNode.get(wall.endNodeId)!.push(fromEnd);
  }

  // Corner on each wall-end's +normal ("plus") and -normal ("minus") side, keyed by wallId + end.
  const corners = new Map<string, { plus: Point; minus: Point; free: boolean }>();
  // Where three or more walls meet, the mitered ends leave a small core at the node that no
  // single wall covers (under the end of a T's stem); it gets filled as its own polygon.
  const junctions: Junction[] = [];
  const steps: Step[] = [];
  const key = (wallId: string, atStart: boolean) => `${wallId}:${atStart ? "s" : "e"}`;

  for (const [nodeId, incidents] of incidentByNode) {
    const node = floor.nodes[nodeId].point;
    incidents.sort((a, b) => a.angle - b.angle);
    const n = incidents.length;

    if (n === 1) {
      const only = incidents[0];
      corners.set(key(only.wallId, only.atStart), {
        plus: add(only.origin, only.normal, only.half),
        minus: add(only.origin, only.normal, -only.half),
        free: true,
      });
      continue;
    }

    // Each pair of angular neighbours (i, i + 1) meets along a seam: i's +normal face against
    // the next wall's -normal face. Usually they cross at one point (a miter). When the two
    // run straight on from each other, they're parallel and never cross.
    type Seam = { plus: Point; minus: Point; straight: boolean };
    const seams: Seam[] = incidents.map((cur, i) => {
      const next = incidents[(i + 1) % n];
      const curFace = add(cur.origin, cur.normal, cur.half);
      const nextFace = add(next.origin, next.normal, -next.half);
      const limit = MITER_LIMIT * Math.max(cur.half, next.half);
      const hit = intersectLines(curFace, cur.dir, nextFace, next.dir);
      if (hit && Math.hypot(hit.x - node.x, hit.y - node.y) <= limit) return { plus: hit, minus: hit, straight: false };
      return { plus: curFace, minus: nextFace, straight: n > 1 && dot(cur.dir, next.dir) < -0.999 };
    });

    // A straight run that changes thickness: the thicker wall carries on through the junction
    // (an exterior wall wraps its corner) and the thinner one starts where the junction ends,
    // with a return line across the jog.
    seams.forEach((seam, i) => {
      if (!seam.straight) return;
      const cur = incidents[i];
      const next = incidents[(i + 1) % n];
      if (Math.abs(cur.half - next.half) < 1e-6) return;
      const thin = cur.half < next.half ? cur : next;
      // How far the junction reaches toward the thin wall: the furthest mitered corner.
      let reach = 0;
      for (const other of seams) {
        if (other.straight) continue;
        reach = Math.max(reach, dot({ x: other.plus.x - node.x, y: other.plus.y - node.y }, thin.dir));
      }
      seam.plus = add(seam.plus, thin.dir, reach);
      seam.minus = add(seam.minus, thin.dir, reach);
      // No return line on the side the two walls keep flush.
      if (Math.hypot(seam.plus.x - seam.minus.x, seam.plus.y - seam.minus.y) > 1e-6) steps.push({ a: seam.plus, b: seam.minus });
    });

    incidents.forEach((cur, i) => {
      const prev = seams[(i - 1 + n) % n];
      corners.set(key(cur.wallId, cur.atStart), { plus: seams[i].plus, minus: prev.minus, free: false });
    });

    if (n >= 3) {
      junctions.push({
        polygon: incidents.flatMap((inc) => {
          const c = corners.get(key(inc.wallId, inc.atStart))!;
          return [c.minus, c.plus];
        }),
        wallIds: incidents.map((inc) => inc.wallId),
      });
    }
  }

  const outlines = new Map<string, WallOutline>();
  for (const [wallId, b] of base) {
    const s = corners.get(key(wallId, true));
    const e = corners.get(key(wallId, false));
    if (!s || !e) continue;
    // At the start, the outgoing direction is the wall's own, so "plus" is its left side.
    // At the end, the outgoing direction is reversed, so "plus" is its right side.
    outlines.set(wallId, {
      ...b,
      startLeft: s.plus,
      startRight: s.minus,
      endLeft: e.minus,
      endRight: e.plus,
      startFree: s.free,
      endFree: e.free,
    });
  }
  return { outlines, junctions, steps };
}

export type Gap = {
  offset: number;
  width: number;
  /**
   * The wall carries on past the gap, bent out at a mitered corner at each end (a bay window's
   * walls): the gap widens by `extra` at each end on one face (`side`: 1 for the +normal face),
   * narrows as much on the other, and has no jamb lines.
   */
  miter?: { side: 1 | -1; extra: number };
};

export type WallPieces = {
  /** Filled body pieces (poché), as 4-point polygons, between openings. */
  bodies: Point[][];
  /** Face-line runs on each side. `cornerStart`/`cornerEnd` say whether the run ends at a real wall corner (vs. an opening jamb). */
  faces: { a: Point; b: Point; cornerStart: boolean; cornerEnd: boolean }[];
  /** End caps for free wall ends, and jamb lines at each side of every opening. */
  caps: { a: Point; b: Point }[];
};

/** Splits a mitered wall outline around its door and window openings. */
export function splitWallOutline(outline: WallOutline, gaps: Gap[]): WallPieces {
  const { start, end, normal, thickness } = outline;
  const half = thickness / 2;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const at = (offset: number, side: 1 | -1) => add(pointAlongSegment(start, end, offset), normal, side * half);

  // Cut points along the wall, each as a [left, right] pair.
  const cuts: { left: Point; right: Point }[] = [{ left: outline.startLeft, right: outline.startRight }];
  const sorted = [...gaps]
    .map((g) => ({ from: Math.max(0, g.offset - g.width / 2), to: Math.min(length, g.offset + g.width / 2), miter: g.miter }))
    .filter((g) => g.to > g.from)
    .sort((a, b) => a.from - b.from);

  const pieces: WallPieces = { bodies: [], faces: [], caps: [] };
  let cursor = cuts[0];
  let cursorIsCorner = true;

  for (const g of sorted) {
    const extra = (side: 1 | -1) => (g.miter ? (g.miter.side === side ? g.miter.extra : -g.miter.extra) : 0);
    const from = (side: 1 | -1) => Math.max(0, g.from - extra(side));
    const to = (side: 1 | -1) => Math.min(length, g.to + extra(side));
    const gapStart = { left: at(from(1), 1), right: at(from(-1), -1) };
    const gapEnd = { left: at(to(1), 1), right: at(to(-1), -1) };
    pieces.bodies.push([cursor.left, gapStart.left, gapStart.right, cursor.right]);
    pieces.faces.push({ a: cursor.left, b: gapStart.left, cornerStart: cursorIsCorner, cornerEnd: false });
    pieces.faces.push({ a: cursor.right, b: gapStart.right, cornerStart: cursorIsCorner, cornerEnd: false });
    if (!g.miter) pieces.caps.push({ a: gapStart.left, b: gapStart.right }, { a: gapEnd.left, b: gapEnd.right });
    cursor = gapEnd;
    cursorIsCorner = false;
  }

  const last = { left: outline.endLeft, right: outline.endRight };
  pieces.bodies.push([cursor.left, last.left, last.right, cursor.right]);
  pieces.faces.push({ a: cursor.left, b: last.left, cornerStart: cursorIsCorner, cornerEnd: true });
  pieces.faces.push({ a: cursor.right, b: last.right, cornerStart: cursorIsCorner, cornerEnd: true });

  if (outline.startFree) pieces.caps.push({ a: outline.startLeft, b: outline.startRight });
  if (outline.endFree) pieces.caps.push({ a: outline.endLeft, b: outline.endRight });

  return pieces;
}

type GapOpening = { offset: number; width: number; kind: string; windowStyle?: string; swing?: 1 | -1 };

function isBay(opening: GapOpening): boolean {
  return opening.kind === "window" && opening.windowStyle === "bay";
}

/** The gap an opening cuts in its wall: square jambs, or for a bay, mitered where the wall bends out. */
export function openingGap(opening: GapOpening, thickness: number): Gap {
  return {
    offset: opening.offset,
    width: opening.width,
    ...(isBay(opening) && { miter: { side: opening.swing ?? 1, extra: bayMiter(thickness) } }),
  };
}

/**
 * The walls a bay window builds out from its wall, as more pieces of that wall: mitered posts
 * with their faces, and jamb lines at each of its three windows.
 */
export function bayWallPieces(outline: WallOutline, opening: GapOpening): WallPieces {
  const { start, end, normal, thickness } = outline;
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const dir = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
  const origin = pointAlongSegment(start, end, opening.offset - opening.width / 2);
  const side = opening.swing ?? 1;
  const world = ({ u, v }: Local): Point => ({
    x: origin.x + dir.x * u + normal.x * side * v,
    y: origin.y + dir.y * u + normal.y * side * v,
  });
  const parts = bayWallParts(bayGeometry(opening.width, thickness));
  return {
    bodies: parts.posts.map((post) => post.map(world)),
    faces: parts.faces.map(([a, b]) => ({ a: world(a), b: world(b), cornerStart: false, cornerEnd: false })),
    caps: parts.jambs.map(([a, b]) => ({ a: world(a), b: world(b) })),
  };
}
