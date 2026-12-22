import { nanoid } from "nanoid";
import type { Floor, Opening, Point, Room, Wall, WallBuild } from "./types";
import {
  distance,
  findShortestPath,
  pointAlongSegment,
  pointInPolygon,
  polygonArea,
  projectOntoSegment,
  type SnapTarget,
} from "./geometry";
import { clampOpeningOffset } from "./openingPlacement";


/**
 * Pure edits to a floor's wall graph. Each takes a floor and returns a new one, keeping rooms
 * and openings consistent: splitting a wall keeps its doors where they were, a partition
 * across a room divides it in two, and deleting that partition merges them back.
 */

const ON_WALL_EPSILON = 1e-4;
const COLLINEAR_EPSILON = 1e-3;


/** Fences don't enclose rooms: a fenced yard isn't a room. */
function isFence(wall: Pick<Wall, "build">): boolean {
  return wall.build === "fence";
}

function nodePoint(floor: Floor, nodeId: string): Point {
  return floor.nodes[nodeId].point;
}

/** The wall whose interior contains `point`, if any. Used when a remembered wall id has since been split. */
function wallContaining(floor: Floor, point: Point): Wall | null {
  for (const wall of floor.walls) {
    const start = nodePoint(floor, wall.startNodeId);
    const end = nodePoint(floor, wall.endNodeId);
    const along = projectOntoSegment(point, start, end);
    if (along < ON_WALL_EPSILON || along > distance(start, end) - ON_WALL_EPSILON) continue;
    if (distance(pointAlongSegment(start, end, along), point) < ON_WALL_EPSILON * 10) return wall;
  }
  return null;
}

/**
 * Splits a wall at `point` (projected onto it) into two walls joined by a new node. The first
 * half keeps the original id so selections and references survive.
 */
export function splitWall(floor: Floor, wallId: string, point: Point): { floor: Floor; nodeId: string } | null {
  const wall = floor.walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const start = nodePoint(floor, wall.startNodeId);
  const end = nodePoint(floor, wall.endNodeId);
  const splitAt = projectOntoSegment(point, start, end);
  if (splitAt < ON_WALL_EPSILON || splitAt > distance(start, end) - ON_WALL_EPSILON) return null;

  const nodeId = nanoid();
  const first: Wall = { ...wall, endNodeId: nodeId };
  const second: Wall = { ...wall, id: nanoid(), startNodeId: nodeId };

  const openings = floor.openings.map((o): Opening => {
    if (o.wallId !== wall.id || o.offset < splitAt) return o;
    return { ...o, wallId: second.id, offset: o.offset - splitAt };
  });

  const rooms = floor.rooms.map((room): Room => {
    const i = room.wallIds.indexOf(wall.id);
    if (i === -1) return room;
    // wallIds[i] runs nodeIds[i] -> nodeIds[i + 1]; keep the halves in the loop's direction.
    const forward = room.nodeIds[i] === wall.startNodeId;
    const halves = forward ? [first.id, second.id] : [second.id, first.id];
    return {
      ...room,
      wallIds: [...room.wallIds.slice(0, i), ...halves, ...room.wallIds.slice(i + 1)],
      nodeIds: [...room.nodeIds.slice(0, i + 1), nodeId, ...room.nodeIds.slice(i + 1)],
    };
  });

  return {
    nodeId,
    floor: {
      ...floor,
      nodes: { ...floor.nodes, [nodeId]: { id: nodeId, point: pointAlongSegment(start, end, splitAt) } },
      walls: floor.walls.flatMap((w) => (w.id === wall.id ? [first, second] : [w])),
      openings,
      rooms,
    },
  };
}

/** Resolves a snap target to a real node: reuses a corner, splits a wall, or creates a free node. */
export function ensureNode(floor: Floor, target: SnapTarget): { floor: Floor; nodeId: string } {
  if (target.nodeId && floor.nodes[target.nodeId]) return { floor, nodeId: target.nodeId };

  if (target.wallId) {
    const wallId = floor.walls.some((w) => w.id === target.wallId)
      ? target.wallId
      : wallContaining(floor, target.point)?.id;
    const split = wallId ? splitWall(floor, wallId, target.point) : null;
    if (split) return split;
  }

  const nodeId = nanoid();
  return { floor: { ...floor, nodes: { ...floor.nodes, [nodeId]: { id: nodeId, point: target.point } } }, nodeId };
}

/**
 * Splits a room loop along a new wall between two of its corners, returning the two halves,
 * or null if the wall doesn't run through the room's interior.
 */
function splitRoom(floor: Floor, room: Room, a: string, b: string, newWallId: string): [Room, Room] | null {
  const ia = room.nodeIds.indexOf(a);
  const ib = room.nodeIds.indexOf(b);
  if (ia === -1 || ib === -1) return null;
  // A room that's lost a corner is out of date; rooms are worked out again after the wall's in.
  if (room.nodeIds.some((id) => !floor.nodes[id])) return null;

  const polygon = room.nodeIds.map((id) => nodePoint(floor, id));
  const pa = nodePoint(floor, a);
  const pb = nodePoint(floor, b);
  if (!pointInPolygon({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, polygon)) return null;

  const n = room.nodeIds.length;
  // Walk the loop from one corner to the other; wallIds[k] leaves nodeIds[k].
  const arc = (from: number, to: number) => {
    const nodeIds: string[] = [];
    const wallIds: string[] = [];
    for (let k = from; ; k = (k + 1) % n) {
      nodeIds.push(room.nodeIds[k]);
      if (k === to) break;
      wallIds.push(room.wallIds[k]);
    }
    return { nodeIds, wallIds };
  };

  const first = arc(ia, ib);
  const second = arc(ib, ia);
  // The larger half stays the original room (and keeps its name): walling off a closet from a
  // bedroom leaves you with a bedroom and a new, unnamed room. Both halves keep the floor.
  const areaOf = (ids: string[]) => polygonArea(ids.map((id) => floor.nodes[id].point));
  const [keep, split] = areaOf(first.nodeIds) >= areaOf(second.nodeIds) ? [first, second] : [second, first];
  // Each arc is closed by the new wall, which runs from its last node back to its first.
  return [
    { ...room, nodeIds: keep.nodeIds, wallIds: [...keep.wallIds, newWallId] },
    { id: nanoid(), nodeIds: split.nodeIds, wallIds: [...split.wallIds, newWallId], floor: room.floor },
  ];
}

/**
 * Adds a wall between two snap targets, creating corners or junctions as needed. If the wall
 * divides an existing room, the room is split; if it closes a new loop, a room is created.
 */
export function placeWall(
  floor: Floor,
  start: SnapTarget,
  end: SnapTarget,
  thickness: number,
  build?: WallBuild,
  props?: Pick<Wall, "type" | "typeLocked">
): { floor: Floor; endNodeId: string; closedRoom: boolean } | null {
  const placed = placeWallOnly(floor, start, end, thickness, build, props);
  // The bookkeeping above follows simple loops. A room can also wrap a wall that stands in it
  // (walked up one side and back down the other), which it doesn't, so the rooms are worked out
  // from the walls once more: each keeps its id, name and floor.
  return placed && { ...placed, floor: { ...placed.floor, rooms: detectRooms(placed.floor) } };
}

function placeWallOnly(
  floor: Floor,
  start: SnapTarget,
  end: SnapTarget,
  thickness: number,
  build?: WallBuild,
  props?: Pick<Wall, "type" | "typeLocked">
): { floor: Floor; endNodeId: string; closedRoom: boolean } | null {
  let f = floor;
  const s = ensureNode(f, start);
  f = s.floor;
  const e = ensureNode(f, end);
  f = e.floor;
  const a = s.nodeId;
  const b = e.nodeId;

  if (a === b) return null;
  // Don't stack a second wall on top of an existing one.
  if (f.walls.some((w) => (w.startNodeId === a && w.endNodeId === b) || (w.startNodeId === b && w.endNodeId === a))) {
    return { floor: f, endNodeId: b, closedRoom: false };
  }

  const wall: Wall = { id: nanoid(), startNodeId: a, endNodeId: b, thickness, ...(build && build !== "framed" ? { build } : {}), ...props };
  // A fence runs round a yard, not a room: it never closes or splits one.
  if (isFence(wall)) return { floor: { ...f, walls: [...f.walls, wall] }, endNodeId: b, closedRoom: false };

  for (const room of f.rooms) {
    const halves = splitRoom(f, room, a, b, wall.id);
    if (!halves) continue;
    return {
      floor: {
        ...f,
        walls: [...f.walls, wall],
        rooms: f.rooms.flatMap((r) => (r.id === room.id ? halves : [r])),
      },
      endNodeId: b,
      closedRoom: true,
    };
  }

  // Was there already a path between these corners before this wall joined them? Then it
  // closes a loop: a new room.
  const path = findShortestPath(a, b, f.walls.filter((w) => !isFence(w)));
  const rooms =
    path && path.wallIds.length >= 2
      ? [...f.rooms, { id: nanoid(), nodeIds: path.nodeIds, wallIds: [...path.wallIds, wall.id] }]
      : f.rooms;

  return {
    floor: { ...f, walls: [...f.walls, wall], rooms },
    endNodeId: b,
    closedRoom: rooms !== f.rooms,
  };
}

/** The loop of a room without one of its walls: a path from one end of that wall around to the other. */
function loopWithout(room: Room, wallId: string) {
  const n = room.nodeIds.length;
  const i = room.wallIds.indexOf(wallId);
  const nodeIds: string[] = [];
  const wallIds: string[] = [];
  for (let step = 0; step < n; step++) {
    const k = (i + 1 + step) % n;
    nodeIds.push(room.nodeIds[k]);
    if (step < n - 1) wallIds.push(room.wallIds[k]);
  }
  return { nodeIds, wallIds }; // runs nodeIds[i + 1] ... nodeIds[i]
}

/** The same opening, described relative to its wall running in the opposite direction. */
function reverseOpening(o: Opening, wallLength: number): Opening {
  const reversed = { ...o, offset: wallLength - o.offset };
  if (o.kind !== "door") return reversed;
  return { ...reversed, swing: o.swing === -1 ? 1 : -1, hingeAtEnd: !o.hingeAtEnd };
}

/** Room lines are drawn walls too, but only ever join other room lines. */
const isLine = (w: Wall) => w.build === "line";

/**
 * The other wall carrying a wall straight on through a corner, with nothing else meeting there:
 * the two are in series, and the corner is just a joint.
 */
function inSeries(floor: Floor, wall: Wall, nodeId: string): Wall | null {
  const incident = floor.walls.filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
  if (incident.length !== 2) return null;
  const other = incident.find((w) => w.id !== wall.id);
  if (!other || isLine(other) !== isLine(wall)) return null;
  const otherA = wall.startNodeId === nodeId ? wall.endNodeId : wall.startNodeId;
  const otherB = other.startNodeId === nodeId ? other.endNodeId : other.startNodeId;
  if (otherA === otherB) return null;
  const pa = nodePoint(floor, otherA);
  const p = nodePoint(floor, nodeId);
  const pb = nodePoint(floor, otherB);
  return Math.abs(distance(pa, p) + distance(p, pb) - distance(pa, pb)) > COLLINEAR_EPSILON ? null : other;
}

/**
 * The corners at a wall's ends where another wall carries straight on and only room lines meet
 * it: joints on the drawing, but each holds the end of a room line, so it can't be taken out
 * without undoing the split between two rooms.
 */
export function roomLineJoints(floor: Floor, wallId: string): string[] {
  const wall = floor.walls.find((w) => w.id === wallId);
  if (!wall || isLine(wall)) return [];
  return [wall.startNodeId, wall.endNodeId].filter((nodeId) => {
    const incident = floor.walls.filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
    const solid = incident.filter((w) => !isLine(w));
    if (solid.length !== 2 || solid.length === incident.length) return false;
    return inSeries({ ...floor, walls: solid }, wall, nodeId) !== null;
  });
}

/** The corners at a wall's ends that are just joints: another wall carries straight on from them. */
export function seriesJoints(floor: Floor, wallId: string): string[] {
  const wall = floor.walls.find((w) => w.id === wallId);
  if (!wall) return [];
  return [wall.startNodeId, wall.endNodeId].filter((n) => inSeries(floor, wall, n));
}

/**
 * Takes out the joints at a wall's ends, so it and the walls carrying straight on from it are one
 * wall. It keeps this wall's id and what it's built of; doors and windows on the others stay put.
 */
export function joinSeries(floor: Floor, wallId: string): Floor {
  let next = floor;
  for (const nodeId of seriesJoints(floor, wallId)) next = healNode(next, nodeId, wallId);
  return next === floor ? floor : { ...next, rooms: detectRooms(next) };
}

/**
 * When two collinear walls meet at a node with nothing else attached, joins them back into one
 * wall (e.g. after the partition that split them is removed). Left alone, they must be the same
 * thickness; asked to (`keep`, the wall whose id and build the joined wall takes), any two do.
 */
function healNode(floor: Floor, nodeId: string, keep?: string): Floor {
  if (!floor.nodes[nodeId]) return floor;
  const incident = floor.walls.filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
  if (incident.length !== 2) return floor;
  const [wa, wb] = incident[1].id === keep ? [incident[1], incident[0]] : incident;
  if (keep ? wa.id !== keep || !inSeries(floor, wa, nodeId) : wa.thickness !== wb.thickness) return floor;

  const otherA = wa.startNodeId === nodeId ? wa.endNodeId : wa.startNodeId;
  const otherB = wb.startNodeId === nodeId ? wb.endNodeId : wb.startNodeId;
  if (otherA === otherB) return floor;
  const p = nodePoint(floor, nodeId);
  const pa = nodePoint(floor, otherA);
  const pb = nodePoint(floor, otherB);
  const lenA = distance(pa, p);
  const lenB = distance(p, pb);
  if (Math.abs(lenA + lenB - distance(pa, pb)) > COLLINEAR_EPSILON) return floor;

  const merged: Wall = { ...wa, startNodeId: otherA, endNodeId: otherB };

  // Openings are positioned relative to their wall's direction; if a half ran the other way,
  // mirror its openings so doors keep swinging the same way in the room.
  const openings = floor.openings.map((o): Opening => {
    if (o.wallId === wa.id) {
      return wa.startNodeId === otherA ? o : reverseOpening(o, lenA);
    }
    if (o.wallId === wb.id) {
      const aligned = wb.startNodeId === nodeId ? o : reverseOpening(o, lenB);
      return { ...aligned, wallId: merged.id, offset: lenA + aligned.offset };
    }
    return o;
  });

  const rooms = floor.rooms.map((room): Room => {
    const k = room.nodeIds.indexOf(nodeId);
    if (k === -1) return room;
    const n = room.nodeIds.length;
    const before = (k - 1 + n) % n; // wall arriving at the node
    const nodeIds = room.nodeIds.filter((_, idx) => idx !== k);
    const wallIds = room.wallIds
      .map((id, idx) => (idx === before ? merged.id : id))
      .filter((_, idx) => idx !== k);
    // Removing an index before `before` (only when k === 0) shifts nothing we rely on: the
    // arriving wall is the last one, and the leaving wall at index 0 is the one dropped.
    return { ...room, nodeIds, wallIds };
  });

  const nodes = { ...floor.nodes };
  delete nodes[nodeId];
  return {
    ...floor,
    nodes,
    walls: floor.walls.filter((w) => w.id !== wb.id).map((w) => (w.id === wa.id ? merged : w)),
    openings,
    rooms,
  };
}

/**
 * Deletes a wall and everything that depended on it. A wall shared by two rooms merges them into
 * one; corners left with nothing attached are removed, and walls it had split are rejoined.
 */
export function deleteWall(floor: Floor, wallId: string, heal = true): Floor {
  const wall = floor.walls.find((w) => w.id === wallId);
  if (!wall) return floor;

  // Two rooms sharing the wall become one, which keeps a name and floor from either. Any other
  // room that had it is settled when the rooms are worked out again, below.
  const touching = floor.rooms.filter((r) => r.wallIds.includes(wallId));
  let rooms = floor.rooms;
  if (touching.length === 2 && touching.every((r) => r.wallIds.filter((id) => id === wallId).length === 1)) {
    rooms = floor.rooms.filter((r) => !r.wallIds.includes(wallId));
    const [r1, r2] = touching;
    const p1 = loopWithout(r1, wallId); // from one end of the wall around to the other
    const p2 = loopWithout(r2, wallId);
    // Orient p2 to run from where p1 ends back to where it starts.
    const p2Oriented =
      p2.nodeIds[0] === p1.nodeIds[p1.nodeIds.length - 1]
        ? p2
        : { nodeIds: [...p2.nodeIds].reverse(), wallIds: [...p2.wallIds].reverse() };
    rooms = [
      ...rooms,
      {
        id: r1.id,
        name: r1.name ?? r2.name,
        floor: r1.floor ?? r2.floor,
        nodeIds: [...p1.nodeIds, ...p2Oriented.nodeIds.slice(1, -1)],
        wallIds: [...p1.wallIds, ...p2Oriented.wallIds],
      },
    ];
  }

  const walls = floor.walls.filter((w) => w.id !== wallId);
  const referenced = new Set(walls.flatMap((w) => [w.startNodeId, w.endNodeId]));
  const nodes = Object.fromEntries(Object.entries(floor.nodes).filter(([id]) => referenced.has(id)));

  let next: Floor = {
    ...floor,
    walls,
    nodes,
    rooms,
    openings: floor.openings.filter((o) => o.wallId !== wallId),
  };
  if (!heal) return next;
  next = healNode(next, wall.startNodeId);
  next = healNode(next, wall.endNodeId);
  return { ...next, rooms: detectRooms(next) };
}

/**
 * Deletes several walls (and their doors and windows) at once. Corners left with two walls in
 * a straight line are only healed into one wall at the end: healing as you go would merge a
 * wall still waiting to be deleted into one that isn't, and it would survive.
 */
export function deleteWalls(floor: Floor, wallIds: string[]): Floor {
  const ends = new Set<string>();
  let next = floor;
  for (const id of wallIds) {
    const wall = next.walls.find((w) => w.id === id);
    if (!wall) continue;
    ends.add(wall.startNodeId);
    ends.add(wall.endNodeId);
    next = deleteWall(next, id, false);
  }
  for (const nodeId of ends) next = healNode(next, nodeId);
  return next === floor ? floor : { ...next, rooms: detectRooms(next) };
}

/**
 * Moves corners, keeping doors and windows where they are. An opening's position is stored as a
 * distance from its wall's start corner, so without this, dragging a wall's start would carry
 * its openings along while dragging its end would not. Instead, each opening keeps its distance
 * from whichever end isn't moving (and rides along when both move, as in a whole-wall drag).
 * Pass every corner that moves together in one call.
 */
export function moveNodes(floor: Floor, moves: Record<string, Point>): Floor {
  const ids = Object.keys(moves).filter((id) => floor.nodes[id]);
  if (ids.length === 0) return floor;
  const nodes = { ...floor.nodes };
  for (const id of ids) nodes[id] = { id, point: moves[id] };

  const lengthOf = (wall: Wall, n: Floor["nodes"]) => {
    const a = n[wall.startNodeId]?.point;
    const b = n[wall.endNodeId]?.point;
    return a && b ? distance(a, b) : 0;
  };
  const walls = new Map(floor.walls.map((w) => [w.id, w]));
  const openings = floor.openings.map((o): Opening => {
    const wall = walls.get(o.wallId);
    if (!wall) return o;
    const startMoved = wall.startNodeId in moves;
    const endMoved = wall.endNodeId in moves;
    if (!startMoved && !endMoved) return o;
    const before = lengthOf(wall, floor.nodes);
    const after = lengthOf(wall, nodes);
    // Only the start moved: hold the distance from the end.
    const offset = startMoved && !endMoved ? o.offset + (after - before) : o.offset;
    const clamped = clampOpeningOffset(offset, o.width, after);
    return clamped === o.offset ? o : { ...o, offset: clamped };
  });

  return { ...floor, nodes, openings };
}

/** The other wall at one end of `wall` that carries straight on from it, if there is one. */
function seriesWallAt(floor: Floor, wall: Wall, nodeId: string): Wall | null {
  const here = floor.nodes[nodeId]?.point;
  const far = floor.nodes[wall.startNodeId === nodeId ? wall.endNodeId : wall.startNodeId]?.point;
  if (!here || !far) return null;
  const len = distance(here, far);
  if (len < ON_WALL_EPSILON) return null;
  for (const other of floor.walls) {
    if (other.id === wall.id || (other.startNodeId !== nodeId && other.endNodeId !== nodeId)) continue;
    const to = floor.nodes[other.startNodeId === nodeId ? other.endNodeId : other.startNodeId]?.point;
    if (!to) continue;
    const otherLen = distance(here, to);
    if (otherLen < ON_WALL_EPSILON) continue;
    const dot = ((far.x - here.x) * (to.x - here.x) + (far.y - here.y) * (to.y - here.y)) / (len * otherLen);
    if (dot < -0.999) return other;
  }
  return null;
}

/** Whether a wall is one stretch of a longer run: another wall carries straight on from an end of it. */
export function wallInSeries(floor: Floor, wallId: string): boolean {
  const wall = floor.walls.find((w) => w.id === wallId);
  return !!wall && (seriesWallAt(floor, wall, wall.startNodeId) !== null || seriesWallAt(floor, wall, wall.endNodeId) !== null);
}

/** Ids for the corners and walls an extrusion makes, the same all through a drag. */
export type ExtrudeIds = { startNodeId: string; endNodeId: string; startWallId: string; endWallId: string };

/**
 * Pushes one stretch of a run of walls out sideways by `offset` (a bump-out, or a recess): at
 * each end where another wall carries straight on, that wall stays where it is and a new short
 * wall joins the two; an end at a corner just moves, as when a wall is dragged. Always worked
 * out from the floor as it was before the drag, so it can be called again as the drag goes on.
 */
export function extrudeWall(floor: Floor, wallId: string, offset: Point, ids: ExtrudeIds): Floor {
  const wall = floor.walls.find((w) => w.id === wallId);
  const out = Math.hypot(offset.x, offset.y);
  if (!wall || out < ON_WALL_EPSILON) return floor;

  let f = floor;
  let moved: Wall = wall;
  const moves: Record<string, Point> = {};
  const ends = [
    { key: "startNodeId" as const, nodeId: wall.startNodeId, newNodeId: ids.startNodeId, newWallId: ids.startWallId },
    { key: "endNodeId" as const, nodeId: wall.endNodeId, newNodeId: ids.endNodeId, newWallId: ids.endWallId },
  ];
  for (const end of ends) {
    const here = floor.nodes[end.nodeId]?.point;
    if (!here) return floor;
    const target = { x: here.x + offset.x, y: here.y + offset.y };
    if (!seriesWallAt(floor, wall, end.nodeId)) {
      moves[end.nodeId] = target;
      continue;
    }
    // A wall already running out that way from this corner (a partition on the side it's pushed
    // to) is the return wall, as far as it goes: this one slides along it, onto its far end, or
    // past it with a new wall carrying on from there.
    let from = end.nodeId;
    const along = floor.walls
      .filter((other) => other.id !== wall.id && (other.startNodeId === end.nodeId || other.endNodeId === end.nodeId))
      .map((other) => {
        const farId = other.startNodeId === end.nodeId ? other.endNodeId : other.startNodeId;
        const to = floor.nodes[farId]?.point;
        const len = to ? distance(here, to) : 0;
        const runsOut = to && len > ON_WALL_EPSILON && ((to.x - here.x) * offset.x + (to.y - here.y) * offset.y) / (len * out) > 0.999;
        return runsOut ? { other, farId, len } : null;
      })
      .find((x) => x !== null);
    if (along) {
      if (Math.abs(along.len - out) < ON_WALL_EPSILON * 10) {
        moved = { ...moved, [end.key]: along.farId };
        continue;
      }
      const split = along.len > out ? splitWall(f, along.other.id, target) : null;
      if (split) {
        f = split.floor;
        moved = { ...moved, [end.key]: split.nodeId };
        continue;
      }
      from = along.farId;
    }
    f = {
      ...f,
      nodes: { ...f.nodes, [end.newNodeId]: { id: end.newNodeId, point: target } },
      walls: [...f.walls, { ...wall, id: end.newWallId, startNodeId: from, endNodeId: end.newNodeId }],
    };
    moved = { ...moved, [end.key]: end.newNodeId };
  }

  f = moveNodes({ ...f, walls: f.walls.map((w) => (w.id === wall.id ? moved : w)) }, moves);
  // The wall itself is as long as it was, so its own doors and windows stay where they were on it.
  const kept = new Map(floor.openings.filter((o) => o.wallId === wall.id).map((o) => [o.id, o]));
  f = { ...f, openings: f.openings.map((o) => kept.get(o.id) ?? o) };
  return { ...f, rooms: detectRooms(f) };
}

type Face = { nodeIds: string[]; wallIds: string[]; signedArea: number };

/**
 * Every enclosed face of the wall layout, found by walking around the plan: from each wall end,
 * keep taking the next wall around the corner until back at the start. Dead-end walls (a stub
 * partition, a wall still being drawn) are set aside first, since they don't enclose anything.
 * A wall with the same space on both sides that still links two loops (one tying a closet out
 * in an open room to the outside wall) is walked up one side and back down the other: the face
 * keeps it, as a slit to the loop it reaches, so the open room around it is still a room.
 * Returns the faces with their signed areas; interior faces all share one sign.
 */
function enclosedFaces(floor: Floor): Face[] {
  // Prune dead ends until only walls that are part of some loop remain.
  let walls = floor.walls.filter((w) => w.startNodeId !== w.endNodeId && !isFence(w));
  for (;;) {
    const degree = new Map<string, number>();
    for (const w of walls) {
      degree.set(w.startNodeId, (degree.get(w.startNodeId) ?? 0) + 1);
      degree.set(w.endNodeId, (degree.get(w.endNodeId) ?? 0) + 1);
    }
    const next = walls.filter((w) => (degree.get(w.startNodeId) ?? 0) > 1 && (degree.get(w.endNodeId) ?? 0) > 1);
    if (next.length === walls.length) break;
    walls = next;
  }

  // Outgoing half-edges at each node, sorted by angle.
  const out = new Map<string, { to: string; wallId: string; angle: number }[]>();
  for (const w of walls) {
    const a = nodePoint(floor, w.startNodeId);
    const b = nodePoint(floor, w.endNodeId);
    const push = (from: string, to: string, p: Point, q: Point) => {
      if (!out.has(from)) out.set(from, []);
      out.get(from)!.push({ to, wallId: w.id, angle: Math.atan2(q.y - p.y, q.x - p.x) });
    };
    push(w.startNodeId, w.endNodeId, a, b);
    push(w.endNodeId, w.startNodeId, b, a);
  }
  for (const list of out.values()) list.sort((x, y) => x.angle - y.angle);

  const used = new Set<string>();
  const faces: Face[] = [];
  const TAU = Math.PI * 2;
  for (const [from, list] of out) {
    for (const first of list) {
      const startKey = `${from}>${first.wallId}`;
      if (used.has(startKey)) continue;
      const nodeIds: string[] = [];
      const wallIds: string[] = [];
      let at = from;
      let edge = first;
      let ok = true;
      for (let guard = 0; guard < 10000; guard++) {
        const key = `${at}>${edge.wallId}`;
        if (used.has(key)) {
          ok = key === startKey;
          break;
        }
        used.add(key);
        nodeIds.push(at);
        wallIds.push(edge.wallId);
        // At the far end, turn to the next wall clockwise from the one we came in on.
        const here = out.get(edge.to)!;
        const back = edge.angle + Math.PI;
        let best = here[0];
        let bestTurn = Infinity;
        for (const cand of here) {
          if (cand.wallId === edge.wallId && here.length > 1) continue;
          const turn = (((cand.angle - back) % TAU) + TAU) % TAU || TAU;
          if (turn < bestTurn) {
            bestTurn = turn;
            best = cand;
          }
        }
        at = edge.to;
        edge = best;
      }
      if (!ok || wallIds.length < 3) continue;
      // Each wall bounds a face at most once from each side.
      const sides = new Map<string, number>();
      for (const id of wallIds) sides.set(id, (sides.get(id) ?? 0) + 1);
      if ([...sides.values()].some((count) => count > 2)) continue;
      const pts = nodeIds.map((id) => nodePoint(floor, id));
      let signed = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        signed += p.x * q.y - q.x * p.y;
      }
      if (Math.abs(signed) < 1e-6) continue;
      faces.push({ nodeIds, wallIds, signedArea: signed / 2 });
    }
  }
  return faces;
}

/**
 * Works the rooms out again from the wall layout, keeping each existing room's id and name on
 * the new room that shares the most walls with it (so a named room survives being reshaped,
 * split or merged).
 */
export function detectRooms(floor: Floor): Room[] {
  // Interior faces wind negatively in screen coordinates (y down); the outline of each
  // separate cluster of rooms winds the other way and is skipped.
  const faces = enclosedFaces(floor).filter((f) => f.signedArea < 0);

  const scored: { face: number; room: Room; score: number }[] = [];
  faces.forEach((face, i) => {
    const mine = new Set(face.wallIds);
    for (const room of floor.rooms) {
      const shared = room.wallIds.filter((id) => mine.has(id)).length;
      if (shared === 0) continue;
      scored.push({ face: i, room, score: shared / (mine.size + room.wallIds.length - shared) });
    }
  });
  scored.sort((a, b) => b.score - a.score);
  const claimed = new Map<number, Room>();
  const usedRooms = new Set<string>();
  for (const s of scored) {
    if (claimed.has(s.face) || usedRooms.has(s.room.id)) continue;
    claimed.set(s.face, s.room);
    usedRooms.add(s.room.id);
  }

  return faces.map((face, i) => {
    const prev = claimed.get(i);
    if (prev) return { ...prev, nodeIds: face.nodeIds, wallIds: face.wallIds };
    // A new room carved out of an old one keeps its floor (but not its name).
    const parent = scored.find((s) => s.face === i)?.room;
    return { id: nanoid(), nodeIds: face.nodeIds, wallIds: face.wallIds, floor: parent?.floor };
  });
}

/**
 * Joins corner `fromId` into `intoId` (or into a wall, which is split there first). Walls
 * that ran to the old corner now run to the new one, and rooms are worked out again, so
 * dropping a partition's loose end onto a wall divides the room.
 * Returns null if the two corners are the two ends of one wall (that would collapse it).
 */
export function joinCorner(
  floor: Floor,
  fromId: string,
  target: { nodeId: string } | { wallId: string; point: Point }
): Floor | null {
  let f = floor;
  let intoId: string;
  if ("nodeId" in target) {
    intoId = target.nodeId;
  } else {
    const split = splitWall(f, target.wallId, target.point);
    if (!split) return null;
    f = split.floor;
    intoId = split.nodeId;
  }
  if (fromId === intoId || !f.nodes[fromId] || !f.nodes[intoId]) return null;
  const linked = (w: Wall) =>
    (w.startNodeId === fromId && w.endNodeId === intoId) || (w.startNodeId === intoId && w.endNodeId === fromId);
  if (f.walls.some(linked)) return null;

  const swap = (id: string) => (id === fromId ? intoId : id);
  let walls = f.walls.map((w) =>
    w.startNodeId === fromId || w.endNodeId === fromId ? { ...w, startNodeId: swap(w.startNodeId), endNodeId: swap(w.endNodeId) } : w
  );
  // Two walls that now run between the same corners are one wall: keep the first.
  const seen = new Set<string>();
  const dropped = new Map<string, string>();
  walls = walls.filter((w) => {
    const key = [w.startNodeId, w.endNodeId].sort().join("|");
    if (seen.has(key)) {
      dropped.set(w.id, walls.find((k) => [k.startNodeId, k.endNodeId].sort().join("|") === key)!.id);
      return false;
    }
    seen.add(key);
    return true;
  });
  const openings = f.openings.filter((o) => !dropped.has(o.wallId));
  const nodes = { ...f.nodes };
  delete nodes[fromId];
  const rooms = f.rooms.map((r) => ({
    ...r,
    nodeIds: r.nodeIds.map(swap),
    wallIds: r.wallIds.map((id) => dropped.get(id) ?? id),
  }));

  const joined: Floor = { ...f, nodes, walls, openings, rooms };
  return { ...joined, rooms: detectRooms(joined) };
}

/** Closer than this (feet), two corners are the same corner and a corner is on a wall: half an inch. */
const WELD_FT = 1 / 24;

type Weld = { from: string; target: { nodeId: string } | { wallId: string; point: Point } };

/** Every place where walls touch without being joined: corners on the same spot, and corners on a wall. */
function looseJoints(floor: Floor): Weld[] {
  const degree = new Map<string, number>();
  const wallsAt = new Map<string, Wall[]>();
  for (const w of floor.walls) {
    for (const id of [w.startNodeId, w.endNodeId]) {
      degree.set(id, (degree.get(id) ?? 0) + 1);
      if (!wallsAt.has(id)) wallsAt.set(id, []);
      wallsAt.get(id)!.push(w);
    }
  }
  const ids = [...degree.keys()].filter((id) => floor.nodes[id]);
  const welds: Weld[] = [];

  // Two corners on the same spot: the one with fewer walls joins the other.
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (distance(nodePoint(floor, ids[i]), nodePoint(floor, ids[j])) >= WELD_FT) continue;
      const [from, into] = degree.get(ids[i])! <= degree.get(ids[j])! ? [ids[i], ids[j]] : [ids[j], ids[i]];
      welds.push({ from, target: { nodeId: into } });
    }
  }

  // A corner resting on the middle of a wall it isn't part of: split that wall there (a T).
  for (const id of ids) {
    const p = nodePoint(floor, id);
    for (const wall of floor.walls) {
      if (wall.startNodeId === id || wall.endNodeId === id) continue;
      const a = nodePoint(floor, wall.startNodeId);
      const b = nodePoint(floor, wall.endNodeId);
      const len = distance(a, b);
      const along = projectOntoSegment(p, a, b);
      if (along <= WELD_FT || along >= len - WELD_FT) continue;
      if (distance(pointAlongSegment(a, b, along), p) >= WELD_FT) continue;
      // A wall lying along this one (overlapping it) isn't a T; leave that alone.
      const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      const overlaps = wallsAt.get(id)!.some((w) => {
        const far = nodePoint(floor, w.startNodeId === id ? w.endNodeId : w.startNodeId);
        const l = distance(p, far) || 1;
        return Math.abs(((far.x - p.x) * dir.y - (far.y - p.y) * dir.x) / l) < COLLINEAR_EPSILON;
      });
      if (!overlaps) welds.push({ from: id, target: { wallId: wall.id, point: p } });
    }
  }
  return welds;
}

/**
 * Joins walls that touch but aren't connected: a corner dropped on another corner, or the end of
 * a partition resting on a wall. Moving walls or a selection can leave them that way, and the
 * room finder only follows real joints, so the rooms they enclose would go unnoticed.
 * Returns the same floor when nothing needed joining.
 */
export function weldFloor(floor: Floor): Floor {
  let f = floor;
  for (let guard = 0; guard < 500; guard++) {
    let joined: Floor | null = null;
    for (const weld of looseJoints(f)) {
      joined = joinCorner(f, weld.from, weld.target);
      if (joined) break;
    }
    if (!joined) return f;
    f = joined;
  }
  return f;
}

/**
 * Stretches (or shrinks) the plan along one axis: every corner past `cut` moves by `delta`,
 * like slicing the drawing and sliding one side over. Doors and windows past the cut move with
 * it, even on a wall that spans the cut. This is how editing a dimension changes the plan.
 */
export function stretchPlan(floor: Floor, axis: "x" | "y", cut: number, delta: number): Floor {
  const shift = (p: Point): Point => (p[axis] > cut ? { ...p, [axis]: p[axis] + delta } : p);
  const nodes: Floor["nodes"] = {};
  for (const [id, node] of Object.entries(floor.nodes)) nodes[id] = { id, point: shift(node.point) };

  const walls = new Map(floor.walls.map((w) => [w.id, w]));
  const openings = floor.openings.map((o): Opening => {
    const wall = walls.get(o.wallId);
    if (!wall) return o;
    const before = pointAlongSegment(nodePoint(floor, wall.startNodeId), nodePoint(floor, wall.endNodeId), o.offset);
    const start = nodes[wall.startNodeId].point;
    const end = nodes[wall.endNodeId].point;
    const offset = clampOpeningOffset(projectOntoSegment(shift(before), start, end), o.width, distance(start, end));
    return Math.abs(offset - o.offset) < 1e-9 ? o : { ...o, offset };
  });
  // Fixtures beyond the cut go with the walls they stand against.
  const fixtures = floor.fixtures.map((f) => (f.center[axis] > cut ? { ...f, center: shift(f.center) } : f));
  const counters = floor.counters.map((c) =>
    c.points.some((p) => p[axis] > cut) ? { ...c, points: c.points.map(shift) } : c
  );
  return { ...floor, nodes, openings, fixtures, counters };
}
