import type { Counter, CounterKind, Floor, Point, Room } from "./types";
import { roomAt } from "./rooms";
import { wallShift } from "./wallAxis";
import { isRoomLine, wallBuild } from "./wallTypes";

/**
 * Counter runs. A run is traced along the inside faces of a room's walls, so it turns their
 * corners with them: an L or a U is one run. Its back sits on the faces; it reaches its depth
 * into the room.
 */

const EPS = 1e-9;

/** What a closet's fitted with, as against a kitchen's cabinets. */
export function isClosetKind(kind: CounterKind): boolean {
  return kind === "rod" || kind === "shelves" || kind === "tall";
}

/** Whether it takes up floor: not upper cabinets or a closet rod, which have floor under them. */
export function standsOnFloor(kind: CounterKind): boolean {
  return kind !== "upper" && kind !== "rod";
}

/** Floor cabinets, which are cut to make room for a fridge dropped on them. */
export function isCabinet(kind: CounterKind): boolean {
  return kind === "base" || kind === "tall";
}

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

/** A wall walked one way: from node `a` to node `b`. */
type Edge = { a: string; b: string; wallId: string };

/**
 * A room's walls in order round it, each walked so the room is on its +normal side
 * ((-dy, dx)). Null if a corner's missing.
 */
function roomCycle(floor: Floor, room: Room): Edge[] | null {
  const n = room.nodeIds.length;
  const pts = room.nodeIds.map((id) => floor.nodes[id]?.point);
  if (n < 3 || pts.some((p) => !p)) return null;
  // Room on the left of each edge.
  const reversed = signedArea(pts as Point[]) < 0;
  const order = reversed ? [...Array(n).keys()].reverse() : [...Array(n).keys()];
  // room.wallIds[k] joins nodeIds[k] -> nodeIds[k + 1], so going the other way round, the edge
  // leaving node a for node b is wall b.
  return order.map((i, k) => {
    const next = order[(k + 1) % n];
    return { a: room.nodeIds[i], b: room.nodeIds[next], wallId: room.wallIds[reversed ? next : i] };
  });
}

/**
 * The faces along a walk of walls, as a closed loop: each wall's face on its +normal side, half
 * its thickness out from its line (and over with it if it sits off its line), joined where they
 * meet. Where the walk doubles back, round the end of a wall, the face turns across its end.
 */
function facesLoop(floor: Floor, edges: Edge[]): Point[] {
  const n = edges.length;
  const lines = edges.map(({ a: from, b: to, wallId }) => {
    const a = floor.nodes[from].point;
    const b = floor.nodes[to].point;
    const nrm = unitNormal(a, b);
    const h = (floor.walls.find((w) => w.id === wallId)?.thickness ?? 0.5) / 2;
    const shift = wallShift(floor, wallId);
    const off = { x: nrm.x * h + shift.x, y: nrm.y * h + shift.y };
    return { p: { x: a.x + off.x, y: a.y + off.y }, d: sub(b, a), q: { x: b.x + off.x, y: b.y + off.y } };
  });
  const loop: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const cur = lines[i];
    const at = meet(prev.p, prev.d, cur.p, cur.d);
    if (at) loop.push(at);
    else loop.push(prev.q, cur.p); // straight on: a jog where the thickness changes; or back, round a wall's end
  }
  return loop.filter((p, i) => Math.hypot(p.x - loop[(i + 1) % loop.length].x, p.y - loop[(i + 1) % loop.length].y) > 1e-6);
}

/**
 * The inside faces of a room's walls, as a closed loop, ordered so the room is on the +normal
 * side ((-dy, dx)) of each stretch. Each wall is set in by half its own thickness from where its body sits.
 */
export function roomInterior(floor: Floor, room: Room): Point[] {
  const cycle = roomCycle(floor, room);
  return cycle ? facesLoop(floor, cycle) : [];
}

const TAU = Math.PI * 2;

/**
 * The faces a counter run can follow round a room: its walls' inside faces (as roomInterior),
 * and round any wall that juts into it from one of them with a free end, a half wall at a
 * peninsula say: out along one face, across its end, and back along the other.
 */
export function roomFaces(floor: Floor, room: Room): Point[] {
  const cycle = roomCycle(floor, room);
  if (!cycle) return [];

  // Walls that close no room: what's left when loose ends are pruned away is all in loops.
  // (Fences don't count; nor do room lines, which have no faces to run along.)
  const solid = floor.walls.filter((w) => w.startNodeId !== w.endNodeId && wallBuild(w) !== "fence");
  let looped = solid;
  for (;;) {
    const degree = new Map<string, number>();
    for (const w of looped) {
      degree.set(w.startNodeId, (degree.get(w.startNodeId) ?? 0) + 1);
      degree.set(w.endNodeId, (degree.get(w.endNodeId) ?? 0) + 1);
    }
    const next = looped.filter((w) => (degree.get(w.startNodeId) ?? 0) > 1 && (degree.get(w.endNodeId) ?? 0) > 1);
    if (next.length === looped.length) break;
    looped = next;
  }
  const inLoop = new Set(looped.map((w) => w.id));
  const loose = new Map<string, { to: string; wallId: string }[]>();
  for (const w of solid) {
    if (inLoop.has(w.id) || isRoomLine(w) || !floor.nodes[w.startNodeId] || !floor.nodes[w.endNodeId]) continue;
    for (const [from, to] of [
      [w.startNodeId, w.endNodeId],
      [w.endNodeId, w.startNodeId],
    ]) {
      if (!loose.has(from)) loose.set(from, []);
      loose.get(from)!.push({ to, wallId: w.id });
    }
  }
  if (loose.size === 0) return facesLoop(floor, cycle);

  const at = (id: string) => floor.nodes[id].point;
  const angle = (from: string, to: string) => Math.atan2(at(to).y - at(from).y, at(to).x - at(from).x);
  const turn = (a: number) => ((a % TAU) + TAU) % TAU;
  const used = new Set<string>();
  const edges: Edge[] = [];
  // At node v, reached from `back`'s way: out and back along each loose wall on the room's side,
  // the first one round from `back` first, up to `limit` round.
  const detour = (v: string, back: number, limit: number) => {
    const out = (loose.get(v) ?? [])
      .filter((e) => !used.has(e.wallId))
      .map((e) => ({ ...e, round: turn(back - angle(v, e.to)) }))
      .filter((e) => e.round > 1e-9 && e.round < limit - 1e-9)
      .sort((x, y) => x.round - y.round);
    for (const e of out) {
      if (used.has(e.wallId)) continue;
      used.add(e.wallId);
      edges.push({ a: v, b: e.to, wallId: e.wallId });
      detour(e.to, angle(e.to, v), TAU);
      edges.push({ a: e.to, b: v, wallId: e.wallId });
    }
  };
  cycle.forEach((edge, k) => {
    edges.push(edge);
    const next = cycle[(k + 1) % cycle.length];
    const back = angle(edge.b, edge.a);
    detour(edge.b, back, turn(back - angle(next.a, next.b)) || TAU);
  });
  return facesLoop(floor, edges);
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

/**
 * How far around the loop the point nearest `p` is, and how far `p` is from it. With `inset`,
 * each stretch is measured as if moved that far into the room: for a handle that sits out from
 * the face (halfway across a counter), so a drag near a corner stays on the face it's along.
 */
export function projectToLoop(loop: Point[], p: Point, inset = 0): { s: number; distance: number } {
  const { cum } = perimeterLengths(loop);
  let best = { s: 0, distance: Infinity };
  for (let i = 0; i < loop.length; i++) {
    const nrm = unitNormal(loop[i], loop[(i + 1) % loop.length]);
    const a = { x: loop[i].x + nrm.x * inset, y: loop[i].y + nrm.y * inset };
    const b = { x: loop[(i + 1) % loop.length].x + nrm.x * inset, y: loop[(i + 1) % loop.length].y + nrm.y * inset };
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
  const loop = roomFaces(floor, room);
  if (loop.length < 3) return null;
  const { s, distance } = projectToLoop(loop, p);
  return distance <= reach ? { loop, s } : null;
}

/**
 * Where a run lies on its room's inside faces: the loop, and how far round it the run starts
 * and ends (`to` past `from`, as traceRun drew it), so an end can be dragged on round the room.
 */
export function counterOnLoop(floor: Floor, c: Pick<Counter, "points">): { loop: Point[]; from: number; to: number } | null {
  if (c.points.length < 2) return null;
  const [a, b] = c.points;
  const n = unitNormal(a, b);
  const mid = { x: (a.x + b.x) / 2 + n.x * 0.25, y: (a.y + b.y) / 2 + n.y * 0.25 };
  const room = roomAt(floor, mid);
  if (!room) return null;
  const loop = roomFaces(floor, room);
  if (loop.length < 3) return null;
  const start = projectToLoop(loop, c.points[0]);
  if (start.distance > 0.1) return null;
  return { loop, from: start.s, to: start.s + counterLength(c) };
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

/** Diagonal corner cabinets come in these sizes, measured along each wall. */
export const ANGLED_CORNER_SIZES_IN = [36, 42];

/** The depth a corner cabinet's size is measured over: its box, less the countertop's overhang. */
const CABINET_DEPTH_IN = 24;

/** Depths a base run comes in: standard, then deeper for seating on the far side, to a bar's. */
export const BASE_DEPTHS_IN = [25, 30, 36, 42, 48];
export const UPPER_DEPTHS_IN = [12, 15, 24];

/** The depths each kind of run is offered in (inches); the first is what one's drawn at, but for a built-in's. */
export const RUN_DEPTHS_IN: Record<CounterKind, number[]> = {
  base: BASE_DEPTHS_IN,
  upper: UPPER_DEPTHS_IN,
  rod: [24, 28],
  shelves: [12, 16, 20, 24],
  tall: [12, 18, 24],
};

/** How deep a run is drawn to start with (inches): clothes on hangers need 24", linens 16". */
export const DEFAULT_RUN_DEPTH_IN: Record<CounterKind, number> = { base: 25, upper: 12, rod: 24, shelves: 16, tall: 24 };

/** One of a run's angled corners: where its front is cut across, and which way that cut faces. */
export type AngledCorner = { index: number; a: Point; b: Point; mid: Point; facing: Point };

/**
 * A run's angled corners: at each inside corner (one the run turns into the room at), the front
 * cut across on the diagonal, from a point on each leg's front edge, so the cabinet measures
 * `angledCorner` inches along each wall.
 */
export function angledCorners(c: Pick<Counter, "points" | "depth" | "angledCorner">): AngledCorner[] {
  if (!c.angledCorner) return [];
  const front = counterFront(c.points, c.depth);
  const leg = Math.max(1, c.angledCorner - CABINET_DEPTH_IN) / 12;
  const out: AngledCorner[] = [];
  for (let k = 1; k < c.points.length - 1; k++) {
    const n1 = unitNormal(c.points[k - 1], c.points[k]);
    const d1 = sub(c.points[k], c.points[k - 1]);
    const d2 = sub(c.points[k + 1], c.points[k]);
    const l1 = Math.hypot(d1.x, d1.y) || 1;
    const l2 = Math.hypot(d2.x, d2.y) || 1;
    // Inside: the next leg heads off into the room.
    if ((d2.x * n1.x + d2.y * n1.y) / l2 < 0.1) continue;
    const m = front[k];
    const a = { x: m.x - (d1.x / l1) * Math.min(leg, l1 * 0.9), y: m.y - (d1.y / l1) * Math.min(leg, l1 * 0.9) };
    const b = { x: m.x + (d2.x / l2) * Math.min(leg, l2 * 0.9), y: m.y + (d2.y / l2) * Math.min(leg, l2 * 0.9) };
    const ab = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Out of the cut, into the room: away from the corner it cuts off.
    let facing = { x: -(b.y - a.y) / ab, y: (b.x - a.x) / ab };
    if ((m.x - a.x) * facing.x + (m.y - a.y) * facing.y > 0) facing = { x: -facing.x, y: -facing.y };
    out.push({ index: k, a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, facing });
  }
  return out;
}

/** A run's front as drawn: its front edge with any angled corners cut across. */
export function counterEdge(c: Pick<Counter, "points" | "depth" | "angledCorner">): Point[] {
  const front = counterFront(c.points, c.depth);
  const cuts = new Map(angledCorners(c).map((k) => [k.index, k]));
  return front.flatMap((p, i) => {
    const cut = cuts.get(i);
    return cut ? [cut.a, cut.b] : [p];
  });
}

/** The whole run's outline: its back, then its front back again. */
export function counterOutline(c: Pick<Counter, "points" | "depth" | "angledCorner">): Point[] {
  return [...c.points, ...counterEdge(c).reverse()];
}

/**
 * The bits of a run's two ends that another run's end lies along: where two runs butt together
 * (a standard run carrying on as a deeper one), there's no line between them.
 */
export function sharedEnds(c: Pick<Counter, "id" | "points" | "depth">, others: Pick<Counter, "id" | "points" | "depth">[]): [Point, Point][] {
  const ends = (r: Pick<Counter, "points" | "depth">): [Point, Point][] => {
    const front = counterFront(r.points, r.depth);
    return [
      [r.points[0], front[0]],
      [r.points[r.points.length - 1], front[front.length - 1]],
    ];
  };
  const out: [Point, Point][] = [];
  for (const [a, b] of ends(c)) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) continue;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    for (const o of others) {
      if (o.id === c.id) continue;
      for (const [p, q] of ends(o)) {
        // On the same line: both its ends within a hair of this one's.
        const off = (pt: Point) => Math.abs((pt.x - a.x) * u.y - (pt.y - a.y) * u.x);
        if (off(p) > 0.02 || off(q) > 0.02) continue;
        const sp = (p.x - a.x) * u.x + (p.y - a.y) * u.y;
        const sq = (q.x - a.x) * u.x + (q.y - a.y) * u.y;
        const lo = Math.max(0, Math.min(sp, sq));
        const hi = Math.min(len, Math.max(sp, sq));
        if (hi - lo > 0.02) out.push([{ x: a.x + u.x * lo, y: a.y + u.y * lo }, { x: a.x + u.x * hi, y: a.y + u.y * hi }]);
      }
    }
  }
  return out;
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

/** Shorter than this, what's left of a cut run isn't worth keeping (feet). */
const MIN_RUN_FT = 0.25;

/** The run's back from `from` to `to` feet along it. */
function subRun(points: Point[], from: number, to: number): Point[] {
  const out: Point[] = [];
  let walked = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const at = (s: number) => {
      const t = len > 0 ? (s - walked) / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };
    const lo = Math.max(from, walked);
    const hi = Math.min(to, walked + len);
    if (hi > lo + EPS) {
      if (out.length === 0) out.push(at(lo));
      out.push(at(hi));
    }
    walked += len;
  }
  return out;
}

/**
 * A base run with the stretch under `footprint` (a fridge's, say) taken out of it: the run on
 * either side of it, or one of them if it's at an end, or none if it covered the run. Measured
 * along each leg the footprint sits across, front to back. Null if it doesn't touch the run.
 */
export function cutRun(c: Counter, footprint: Point[]): Omit<Counter, "id">[] | null {
  let walked = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < c.points.length - 1; i++) {
    const a = c.points[i];
    const b = c.points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < EPS) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const nrm = unitNormal(a, b);
    const along = footprint.map((p) => (p.x - a.x) * dir.x + (p.y - a.y) * dir.y);
    const across = footprint.map((p) => (p.x - a.x) * nrm.x + (p.y - a.y) * nrm.y);
    // Over this leg: some way in from its back, short of its front, and along it.
    const overlaps =
      Math.max(...across) > 1 / 48 &&
      Math.min(...across) < c.depth - 1 / 48 &&
      Math.max(...along) > 1 / 48 &&
      Math.min(...along) < len - 1 / 48;
    if (overlaps) {
      lo = Math.min(lo, walked + Math.max(0, Math.min(...along)));
      hi = Math.max(hi, walked + Math.min(len, Math.max(...along)));
    }
    walked += len;
  }
  if (lo > hi) return null;
  const { id: _id, ...rest } = c;
  void _id;
  return [
    [0, lo],
    [hi, walked],
  ]
    .filter(([from, to]) => to - from >= MIN_RUN_FT)
    .map(([from, to]) => ({ ...rest, points: subRun(c.points, from, to) }));
}
