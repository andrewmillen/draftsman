import type { Floor, Point } from "./types";
import { pointInPolygon } from "./geometry";
import { wallBuild } from "./wallTypes";

/** Two walls closer to parallel than this (the sine of the angle between them) don't meet at a point. */
const PARALLEL = 0.05;
/** How far past a wall's face to look for a room. */
const PROBE_FT = 0.25;

type Change = { out: Point; delta: number; dir: Point };

const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;

/** Where the line through `p` along `d` meets the one through `q` along `e`. */
function meet(p: Point, d: Point, q: Point, e: Point): Point {
  const t = cross({ x: q.x - p.x, y: q.y - p.y }, e) / cross(d, e);
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

/**
 * Walls whose thickness was changed by hand (`ids`, now as in `after`, were as in `before`):
 * those with a room on one side keep that face where it was and grow, or shrink, on the outside,
 * so the room keeps its size. Their corners move out with them, sliding along the walls they
 * meet. One that carries straight on into a wall that isn't changing can't without a jog, so it
 * grows evenly about its line instead.
 */
export function growOutward(before: Floor, after: Floor, ids: Iterable<string>): Floor {
  const rooms = after.rooms.map((r) => r.nodeIds.map((id) => after.nodes[id]?.point).filter(Boolean) as Point[]);
  const inRoom = (p: Point) => rooms.some((poly) => pointInPolygon(p, poly));
  const changes = new Map<string, Change>();
  for (const id of ids) {
    const was = before.walls.find((w) => w.id === id);
    const wall = after.walls.find((w) => w.id === id);
    if (!was || !wall) continue;
    const builds = [wallBuild(was), wallBuild(wall)];
    if (builds.includes("line") || builds.includes("fence")) continue;
    const delta = (wall.thickness - was.thickness) / 2;
    if (Math.abs(delta) < 1e-6) continue;
    const a = after.nodes[wall.startNodeId]?.point;
    const b = after.nodes[wall.endNodeId]?.point;
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const n = { x: -dir.y, y: dir.x };
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const reach = Math.max(was.thickness, wall.thickness) / 2 + PROBE_FT;
    const left = inRoom({ x: mid.x + n.x * reach, y: mid.y + n.y * reach });
    const right = inRoom({ x: mid.x - n.x * reach, y: mid.y - n.y * reach });
    // Rooms both sides, or neither: there's no outside to grow toward.
    if (left === right) continue;
    changes.set(id, { out: left ? { x: -n.x, y: -n.y } : n, delta, dir });
  }
  if (changes.size === 0) return after;

  const ends = new Map<string, string[]>();
  for (const w of after.walls) {
    if (wallBuild(w) === "fence") continue;
    for (const id of [w.startNodeId, w.endNodeId]) ends.set(id, [...(ends.get(id) ?? []), w.id]);
  }
  const dirOf = (id: string): Point | null => {
    const w = after.walls.find((x) => x.id === id);
    const a = w && after.nodes[w.startNodeId]?.point;
    const b = w && after.nodes[w.endNodeId]?.point;
    if (!a || !b) return null;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return len < 1e-6 ? null : { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };

  // Where each corner of a growing wall goes; walls whose corners can't move grow evenly instead.
  let moves = new Map<string, Point>();
  for (;;) {
    moves = new Map();
    const stuck = new Set<string>();
    const nodes = new Set<string>();
    for (const id of changes.keys()) {
      const w = after.walls.find((x) => x.id === id)!;
      nodes.add(w.startNodeId);
      nodes.add(w.endNodeId);
    }
    for (const nodeId of nodes) {
      const at = after.nodes[nodeId].point;
      const here = ends.get(nodeId) ?? [];
      const lines = here
        .filter((id) => changes.has(id))
        .map((id) => {
          const c = changes.get(id)!;
          return { p: { x: at.x + c.out.x * c.delta, y: at.y + c.out.y * c.delta }, d: c.dir };
        });
      const others = here.filter((id) => !changes.has(id)).map(dirOf).filter(Boolean) as Point[];
      const [l0] = lines;
      // A wall carrying straight on that isn't growing would be left with a jog.
      if (others.some((d) => lines.some((l) => Math.abs(cross(d, l.d)) <= PARALLEL))) {
        stuck.add(nodeId);
        continue;
      }
      // A corner where two growing walls meet: where their new lines cross.
      const turn = lines.find((l) => Math.abs(cross(l.d, l0.d)) > PARALLEL);
      if (turn) {
        moves.set(nodeId, meet(l0.p, l0.d, turn.p, turn.d));
        continue;
      }
      // Growing walls carrying straight on from each other have to move the same way.
      const n = { x: -l0.d.y, y: l0.d.x };
      if (lines.some((l) => Math.abs((l.p.x - l0.p.x) * n.x + (l.p.y - l0.p.y) * n.y) > 1e-6)) {
        stuck.add(nodeId);
        continue;
      }
      // Slide along the wall that meets it most squarely.
      const across = others.filter((d) => Math.abs(cross(d, l0.d)) > PARALLEL).sort((p, q) => Math.abs(cross(q, l0.d)) - Math.abs(cross(p, l0.d)))[0];
      moves.set(nodeId, across ? meet(l0.p, l0.d, at, across) : l0.p);
    }
    if (stuck.size === 0) break;
    for (const nodeId of stuck) for (const id of ends.get(nodeId) ?? []) changes.delete(id);
    if (changes.size === 0) return after;
  }

  const nodes = { ...after.nodes };
  for (const [id, point] of moves) nodes[id] = { ...nodes[id], point };
  const moved = (id: string) => moves.has(id);
  // Doors and windows stay where they were along walls whose corners moved.
  const openings = after.openings.map((o) => {
    const w = after.walls.find((x) => x.id === o.wallId);
    if (!w || !(moved(w.startNodeId) || moved(w.endNodeId))) return o;
    const a = after.nodes[w.startNodeId].point;
    const d = dirOf(w.id);
    const na = nodes[w.startNodeId].point;
    const nb = nodes[w.endNodeId].point;
    const len = Math.hypot(nb.x - na.x, nb.y - na.y);
    if (!d || len < 1e-6) return o;
    const center = { x: a.x + d.x * o.offset, y: a.y + d.y * o.offset };
    const offset = ((center.x - na.x) * (nb.x - na.x) + (center.y - na.y) * (nb.y - na.y)) / len;
    return { ...o, offset };
  });
  return { ...after, nodes, openings };
}
