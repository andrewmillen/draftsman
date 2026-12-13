import type { Floor, Point, Wall } from "./types";
import { wallBuild } from "./wallTypes";

/**
 * Walls are stored as lines between shared nodes, and a wall's body normally sits centered on
 * its line. Where a wall carries straight on from a thicker one, though (an exterior wall turns
 * a corner and a partition continues its line), a builder keeps one face flush: the side of the
 * run with no wall branching off it, where the two read as one surface from inside the room.
 * So the thinner wall's body sits a little to one side of its line. That sideways shift is
 * worked out here from the plan, never stored.
 */

const ZERO: Point = { x: 0, y: 0 };
/** Two wall ends this close to opposite carry straight on from each other (as wallOutlines has it). */
const STRAIGHT = -0.999;
const SAME_THICKNESS = 1e-6;

type WallEnd = { wall: Wall; /** Unit direction away from the node. */ dir: Point; /** A fence: a line, not a body with faces. */ fence: boolean };

/** Where a wall carries straight on from a thicker one. */
type Joint = {
  thin: string;
  thick: string;
  /** Unit vector toward the side the two keep flush; null to stay centered (walls branch off both sides, or neither). */
  side: Point | null;
  /** How far the thinner wall moves to get there: half the difference in thickness. */
  by: number;
};

const cache = new WeakMap<Floor, Map<string, Point>>();

/** How far each wall's body sits off the line between its nodes (feet). Walls on their line are left out. */
export function wallShifts(floor: Floor): Map<string, Point> {
  let shifts = cache.get(floor);
  if (!shifts) {
    shifts = computeShifts(floor);
    cache.set(floor, shifts);
  }
  return shifts;
}

export function wallShift(floor: Floor, wallId: string): Point {
  return wallShifts(floor).get(wallId) ?? ZERO;
}

/**
 * The ends of the middle line of a wall's body: its nodes, moved over by its shift. Use these
 * for anything about where the wall's faces are; the nodes themselves for how walls connect.
 */
export function wallEnds(floor: Floor, wall: Wall): [Point, Point] | [undefined, undefined] {
  const a = floor.nodes[wall.startNodeId]?.point;
  const b = floor.nodes[wall.endNodeId]?.point;
  if (!a || !b) return [undefined, undefined];
  const shift = wallShifts(floor).get(wall.id);
  if (!shift) return [a, b];
  return [
    { x: a.x + shift.x, y: a.y + shift.y },
    { x: b.x + shift.x, y: b.y + shift.y },
  ];
}

function computeShifts(floor: Floor): Map<string, Point> {
  const shifts = new Map<string, Point>();
  const first = floor.walls[0]?.thickness;
  if (floor.walls.every((w) => Math.abs(w.thickness - first) < SAME_THICKNESS)) return shifts;

  const endsByNode = new Map<string, WallEnd[]>();
  for (const wall of floor.walls) {
    const a = floor.nodes[wall.startNodeId]?.point;
    const b = floor.nodes[wall.endNodeId]?.point;
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    if (!endsByNode.has(wall.startNodeId)) endsByNode.set(wall.startNodeId, []);
    if (!endsByNode.has(wall.endNodeId)) endsByNode.set(wall.endNodeId, []);
    // Fences and room lines don't move the walls they meet.
    const fence = wallBuild(wall) === "fence" || wallBuild(wall) === "line";
    endsByNode.get(wall.startNodeId)!.push({ wall, dir, fence });
    endsByNode.get(wall.endNodeId)!.push({ wall, dir: { x: -dir.x, y: -dir.y }, fence });
  }

  // Walls of one thickness carrying straight on from each other make a run, and a run moves as
  // one: a partition split by a T-junction mustn't jog halfway along.
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.has(root)) root = parent.get(root)!;
    return root;
  };
  const joints: Joint[] = [];

  for (const ends of endsByNode.values()) {
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const p = ends[i];
        const q = ends[j];
        if (p.fence || q.fence || p.dir.x * q.dir.x + p.dir.y * q.dir.y > STRAIGHT) continue;
        const gap = p.wall.thickness - q.wall.thickness;
        if (Math.abs(gap) < SAME_THICKNESS) {
          const a = find(p.wall.id);
          const b = find(q.wall.id);
          if (a !== b) parent.set(a, b);
          continue;
        }
        const [thin, thick] = gap < 0 ? [p, q] : [q, p];
        // Which sides of the run the other walls here leave from.
        let left = false;
        let right = false;
        for (const other of ends) {
          if (other === p || other === q) continue;
          const cross = thin.dir.x * other.dir.y - thin.dir.y * other.dir.x;
          if (cross > 1e-3) left = true;
          else if (cross < -1e-3) right = true;
        }
        const normal = { x: -thin.dir.y, y: thin.dir.x }; // toward "left"
        joints.push({
          thin: thin.wall.id,
          thick: thick.wall.id,
          side: left === right ? null : left ? { x: -normal.x, y: -normal.y } : normal,
          by: Math.abs(gap) / 2,
        });
      }
    }
  }
  if (joints.length === 0) return shifts;

  const runs = new Map<string, { thickness: number; wallIds: string[]; joints: Joint[] }>();
  for (const wall of floor.walls) {
    const root = find(wall.id);
    if (!runs.has(root)) runs.set(root, { thickness: wall.thickness, wallIds: [], joints: [] });
    runs.get(root)!.wallIds.push(wall.id);
  }
  for (const joint of joints) runs.get(find(joint.thin))?.joints.push(joint);

  // Thickest first, so the wall a run lines up with has already found its own place.
  const ordered = [...runs.values()].filter((r) => r.joints.length > 0).sort((a, b) => b.thickness - a.thickness);
  for (const run of ordered) {
    // A run that's pulled two ways (a thicker wall at each end, flush on opposite sides) goes with the first.
    const joint = run.joints.find((j) => j.side) ?? run.joints[0];
    const base = shifts.get(joint.thick) ?? ZERO;
    let shift = joint.side ? { x: base.x + joint.side.x * joint.by, y: base.y + joint.side.y * joint.by } : base;
    const far = Math.hypot(shift.x, shift.y);
    if (far < 1e-9) continue;
    // A wall's line stays within its body (rooms are measured to these lines), so a thin wall
    // off a very thick one (a partition carrying on from a 12" concrete wall) comes up short of flush.
    const limit = run.thickness / 2;
    if (far > limit) shift = { x: (shift.x * limit) / far, y: (shift.y * limit) / far };
    for (const id of run.wallIds) shifts.set(id, shift);
  }
  return shifts;
}
