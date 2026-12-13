import type { DoorStyle, Floor, Opening, Point, Wall, WindowStyle } from "./types";
import { distance, pointAlongSegment, pointInPolygon, projectOntoSegment } from "./geometry";
import { DEFAULT_DOOR_WIDTH_IN, DEFAULT_WINDOW_WIDTH_IN } from "./catalog";
import { snapOpeningOffset, type OpeningGuides } from "./openingSnap";
import { wallEnds } from "./wallAxis";
import { isRoomLine } from "./wallTypes";

/** Keeps an opening wholly on its wall. */
export function clampOpeningOffset(offset: number, width: number, wallLength: number): number {
  const half = width / 2;
  if (width >= wallLength) return wallLength / 2;
  return Math.min(Math.max(offset, half), wallLength - half);
}

/**
 * Which side of its wall is outdoors at an opening (1 for the wall's +normal side, -1 for the
 * other): the side with no room, when exactly one side has one. Null when it can't tell (an
 * interior wall, or no rooms yet).
 */
export function outwardSide(floor: Floor, opening: Pick<Opening, "wallId" | "offset">): 1 | -1 | null {
  const wall = floor.walls.find((w) => w.id === opening.wallId);
  const start = wall && floor.nodes[wall.startNodeId]?.point;
  const end = wall && floor.nodes[wall.endNodeId]?.point;
  if (!wall || !start || !end) return null;
  const len = distance(start, end);
  if (len < 1e-9) return null;
  const at = pointAlongSegment(start, end, opening.offset);
  const n = { x: -(end.y - start.y) / len, y: (end.x - start.x) / len };
  const reach = wall.thickness / 2 + 0.25;
  const polys = floor.rooms.map((r) => r.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[]);
  const inRoom = (sign: number) => polys.some((poly) => pointInPolygon({ x: at.x + n.x * reach * sign, y: at.y + n.y * reach * sign }, poly));
  const plus = inRoom(1);
  const minus = inRoom(-1);
  if (plus === minus) return null;
  return plus ? -1 : 1;
}

type WallHit = { wall: Wall; start: Point; end: Point; along: number; dist: number };

/** The wall nearest a point, if one is within reach (its half-thickness plus `tolerance`). */
function nearestWallAt(floor: Floor, world: Point, tolerance: number): WallHit | null {
  let best: WallHit | null = null;
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue; // nothing built to hang a door or window in
    const [start, end] = wallEnds(floor, wall);
    if (!start || !end) continue;
    const along = projectOntoSegment(world, start, end);
    const dist = distance(world, pointAlongSegment(start, end, along));
    if (dist > wall.thickness / 2 + tolerance) continue;
    if (!best || dist < best.dist) best = { wall, start, end, along, dist };
  }
  return best;
}

/** Whether a point is over a door or window already in a wall (where a click picks that one). */
export function isOverOpening(floor: Floor, world: Point, tolerance: number): boolean {
  const best = nearestWallAt(floor, world, tolerance);
  if (!best) return false;
  return floor.openings.some((o) => o.wallId === best.wall.id && Math.abs(best.along - o.offset) < o.width / 2);
}

export type OpeningPlacement = {
  input: Omit<Opening, "id">;
  wall: Wall;
  wallStart: Point;
  wallEnd: Point;
  /** Why it can't go here, if it can't. */
  blocked: null | "overlap" | "too-short";
  /** Spacing it snapped to, and the clear distances either side. */
  guides: OpeningGuides;
};

/**
 * Where a new door or window would go for a cursor at `world`: on the nearest wall within reach,
 * centered under the cursor (kept on the wall), with a door swinging toward the cursor's side and
 * hinged on the jamb nearer a corner, so it opens back against the wall. A casement window swings
 * outdoors (or, where that's unclear, away from the cursor: you're standing inside pushing it out).
 *
 * Returns null when the cursor isn't over a wall, or is over an existing opening (where a click
 * selects that one instead).
 */
export function placeOpening(
  floor: Floor,
  kind: "door" | "window",
  world: Point,
  tolerance: number,
  /** Place exactly under the cursor, without snapping to even spacing. */
  free = false,
  /** What to place: its width in inches and its door or window style. Defaults to the standard ones. */
  preset: { widthIn?: number; style?: DoorStyle; windowStyle?: WindowStyle } = {}
): OpeningPlacement | null {
  const best = nearestWallAt(floor, world, tolerance);
  if (!best) return null;
  const { wall, start, end, along } = best;
  const onWall = floor.openings.filter((o) => o.wallId === wall.id);
  if (onWall.some((o) => Math.abs(along - o.offset) < o.width / 2)) return null;

  const wallLength = distance(start, end);
  const width = (preset.widthIn ?? (kind === "door" ? DEFAULT_DOOR_WIDTH_IN : DEFAULT_WINDOW_WIDTH_IN)) / 12;
  const snap = snapOpeningOffset(floor, wall.id, width, clampOpeningOffset(along, width, wallLength), { tolerance, free });
  const offset = clampOpeningOffset(snap.offset, width, wallLength);

  let input: Omit<Opening, "id"> = { wallId: wall.id, kind, offset, width };
  const normal = { x: -(end.y - start.y) / wallLength, y: (end.x - start.x) / wallLength };
  const cursorSide: 1 | -1 = (world.x - start.x) * normal.x + (world.y - start.y) * normal.y < 0 ? -1 : 1;
  const hingeAtEnd = offset > wallLength / 2;
  if (kind === "door") {
    input = { ...input, swing: cursorSide, hingeAtEnd, style: preset.style ?? "single" };
  } else {
    const windowStyle = preset.windowStyle ?? "double-hung";
    input = { ...input, windowStyle };
    if (windowStyle === "casement" || windowStyle === "bay") {
      const out = outwardSide(floor, { wallId: wall.id, offset }) ?? (-cursorSide as 1 | -1);
      input = { ...input, swing: out, hingeAtEnd };
    }
  }

  const tooShort = width > wallLength - wall.thickness;
  const overlaps = onWall.some((o) => Math.abs(o.offset - offset) < (o.width + width) / 2);

  return {
    input,
    wall,
    wallStart: start,
    wallEnd: end,
    blocked: tooShort ? "too-short" : overlaps ? "overlap" : null,
    guides: snap.guides,
  };
}
