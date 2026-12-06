import type { Floor, Point, Wall, WallType } from "./types";
import { distance, pointInPolygon } from "./geometry";

/**
 * Wall types, as built. Thicknesses are framing plus finishes, the way residential plans are
 * drawn: siding isn't included.
 */
export const WALL_TYPES: Record<WallType, { label: string; thickness: number; build: string }> = {
  exterior: {
    label: "Exterior",
    thickness: 6.5 / 12,
    build: '2x6 studs with sheathing and drywall: 6 1/2". The deeper cavity holds more insulation.',
  },
  interior: {
    label: "Interior",
    thickness: 4.5 / 12,
    build: '2x4 studs with drywall both sides: 4 1/2". Use 2x6 where a wall carries plumbing.',
  },
};

/** How far past a wall's face to look for a room on each side. */
const PROBE_FT = 0.25;

/**
 * A wall is interior when there's a room on both sides of it, and exterior otherwise (including
 * walls not yet closed into a room: the first walls you draw are usually the outside of the house).
 */
export function classifyWall(wall: Wall, floor: Floor, roomPolygons: Point[][]): WallType {
  const a = floor.nodes[wall.startNodeId]?.point;
  const b = floor.nodes[wall.endNodeId]?.point;
  if (!a || !b) return "exterior";
  const len = distance(a, b) || 1;
  const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const reach = wall.thickness / 2 + PROBE_FT;
  const inside = (sign: number) =>
    roomPolygons.some((poly) => pointInPolygon({ x: mid.x + n.x * reach * sign, y: mid.y + n.y * reach * sign }, poly));
  return inside(1) && inside(-1) ? "interior" : "exterior";
}

/** Sets every wall's type and thickness from its surroundings, except walls typed by hand. */
export function classifyWalls(floor: Floor): Floor {
  const roomPolygons = floor.rooms.map((r) => r.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[]);
  let changed = false;
  const walls = floor.walls.map((wall) => {
    if (wall.typeLocked && wall.type) {
      const thickness = WALL_TYPES[wall.type].thickness;
      if (wall.thickness === thickness) return wall;
      changed = true;
      return { ...wall, thickness };
    }
    const type = classifyWall(wall, floor, roomPolygons);
    const thickness = WALL_TYPES[type].thickness;
    if (wall.type === type && wall.thickness === thickness) return wall;
    changed = true;
    return { ...wall, type, thickness };
  });
  return changed ? { ...floor, walls } : floor;
}
