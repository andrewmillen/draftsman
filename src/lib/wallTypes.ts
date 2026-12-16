import type { Floor, Point, Wall, WallBuild, WallType } from "./types";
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

/**
 * What a wall can be built of. Framed walls are exterior or interior (worked out from the rooms
 * around them) and that sets their thickness; the others come in their own thicknesses.
 */
export const WALL_BUILDS: Record<
  WallBuild,
  { label: string; name: string; description: string; thicknessesIn: number[]; defaultIn: number }
> = {
  framed: {
    label: "Framed",
    name: "Wall",
    description: 'Wood studs and drywall: 2x6 outside (6 1/2"), 2x4 inside (4 1/2"), worked out from the rooms around it.',
    thicknessesIn: [6.5, 4.5],
    defaultIn: 6.5,
  },
  concrete: {
    label: "Concrete",
    name: "Concrete wall",
    description: "Poured concrete: foundation, basement and retaining walls. 8\" is usual for a basement; go thicker where it holds back more earth.",
    thicknessesIn: [6, 8, 10, 12],
    defaultIn: 8,
  },
  brick: {
    label: "Brick",
    name: "Brick wall",
    description:
      "Solid brick, drawn hatched as brick is in section. One wythe (a single brick's width) is 4\", two are 8\", three 12\"; an old solid-brick house is usually 8\" or more. Concrete block comes in the same sizes.",
    thicknessesIn: [4, 8, 12],
    defaultIn: 8,
  },
  stone: {
    label: "Stone",
    name: "Stone wall",
    description:
      "Rubble stone laid in mortar, drawn as its stones. Thick, because it holds itself up: 16\" to 24\" in an old cottage, 12\" for a garden or veneer wall.",
    thicknessesIn: [12, 16, 18, 24],
    defaultIn: 18,
  },
  half: {
    label: "Half wall",
    name: "Half wall",
    description: "A pony wall, about 42\" high: at a stair, or between a kitchen and the room beside it. It stops below where a plan is cut, so it's drawn light and open.",
    thicknessesIn: [4.5],
    defaultIn: 4.5,
  },
  fence: {
    label: "Fence",
    name: "Fence",
    description: "Boards on 4x4 posts, round a yard or a patio. Drawn as a line with its posts; it never makes a room.",
    thicknessesIn: [4],
    defaultIn: 4,
  },
  line: {
    label: "Room line",
    name: "Room line",
    description:
      "No wall at all: it splits an open space into rooms, like a kitchen, dining room and living room that run together. Drawn dashed; you walk straight across it.",
    thicknessesIn: [0],
    defaultIn: 0,
  },
};

export const WALL_BUILD_ORDER: WallBuild[] = ["framed", "concrete", "brick", "stone", "half", "line", "fence"];

/** Builds renamed since plans were saved with them: masonry is brick now. */
export const LEGACY_BUILDS: Record<string, WallBuild> = { masonry: "brick" };

/** A room line: bounds rooms, but nothing's built there, so it has no faces, doors or windows. */
export function isRoomLine(wall: Pick<Wall, "build">): boolean {
  return wall.build === "line";
}

/** What a wall is built of. */
export function wallBuild(wall: Pick<Wall, "build">): WallBuild {
  if (!wall.build) return "framed";
  if (wall.build in WALL_BUILDS) return wall.build;
  return LEGACY_BUILDS[wall.build] ?? "framed";
}

/**
 * The thickness a wall should have: a framed wall's from its type; any other's as it is, if
 * that's one its build comes in, else its build's usual one.
 */
export function wallThickness(wall: Pick<Wall, "build" | "thickness">, type: WallType): number {
  const build = wallBuild(wall);
  if (build === "framed") return WALL_TYPES[type].thickness;
  const options = WALL_BUILDS[build].thicknessesIn;
  return options.some((t) => Math.abs(t / 12 - wall.thickness) < 1e-6) ? wall.thickness : WALL_BUILDS[build].defaultIn / 12;
}

/** A wall's type and build in a few words: "Exterior 2x6", "Concrete 8\"". */
export function wallLabel(wall: Pick<Wall, "build" | "thickness" | "type">): string {
  const build = wallBuild(wall);
  if (build === "framed") return wall.type === "interior" ? "Interior 2x4" : "Exterior 2x6";
  if (build === "half" || build === "fence" || build === "line") return WALL_BUILDS[build].name;
  return `${WALL_BUILDS[build].label} ${Math.round(wall.thickness * 12 * 2) / 2}"`;
}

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
      const thickness = wallThickness(wall, wall.type);
      if (wall.thickness === thickness) return wall;
      changed = true;
      return { ...wall, thickness };
    }
    const type = classifyWall(wall, floor, roomPolygons);
    const thickness = wallThickness(wall, type);
    if (wall.type === type && wall.thickness === thickness) return wall;
    changed = true;
    return { ...wall, type, thickness };
  });
  return changed ? { ...floor, walls } : floor;
}
