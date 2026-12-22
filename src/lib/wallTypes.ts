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

/** What a wall or interior wall can be built of. */
export type WallMaterial = "framed" | "concrete" | "brick" | "stone";
export const WALL_MATERIALS: WallMaterial[] = ["framed", "concrete", "brick", "stone"];

/**
 * What the Wall tool draws, and what a selected wall can be switched to. A wall is exterior or
 * interior as the rooms around it have it; an interior wall stays interior wherever it is, so
 * rooms can be laid out before the outside of the house is drawn.
 */
export type WallKind = "wall" | "interior" | "half" | "line" | "fence";
export const WALL_KINDS: WallKind[] = ["wall", "interior", "half", "line", "fence"];
export const WALL_KIND_NAMES: Record<WallKind, string> = {
  wall: "Wall",
  interior: "Interior wall",
  half: "Half wall",
  line: "Room line",
  fence: "Fence",
};

/** An outside wall is never thinner than this (inches): no single wythe of brick, no 2x4 framing. */
export const MIN_EXTERIOR_IN = 6;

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
    description: 'Wood studs and drywall: 2x6 (6 1/2") outside; 2x4 (4 1/2") inside, or 2x6 where it carries plumbing.',
    thicknessesIn: [4.5, 6.5],
    defaultIn: 6.5,
  },
  concrete: {
    label: "Concrete",
    name: "Concrete wall",
    description: "For foundation, basement and retaining walls. 8\" is usual for a basement; go thicker where it holds back more earth.",
    thicknessesIn: [6, 8, 10, 12],
    defaultIn: 8,
  },
  brick: {
    label: "Brick",
    name: "Brick wall",
    description:
      "One wythe (a single brick's width) is 4\", two are 8\", three 12\"; an old solid-brick house is usually 8\" or more. Concrete block comes in the same sizes.",
    thicknessesIn: [4, 8, 12],
    defaultIn: 8,
  },
  stone: {
    label: "Stone",
    name: "Stone wall",
    description:
      "16\" to 24\" is usual in an old cottage, 12\" for a garden or veneer wall.",
    thicknessesIn: [12, 16, 18, 24],
    defaultIn: 18,
  },
  half: {
    label: "Half wall",
    name: "Half wall",
    description: "A pony wall, about 42\" high: at a stair, or between a kitchen and the room beside it.",
    thicknessesIn: [4.5],
    defaultIn: 4.5,
  },
  fence: {
    label: "Fence",
    name: "Fence",
    description: "Goes round a yard or a patio. It never makes a room.",
    thicknessesIn: [4],
    defaultIn: 4,
  },
  line: {
    label: "Room line",
    name: "Room line",
    description:
      "Splits an open space into rooms, like a kitchen, dining room and living room that run together.",
    thicknessesIn: [0],
    defaultIn: 0,
  },
};

/** Builds renamed since plans were saved with them: masonry is brick now. */
export const LEGACY_BUILDS: Record<string, WallBuild> = { masonry: "brick" };

/** A room line: bounds rooms, but nothing's built there, so it has no faces, doors or windows. */
export function isRoomLine(wall: Pick<Wall, "build">): boolean {
  return wall.build === "line";
}

/** Whether a wall is a wall, an interior wall, a half wall, a room line or a fence. */
export function wallKind(wall: Pick<Wall, "build" | "type" | "typeLocked">): WallKind {
  const build = wallBuild(wall);
  if (build === "half" || build === "line" || build === "fence") return build;
  return wall.typeLocked && wall.type === "interior" ? "interior" : "wall";
}

/** What a wall or interior wall is built of (framed, for the rest). */
export function wallMaterial(wall: Pick<Wall, "build">): WallMaterial {
  const build = wallBuild(wall);
  return (WALL_MATERIALS as string[]).includes(build) ? (build as WallMaterial) : "framed";
}

/** The thicknesses (inches) a build comes in, outside or in: outside walls are 6" at least. */
export function thicknessOptionsIn(build: WallBuild, type: WallType): number[] {
  if (build === "framed") return type === "exterior" ? [6.5] : [4.5, 6.5];
  const all = WALL_BUILDS[build].thicknessesIn;
  if (type === "interior" || !(WALL_MATERIALS as string[]).includes(build)) return all;
  return all.filter((t) => t >= MIN_EXTERIOR_IN);
}

/** A build's usual thickness (inches), outside or in. */
export function defaultThicknessIn(build: WallBuild, type: WallType): number {
  if (build === "framed") return WALL_TYPES[type].thickness * 12;
  const options = thicknessOptionsIn(build, type);
  const usual = WALL_BUILDS[build].defaultIn;
  return options.includes(usual) ? usual : (options.find((t) => t >= usual) ?? options[options.length - 1]);
}

/** A thickness in words: "2x4" for framing, else inches. */
export function thicknessName(build: WallBuild, inches: number): string {
  if (build === "framed") return inches < 5 ? "2x4" : "2x6";
  return `${Math.round(inches * 2) / 2}"`;
}

/** What a wall is built of. */
export function wallBuild(wall: Pick<Wall, "build">): WallBuild {
  if (!wall.build) return "framed";
  if (wall.build in WALL_BUILDS) return wall.build;
  return LEGACY_BUILDS[wall.build] ?? "framed";
}

/**
 * The thickness a wall should have as `type`, having been `was` (undefined for a new wall). An
 * automatic framed wall is 2x6 outside and 2x4 in, switching as it turns; otherwise it keeps its
 * thickness if that's one its build comes in as `type`, else takes the next one up (an outside
 * wall made thicker, not thinner).
 */
export function wallThickness(
  wall: Pick<Wall, "build" | "thickness" | "type" | "typeLocked">,
  type: WallType,
  was?: WallType
): number {
  const build = wallBuild(wall);
  if (build === "framed" && wallKind(wall) === "wall" && was !== type) return WALL_TYPES[type].thickness;
  const options = thicknessOptionsIn(build, type).map((t) => t / 12);
  if (options.some((t) => Math.abs(t - wall.thickness) < 1e-6)) return wall.thickness;
  return options.find((t) => t > wall.thickness) ?? options[options.length - 1];
}

/** A wall's type and build in a few words: "Exterior 2x6", "Interior brick 4\"". */
export function wallLabel(wall: Pick<Wall, "build" | "thickness" | "type">): string {
  const build = wallBuild(wall);
  if (build === "half" || build === "fence" || build === "line") return WALL_BUILDS[build].name;
  const where = wall.type === "interior" ? "Interior" : "Exterior";
  const size = thicknessName(build, wall.thickness * 12);
  return build === "framed" ? `${where} ${size}` : `${where} ${WALL_BUILDS[build].label.toLowerCase()} ${size}`;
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

/** Sets every wall's type and thickness from its surroundings, except interior walls, which stay interior. */
export function classifyWalls(floor: Floor): Floor {
  const roomPolygons = floor.rooms.map((r) => r.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[]);
  let changed = false;
  const walls = floor.walls.map((wall) => {
    const type = wallKind(wall) === "interior" ? "interior" : classifyWall(wall, floor, roomPolygons);
    const thickness = wallThickness(wall, type, wall.type);
    if (wall.type === type && wall.thickness === thickness) return wall;
    changed = true;
    return { ...wall, type, thickness };
  });
  return changed ? { ...floor, walls } : floor;
}

/** A change to walls from a menu or a shortcut: to another kind, material or thickness (inches). */
export type WallPick = { kind?: WallKind; material?: WallMaterial; thicknessIn?: number };

/**
 * A wall as picked. A new material comes at its usual thickness unless one's given; framing
 * switched between wall and interior wall goes to that one's usual. Its type and thickness are
 * settled by classifyWalls after.
 */
export function restyleWall(wall: Wall, pick: WallPick): Wall {
  const was = wallKind(wall);
  const kind = pick.kind ?? was;
  const { build: _build, typeLocked: _locked, ...rest } = wall;
  void _build;
  void _locked;
  if (kind === "half" || kind === "line" || kind === "fence") {
    return { ...rest, build: kind, thickness: WALL_BUILDS[kind].defaultIn / 12 };
  }
  const material = pick.material ?? wallMaterial(wall);
  const role: WallType = kind === "interior" ? "interior" : (wall.type ?? "exterior");
  const keeps = (was === "wall" || was === "interior") && material === wallMaterial(wall) && !(material === "framed" && kind !== was);
  const thicknessIn = pick.thicknessIn ?? (keeps ? wall.thickness * 12 : defaultThicknessIn(material, role));
  return {
    ...rest,
    ...(material === "framed" ? {} : { build: material }),
    ...(kind === "interior" ? { type: "interior" as const, typeLocked: true } : {}),
    thickness: thicknessIn / 12,
  };
}

/** Every material and thickness a wall or interior wall comes in, as `type`: what Tab steps through. */
export function buildRing(type: WallType): { material: WallMaterial; thicknessIn: number }[] {
  return WALL_MATERIALS.flatMap((material) => thicknessOptionsIn(material, type).map((thicknessIn) => ({ material, thicknessIn })));
}
