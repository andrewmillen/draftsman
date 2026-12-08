import type { Counter, Floor, Point, Room } from "./types";
import { roomAt } from "./rooms";
import { wallShift } from "./wallAxis";

/**
 * Counter runs. A run is traced along the inside faces of a room's walls, so it turns their
 * corners with them: an L or a U is one run. Its back sits on the faces; it reaches its depth
 * into the room.
 */

const EPS = 1e-9;

function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

function unitNormal(a: Point, b: Point): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
}

/** Where line p + s*d meets line q + t*e, or null when they're (nearly) parallel. */
function meet(p: Point, d: Point, q: Point, e: Point): Point | null {
  const cross = d.x * e.y - d.y * e.x;
  if (Math.abs(cross) < 1e-9) return null;
  const s = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / cross;
  return { x: p.x + d.x * s, y: p.y + d.y * s };
}

function signedArea(points: Point[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/**
 * The inside faces of a room's walls, as a closed loop, ordered so the room is on the +normal
 * side ((-dy, dx)) of each stretch. Each wall is set in by half its own thickness from where its body sits.
 */
export function roomInterior(floor: Floor, room: Room): Point[] {
  const n = room.nodeIds.length;
  const pts = room.nodeIds.map((id) => floor.nodes[id]?.point);
  if (n < 3 || pts.some((p) => !p)) return [];
  const thickness = room.wallIds.map((id) => floor.walls.find((w) => w.id === id)?.thickness ?? 0.5);
  const shifts = room.wallIds.map((id) => wallShift(floor, id));
  // Room on the left of each edge.
  const reversed = signedArea(pts as Point[]) < 0;
  const order = reversed ? [...Array(n).keys()].reverse() : [...Array(n).keys()];
  const centers = order.map((i) => (pts as Point[])[i]);
  // Edge i runs centers[i] -> centers[i + 1]. room.wallIds[k] joins nodeIds[k] -> nodeIds[k + 1],
  // so going the other way round, the edge leaving node a for node b is wall b.
  const edgeWall = centers.map((_, i) => (reversed ? order[(i + 1) % n] : order[i]));
  const lines = centers.map((a, i) => {
    const b = centers[(i + 1) % n];
    const nrm = unitNormal(a, b);
    const h = thickness[edgeWall[i]] / 2;
    // The wall's face: half its thickness in from its line, and over with it if it sits off its line.
    const off = { x: nrm.x * h + shifts[edgeWall[i]].x, y: nrm.y * h + shifts[edgeWall[i]].y };
    return { p: { x: a.x + off.x, y: a.y + off.y }, d: sub(b, a), q: { x: b.x + off.x, y: b.y + off.y } };
  });
  const loop: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const cur = lines[i];
    const at = meet(prev.p, prev.d, cur.p, cur.d);
    if (at) loop.push(at);
    else loop.push(prev.q, cur.p); // straight on: a jog where the thickness changes
  }
  return loop.filter((p, i) => Math.hypot(p.x - loop[(i + 1) % loop.length].x, p.y - loop[(i + 1) % loop.length].y) > 1e-6);
}

function perimeterLengths(loop: Point[]): { cum: number[]; total: number } {
  const cum = [0];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { cum, total: cum[loop.length] };
}

/** The point `s` feet around the loop from its first corner (any `s`: it wraps). */
export function loopPoint(loop: Point[], s: number): Point {
  const { cum, total } = perimeterLengths(loop);
  const t = ((s % total) + total) % total;
  let i = 0;
  while (i < loop.length - 1 && cum[i + 1] < t) i++;
  const a = loop[i];
  const b = loop[(i + 1) % loop.length];
  const len = cum[i + 1] - cum[i] || 1;
  const f = (t - cum[i]) / len;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** How far around the loop the point nearest `p` is, and how far `p` is from it. */
export function projectToLoop(loop: Point[], p: Point): { s: number; distance: number } {
  const { cum } = perimeterLengths(loop);
  let best = { s: 0, distance: Infinity };
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const d = sub(b, a);
    const len2 = d.x * d.x + d.y * d.y || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / len2));
    const q = { x: a.x + d.x * t, y: a.y + d.y * t };
    const dist = Math.hypot(p.x - q.x, p.y - q.y);
    if (dist < best.distance) best = { s: cum[i] + t * Math.sqrt(len2), distance: dist };
  }
  return best;
}

export function loopLength(loop: Point[]): number {
  return perimeterLengths(loop).total;
}

/**
 * The loop position equivalent to `s` (s plus or minus whole laps) nearest `previous`: so a run
 * being drawn keeps going the way the cursor goes, even past where the loop starts.
 */
export function unwrapLoop(s: number, previous: number, total: number): number {
  return s + Math.round((previous - s) / total) * total;
}

/**
 * The stretch of a room's inside face from `from` to `to` (feet around the loop, either way
 * round, less than a lap), as the back of a counter run: turning at each corner on the way, and
 * ordered so the room is on the +normal side.
 */
export function traceRun(loop: Point[], from: number, to: number): Point[] {
  const { cum, total } = perimeterLengths(loop);
  let a = Math.min(from, to);
  let b = Math.max(from, to);
  if (b - a > total - 0.01) b = a + total - 0.01;
  const shift = Math.floor(a / total) * total;
  a -= shift;
  b -= shift;
  const points = [loopPoint(loop, a)];
  // Corners strictly between a and b, over up to two laps.
  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < loop.length; i++) {
      const at = cum[i] + lap * total;
      if (at > a + EPS && at < b - EPS) points.push(loop[i]);
    }
  }
  points.push(loopPoint(loop, b));
  return points;
}

/** A room's inside faces where `p` is: in a room, within `reach` of a wall face. */
export function faceNear(floor: Floor, p: Point, reach: number): { loop: Point[]; s: number } | null {
  const room = roomAt(floor, p);
  if (!room) return null;
  const loop = roomInterior(floor, room);
  if (loop.length < 3) return null;
  const { s, distance } = projectToLoop(loop, p);
  return distance <= reach ? { loop, s } : null;
}

/** A run's front edge: its back offset by its depth, mitered where it turns. */
export function counterFront(points: Point[], depth: number): Point[] {
  const n = points.length;
  const offset = (i: number) => {
    const nrm = unitNormal(points[i], points[i + 1]);
    return { p: { x: points[i].x + nrm.x * depth, y: points[i].y + nrm.y * depth }, d: sub(points[i + 1], points[i]), nrm };
  };
  const front: Point[] = [];
  for (let k = 0; k < n; k++) {
    if (k === 0) {
      const o = offset(0);
      front.push(o.p);
    } else if (k === n - 1) {
      const nrm = unitNormal(points[n - 2], points[n - 1]);
      front.push({ x: points[k].x + nrm.x * depth, y: points[k].y + nrm.y * depth });
    } else {
      const a = offset(k - 1);
      const b = offset(k);
      front.push(meet(a.p, a.d, b.p, b.d) ?? { x: points[k].x + b.nrm.x * depth, y: points[k].y + b.nrm.y * depth });
    }
  }
  return front;
}

/** The whole run's outline: its back, then its front back again. */
export function counterOutline(c: Pick<Counter, "points" | "depth">): Point[] {
  return [...c.points, ...counterFront(c.points, c.depth).reverse()];
}

/** Each straight stretch of a run as its own four-cornered piece (convex, for hit tests and overlaps). */
export function counterPieces(c: Pick<Counter, "points" | "depth">): Point[][] {
  const front = counterFront(c.points, c.depth);
  return c.points.slice(0, -1).map((p, i) => [p, c.points[i + 1], front[i + 1], front[i]]);
}

/** Feet along a run's back. */
export function counterLength(c: Pick<Counter, "points">): number {
  let total = 0;
  for (let i = 0; i < c.points.length - 1; i++) {
    total += Math.hypot(c.points[i + 1].x - c.points[i].x, c.points[i + 1].y - c.points[i].y);
  }
  return total;
}
