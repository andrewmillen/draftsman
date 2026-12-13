import type { Floor, Point, Room } from "./types";
import { pointInPolygon, polygonArea, simplifyPolygon } from "./geometry";
import { formatFeetInches } from "./units";

/** A wall drawn by hand can end up a hair out of square; within about 1/2" it still reads as square. */
const SQUARE_TOLERANCE_FT = 0.05;

export function roomPolygon(room: Room, floor: Floor): Point[] {
  return room.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[];
}

export type RoomMeasurements = {
  /** Clear interior width x depth, face of wall to face of wall. Only for rectangular rooms. */
  interior: { width: number; depth: number } | null;
  area: number;
};

/**
 * Measures a room the way it's labelled on a plan. Rooms are stored as loops of wall
 * centerlines, so for rectangles we subtract the wall thickness to get the clear interior size
 * (what you'd actually measure with a tape, and what fits furniture).
 */
export function measureRoom(room: Room, floor: Floor, outline = roomPolygon(room, floor)): RoomMeasurements {
  // A room that wraps round a closet or the like (reached by a wall walked in and back out)
  // isn't a plain rectangle, whatever its outside: its area is what's left round the closet.
  if (new Set(room.nodeIds).size !== room.nodeIds.length) return { interior: null, area: polygonArea(outline) };
  // Walls teeing in add corners along the sides; a rectangle is still a rectangle.
  const points = simplifyPolygon(outline);
  const isAxisRect =
    points.length === 4 &&
    points.every((p, i) => {
      const q = points[(i + 1) % 4];
      return Math.abs(p.x - q.x) < SQUARE_TOLERANCE_FT || Math.abs(p.y - q.y) < SQUARE_TOLERANCE_FT;
    });

  if (!isAxisRect) return { interior: null, area: polygonArea(points) };

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Half of each side's wall comes off: sides can differ (an outside wall, a partition, a room
  // line with no thickness at all).
  const side = (axis: "x" | "y", at: number) => {
    let half = 0;
    room.wallIds.forEach((id, i) => {
      const a = floor.nodes[room.nodeIds[i]]?.point;
      const b = floor.nodes[room.nodeIds[(i + 1) % room.nodeIds.length]]?.point;
      if (!a || !b || Math.abs(a[axis] - at) > SQUARE_TOLERANCE_FT || Math.abs(b[axis] - at) > SQUARE_TOLERANCE_FT) return;
      half = Math.max(half, (floor.walls.find((w) => w.id === id)?.thickness ?? 0) / 2);
    });
    return half;
  };
  const width = Math.max(0, maxX - minX - side("x", minX) - side("x", maxX));
  const depth = Math.max(0, maxY - minY - side("y", minY) - side("y", maxY));
  return { interior: { width, depth }, area: width * depth };
}

/** The innermost room containing a point (rooms can sit inside other loops). */
export function roomAt(floor: Floor, point: Point): Room | null {
  let best: { room: Room; area: number } | null = null;
  for (const room of floor.rooms) {
    const poly = roomPolygon(room, floor);
    if (poly.length < 3 || !pointInPolygon(point, poly)) continue;
    const area = polygonArea(poly);
    if (!best || area < best.area) best = { room, area };
  }
  return best?.room ?? null;
}

type RoomPreset = {
  name: string;
  /** A rule of thumb worth knowing when laying this room out. */
  tip: string;
  /** Building code applies the 70 sq ft / 7' minimum to rooms you live in (IRC R304, R305). */
  habitable?: boolean;
};

/** Common rooms, in roughly the order you'd lay out a house, each with something worth knowing. */
export const ROOM_PRESETS: RoomPreset[] = [
  { name: "Living", habitable: true, tip: "12' x 16' or more seats a sofa and two chairs. Leave about 3' for walkways around furniture." },
  { name: "Kitchen", tip: "Keep the sink, range and fridge within 4' to 9' of each other. Aisles want 42\", or 48\" if two people cook." },
  { name: "Dining", habitable: true, tip: "Allow 3' from the table's edge to the wall so chairs can pull out. A six-seat table needs about 11' x 12'." },
  { name: "Bedroom", habitable: true, tip: "10' x 12' fits a queen bed with nightstands. Code requires an egress window, big enough to climb out of in a fire." },
  { name: "Primary", habitable: true, tip: "12' x 14' or more fits a king with 3' to walk around it. Put the bath and closet beside it, not across a hall." },
  { name: "Bath", tip: "5' x 8' is the classic full bath: tub, toilet and sink in a row. A toilet needs 15\" from its center to a wall, and 21\" clear in front." },
  { name: "Powder", tip: "A half bath (toilet and sink) fits in about 4' x 5'. Put it near the entry and living spaces, so guests don't pass the bedrooms." },
  { name: "Closet", tip: "Hanging clothes need 2' of depth. A walk-in needs about 7' across to hang on both sides with a 3' aisle." },
  { name: "Laundry", tip: "A side-by-side washer and dryer need about 5'-6\" of width and 3'-6\" clear in front to load them." },
  { name: "Office", habitable: true, tip: "8' x 10' fits a desk with room to push the chair back. Put the window beside the desk, not behind the screen, to avoid glare." },
  { name: "Entry", tip: "Give the front door a clear 5' x 5' landing inside, with a closet or hooks within reach." },
  { name: "Hall", tip: "Code requires halls at least 3' wide. 3'-6\" to 4' feels generous and lets furniture through." },
  { name: "Mudroom", tip: "A bench, hooks and a 2' deep cubby wall fit in 6' x 8'. Put it between the garage and the kitchen." },
  { name: "Pantry", tip: "A walk-in pantry needs about 5' x 5': 12\" to 16\" deep shelves on two sides and a 3' aisle." },
  { name: "Garage", tip: "One car needs about 12' x 22'; two need 20' x 22' at the least, and 24' x 24' for storage and opening doors." },
];

export function presetFor(name: string | undefined): RoomPreset | undefined {
  if (!name) return undefined;
  const n = name.trim().toLowerCase();
  return ROOM_PRESETS.find((p) => p.name.toLowerCase() === n || (p.name === "Primary" && n.startsWith("primary")));
}

/** Code minimums (IRC R304.1, R304.2) for rooms people live in: 70 sq ft, and 7' in every direction. */
const MIN_HABITABLE_AREA = 70;
const MIN_HABITABLE_SIDE = 7;

/** A plain-language problem with the room as drawn, if there is one. */
export function roomWarning(name: string | undefined, m: RoomMeasurements): string | null {
  if (!presetFor(name)?.habitable) return null;
  const short = m.interior ? Math.min(m.interior.width, m.interior.depth) : null;
  if (m.area < MIN_HABITABLE_AREA) {
    return `Building code needs at least ${MIN_HABITABLE_AREA} sq ft for a room you live in. This one is ${Math.round(m.area)}.`;
  }
  if (short !== null && short < MIN_HABITABLE_SIDE) {
    return `Building code needs a room you live in to be at least 7' across in every direction. This one is ${formatFeetInches(short)} at its narrowest.`;
  }
  return null;
}
