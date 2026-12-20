import { nanoid } from "nanoid";
import { isClosetKind } from "./counters";
import type { Counter, Fixture, Floor, Opening, Point, Room, Wall, WallNode } from "./types";
import type { MultiSelection } from "./store";
import { islandContents } from "./fixtures";
import { detectRooms } from "./planOps";
import { classifyWalls } from "./wallTypes";

/**
 * What's been copied: walls with their corners, the doors and windows in them, the rooms they
 * close (so names and floor finishes come along), fixtures and counters. Kept as drawn, in the
 * plan's own coordinates, so a paste on another floor lands right over the spot it came from.
 */
export type Clip = {
  nodes: WallNode[];
  walls: Wall[];
  openings: Opening[];
  fixtures: Fixture[];
  counters: Counter[];
  rooms: Room[];
};

/** How far each paste steps over, both ways, when the spot is already taken: two feet. */
export const PASTE_STEP_FEET = 2;

/** The selection's things off a floor. Doors and windows go with their walls only. */
export function copyItems(floor: Floor, selection: MultiSelection): Clip | null {
  const wallIds = new Set(selection.walls);
  const walls = floor.walls.filter((w) => wallIds.has(w.id));
  const nodeIds = new Set(walls.flatMap((w) => [w.startNodeId, w.endNodeId]));
  const nodes = [...nodeIds].map((id) => floor.nodes[id]).filter(Boolean);
  const openings = floor.openings.filter((o) => wallIds.has(o.wallId));
  // A sink set into an island goes with the island.
  const fixtureIds = new Set(selection.fixtures);
  for (const f of floor.fixtures) if (fixtureIds.has(f.id)) for (const x of islandContents(floor.fixtures, f)) fixtureIds.add(x.id);
  const fixtures = floor.fixtures.filter((f) => fixtureIds.has(f.id));
  const counters = floor.counters.filter((c) => selection.counters.includes(c.id));
  const rooms = floor.rooms.filter((r) => r.wallIds.every((id) => wallIds.has(id)));
  if (walls.length + fixtures.length + counters.length === 0) return null;
  return { nodes, walls, openings, fixtures, counters, rooms };
}

/** What a clip holds, for saying so: "4 walls · 1 door · 2 fixtures". */
export function describeClip(clip: Clip): string {
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const doors = clip.openings.filter((o) => o.kind === "door").length;
  const windows = clip.openings.length - doors;
  return [
    clip.walls.length > 0 && plural(clip.walls.length, "wall"),
    doors > 0 && plural(doors, "door"),
    windows > 0 && plural(windows, "window"),
    clip.fixtures.length > 0 && plural(clip.fixtures.length, "fixture"),
    clip.counters.length > 0 && plural(clip.counters.length, clip.counters.some((c) => isClosetKind(c.kind)) ? "built-in" : "counter"),
  ]
    .filter(Boolean)
    .join(" · ");
}

const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

/** Whether the floor already has something exactly where the clip, moved by `d`, would go. */
function taken(floor: Floor, clip: Clip, d: Point): boolean {
  const at = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y });
  const clipNodes = new Map(clip.nodes.map((n) => [n.id, n.point]));
  const ends = floor.walls.map((w) => [floor.nodes[w.startNodeId]?.point, floor.nodes[w.endNodeId]?.point]);
  for (const w of clip.walls) {
    const a = clipNodes.get(w.startNodeId);
    const b = clipNodes.get(w.endNodeId);
    if (!a || !b) continue;
    const [pa, pb] = [at(a), at(b)];
    if (ends.some(([x, y]) => x && y && ((same(x, pa) && same(y, pb)) || (same(x, pb) && same(y, pa))))) return true;
  }
  for (const f of clip.fixtures) if (floor.fixtures.some((x) => x.kind === f.kind && same(x.center, at(f.center)))) return true;
  for (const c of clip.counters) if (floor.counters.some((x) => x.points.length > 0 && same(x.points[0], at(c.points[0])))) return true;
  return false;
}

/**
 * Where a paste goes: right where it was copied from (over the same spot, on another floor, or
 * after a cut), unless that's taken, as it is pasting a copy beside its original. Then it steps
 * over and down, two feet at a time, to the first free spot, so repeated pastes fan out.
 */
export function pasteOffset(floor: Floor, clip: Clip): Point {
  for (let k = 0; k < 50; k++) {
    const d = { x: k * PASTE_STEP_FEET, y: k * PASTE_STEP_FEET };
    if (!taken(floor, clip, d)) return d;
  }
  return { x: 50 * PASTE_STEP_FEET, y: 50 * PASTE_STEP_FEET };
}

/**
 * Puts a fresh copy of the clip on the floor, moved by `d`. Everything gets new ids, so the same
 * clip can be pasted again and again. Returns the floor, what was pasted (to be selected), and
 * each copied thing's new id by its old one.
 */
export function pasteItems(
  floor: Floor,
  clip: Clip,
  d: Point
): { floor: Floor; pasted: MultiSelection; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const fresh = (id: string) => {
    let next = ids.get(id);
    if (!next) {
      next = nanoid();
      ids.set(id, next);
    }
    return next;
  };
  const at = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y });

  const nodes = { ...floor.nodes };
  for (const n of clip.nodes) {
    const id = fresh(n.id);
    nodes[id] = { id, point: at(n.point) };
  }
  const walls = clip.walls.map((w) => ({ ...w, id: fresh(w.id), startNodeId: fresh(w.startNodeId), endNodeId: fresh(w.endNodeId) }));
  const openings = clip.openings.map((o) => ({ ...o, id: fresh(o.id), wallId: fresh(o.wallId) }));
  const fixtures = clip.fixtures.map((f) => ({ ...f, id: fresh(f.id), center: at(f.center) }));
  const counters = clip.counters.map((c) => ({ ...c, id: fresh(c.id), points: c.points.map(at) }));
  const rooms = clip.rooms.map((r) => ({ ...r, id: fresh(r.id), wallIds: r.wallIds.map(fresh), nodeIds: r.nodeIds.map(fresh) }));

  let next: Floor = {
    ...floor,
    nodes,
    walls: [...floor.walls, ...walls],
    openings: [...floor.openings, ...openings],
    fixtures: [...floor.fixtures, ...fixtures],
    counters: [...floor.counters, ...counters],
    rooms: [...floor.rooms, ...rooms],
  };
  // The pasted rooms are found again among the floor's, keeping their names and floors.
  if (walls.length > 0) next = classifyWalls({ ...next, rooms: detectRooms(next) });
  return {
    floor: next,
    ids,
    pasted: {
      walls: walls.map((w) => w.id),
      openings: openings.map((o) => o.id),
      fixtures: fixtures.map((f) => f.id),
      counters: counters.map((c) => c.id),
    },
  };
}
