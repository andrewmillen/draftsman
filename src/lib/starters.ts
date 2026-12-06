import { nanoid } from "nanoid";
import type { Floor, Point } from "./types";
import { placeWall } from "./planOps";
import { WALL_TYPES, classifyWalls } from "./wallTypes";
import { outwardSide } from "./openingPlacement";
import { blankPlan, DEFAULT_WALL_THICKNESS, type PersistedPlan } from "./store";

/**
 * Starting points for a new plan: the outside walls of a few common house shapes, with a 3'-0"
 * front door, so you can get straight to laying out rooms. Sizes are in feet.
 */
export type Starter = {
  id: string;
  name: string;
  /** Overall size, for the card. */
  size: string;
  build: () => PersistedPlan;
};

/**
 * Moves the corners of a square-cornered outline in by `d`. Walls are drawn on their center
 * lines, so a shell measured to its outside faces sits half a wall in from them.
 */
function inset(outline: Point[], d: number): Point[] {
  let twiceArea = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    twiceArea += p.x * q.y - q.x * p.y;
  });
  const turn = Math.sign(twiceArea);
  // The inward normal of the edge from p to q.
  const inward = (p: Point, q: Point) => {
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (-(q.y - p.y) / len) * turn, y: ((q.x - p.x) / len) * turn };
  };
  return outline.map((p, i) => {
    const prev = outline[(i - 1 + outline.length) % outline.length];
    const next = outline[(i + 1) % outline.length];
    const a = inward(prev, p);
    const b = inward(p, next);
    return { x: p.x + (a.x + b.x) * d, y: p.y + (a.y + b.y) * d };
  });
}

/** Walls around `outside` (outside corners in order), plus a front door centered on wall `doorWall`. */
function shell(outside: Point[], doorWall: number): PersistedPlan {
  const outline = inset(outside, WALL_TYPES.exterior.thickness / 2);
  const plan = blankPlan();
  let floor: Floor = plan.floors[0];
  let first: string | null = null;
  let prev: string | null = null;
  const wallIds: string[] = [];
  outline.forEach((p, i) => {
    const next = outline[(i + 1) % outline.length];
    const start = { point: p, nodeId: prev, wallId: null };
    const end = { point: next, nodeId: i === outline.length - 1 ? first : null, wallId: null };
    const placed = placeWall(floor, start, end, DEFAULT_WALL_THICKNESS);
    if (!placed) return;
    floor = placed.floor;
    const wall = floor.walls[floor.walls.length - 1];
    wallIds.push(wall.id);
    if (!first) first = wall.startNodeId;
    prev = placed.endNodeId;
  });
  floor = classifyWalls(floor);

  const wallId = wallIds[doorWall];
  const wall = floor.walls.find((w) => w.id === wallId);
  if (wall) {
    const a = floor.nodes[wall.startNodeId].point;
    const b = floor.nodes[wall.endNodeId].point;
    const offset = Math.hypot(b.x - a.x, b.y - a.y) / 2;
    // Front doors swing in.
    const out = outwardSide(floor, { wallId, offset }) ?? 1;
    floor = {
      ...floor,
      openings: [{ id: nanoid(), wallId, kind: "door", style: "single", offset, width: 3, swing: out === 1 ? -1 : 1, hingeAtEnd: false }],
    };
  }

  // No saved view: the editor frames the shell when it opens.
  const result: Partial<PersistedPlan> = { ...plan, floors: [floor] };
  delete result.zoom;
  delete result.pan;
  return result as PersistedPlan;
}

export const STARTERS: Starter[] = [
  {
    id: "rectangle",
    name: "Rectangle",
    size: "40' × 28'",
    build: () =>
      shell(
        [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 28 },
          { x: 0, y: 28 },
        ],
        2
      ),
  },
  {
    id: "l-shape",
    name: "L-shape",
    size: "48' × 36'",
    build: () =>
      shell(
        [
          { x: 0, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 14 },
          { x: 48, y: 14 },
          { x: 48, y: 36 },
          { x: 0, y: 36 },
        ],
        4
      ),
  },
  {
    id: "courtyard",
    name: "Courtyard",
    size: "52' × 40'",
    build: () =>
      shell(
        [
          { x: 0, y: 0 },
          { x: 16, y: 0 },
          { x: 16, y: 18 },
          { x: 36, y: 18 },
          { x: 36, y: 0 },
          { x: 52, y: 0 },
          { x: 52, y: 40 },
          { x: 0, y: 40 },
        ],
        6
      ),
  },
];
