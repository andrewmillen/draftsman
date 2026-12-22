import type { Counter, Fixture, Floor, Opening, Point, Room, Wall } from "./types";
import type { FixturePatch, OpeningPatch } from "./store";
import { distance, wallPolygon, convexOverlap } from "./geometry";
import { doorWidthOptions, isPair, swings, windowWidthOptions } from "./catalog";
import { bayMiter } from "./bay";
import { clearSpan } from "./openingSnap";
import { measureRoom, presetFor, roomAt, roomPolygon, roomWarning } from "./rooms";
import { formatFeetInches } from "./units";
import {
  HEARTH_FRONT_IN,
  HEARTH_SIDE_IN,
  STOVE_PAD_FRONT_IN,
  TOILET_FRONT_CLEARANCE_IN,
  TOILET_SIDE_CLEARANCE_IN,
  fixtureAxes,
  fixtureCorners,
  fixtureHearth,
  fixtureName,
  fixtureNoun,
  fixtureOutline,
  fixturePieces,
  isPlant,
  lLeg,
  fixturePoint,
  fixtureType,
  setInto,
  stairOnPlan,
  stoneBehind,
} from "./fixtures";
import { LANDING_FT, isStair } from "./stairs";
import { counterOutline, counterPieces, standsOnFloor } from "./counters";
import { wallEnds } from "./wallAxis";
import { classifyWall, isRoomLine, wallKind, type WallPick } from "./wallTypes";

/** Clear floor all round a kitchen island (NKBA: 42" for one cook, 48" for two). */
const ISLAND_AISLE_IN = 42;
/** How far a dishwasher's edge may be from the sink's (NKBA). */
const DISHWASHER_SINK_IN = 36;

/**
 * Plan checks: things in the drawing worth fixing, each explained in plain language, with a
 * one-click fix where there's an obvious one. This is the one source for every place problems
 * are shown (the issues list, the clouds on the drawing, and each door's or room's own menu), so
 * they always agree.
 *
 * - "error": it won't work as drawn (a door that can't open, an opening that runs into a corner).
 * - "warning": it works, but there's a better way, mostly per the residential building code.
 */

export type IssueSeverity = "error" | "warning";

export type FixStep =
  | { type: "flip"; openingId: string; part: "hinge" | "swing" }
  | { type: "update"; openingId: string; patch: OpeningPatch }
  | { type: "move"; nodeId: string; point: Point }
  | { type: "fixture"; fixtureId: string; patch: FixturePatch }
  | { type: "walls"; wallIds: string[]; pick: WallPick };

export type IssueFix = { label: string; steps: FixStep[] };

export type Issue = {
  /** Stable for the same problem with the same things, so it can be ignored and stay ignored. */
  id: string;
  severity: IssueSeverity;
  title: string;
  detail: string;
  targets: { openings?: string[]; walls?: string[]; rooms?: string[]; fixtures?: string[]; counters?: string[] };
  /** Plan points the problem covers: what the cloud is drawn around and "Show me" zooms to. */
  area: Point[];
  fix?: IssueFix;
};

/** Clear wall needed beside a door or window for its framing and trim. */
export const MIN_EDGE_CLEARANCE = 3 / 12;
/** Code minimum hall width (IRC R311.6). */
const MIN_HALL_WIDTH = 3;
/** The usual minimum for a home's main entry door. */
const ENTRY_DOOR_WIDTH = 3;

const EPS = 1e-6;

// ---------------------------------------------------------------------------------------------
// Geometry helpers

type OpeningGeo = {
  opening: Opening;
  wall: Wall;
  start: Point;
  end: Point;
  length: number;
  dir: Point;
  normal: Point;
  half: number;
  gapStart: Point;
  gapEnd: Point;
};

function openingGeo(floor: Floor, opening: Opening): OpeningGeo | null {
  const wall = floor.walls.find((w) => w.id === opening.wallId);
  const [start, end] = wall ? wallEnds(floor, wall) : [];
  if (!wall || !start || !end) return null;
  const length = distance(start, end);
  if (length < EPS) return null;
  const dir = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
  const at = (t: number) => ({ x: start.x + dir.x * t, y: start.y + dir.y * t });
  return {
    opening,
    wall,
    start,
    end,
    length,
    dir,
    normal: { x: -dir.y, y: dir.x },
    half: wall.thickness / 2,
    gapStart: at(opening.offset - opening.width / 2),
    gapEnd: at(opening.offset + opening.width / 2),
  };
}

/**
 * The floor area each leaf (or casement sash) sweeps through as it opens, as quarter-circle
 * polygons. Pulled in a hair from the wall face and the jamb, so a door that merely touches a
 * wall at rest doesn't count as hitting it.
 */
function swingSectors(g: OpeningGeo, flip: { hinge?: boolean; swing?: boolean } = {}): Point[][] {
  const o = g.opening;
  const opens = o.kind === "door" ? swings(o.style) : o.windowStyle === "casement";
  if (!opens) return [];
  const side = ((o.swing ?? 1) * (flip.swing ? -1 : 1)) as 1 | -1;
  const hingeAtEnd = flip.hinge ? !o.hingeAtEnd : Boolean(o.hingeAtEnd);
  const leaves: { hinge: Point; toward: 1 | -1; length: number }[] = isPair(o)
    ? [
        { hinge: g.gapStart, toward: 1, length: o.width / 2 },
        { hinge: g.gapEnd, toward: -1, length: o.width / 2 },
      ]
    : [{ hinge: hingeAtEnd ? g.gapEnd : g.gapStart, toward: hingeAtEnd ? -1 : 1, length: o.width }];
  const inset = 1 / 24;
  return leaves.map((leaf) => {
    const out = { x: g.normal.x * side, y: g.normal.y * side };
    const along = { x: g.dir.x * leaf.toward, y: g.dir.y * leaf.toward };
    const c = {
      x: leaf.hinge.x + along.x * inset + out.x * (g.half + inset),
      y: leaf.hinge.y + along.y * inset + out.y * (g.half + inset),
    };
    // A bifold leaf folds in half: it sweeps out only as far as one panel.
    const reach = o.kind === "door" && o.style === "bifold" ? leaf.length / 2 : leaf.length;
    const r = Math.max(0.05, reach - 2 * inset);
    const points = [c];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * (Math.PI / 2);
      points.push({
        x: c.x + (along.x * Math.cos(t) + out.x * Math.sin(t)) * r,
        y: c.y + (along.y * Math.cos(t) + out.y * Math.sin(t)) * r,
      });
    }
    return points;
  });
}

/** A wall's footprint, or null for a room line, which has none: nothing can bump into it. */
function wallPoly(floor: Floor, wall: Wall): Point[] | null {
  if (isRoomLine(wall)) return null;
  const [a, b] = wallEnds(floor, wall);
  if (!a || !b || distance(a, b) < EPS) return null;
  return wallPolygon(a, b, wall.thickness);
}

const kindName = (o: Opening) =>
  o.kind === "window"
    ? o.windowStyle === "casement"
      ? "casement window"
      : o.windowStyle === "bay"
        ? "bay window"
        : "window"
    : o.style === "opening"
      ? "cased opening"
      : o.style === "pocket"
        ? "pocket door"
        : o.style === "slider"
          ? "sliding door"
          : o.style === "garage"
            ? "garage door"
          : o.style === "bifold"
            ? "bifold door"
            : "door";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const roomLabel = (room: Room) => (room.name?.trim() ? room.name.trim() : "this room");
const issueId = (kind: string, ids: string[]) => `${kind}:${[...ids].sort().join(",")}`;

// ---------------------------------------------------------------------------------------------
// Checks

/** Doors (and casements) that swing into a wall, or into each other. */
function swingChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  const issues: Issue[] = [];
  const walls = floor.walls.map((w) => ({ wall: w, poly: wallPoly(floor, w) })).filter((w) => w.poly) as {
    wall: Wall;
    poly: Point[];
  }[];
  const hitsWall = (g: OpeningGeo, sectors: Point[][]) =>
    walls.filter((w) => w.wall.id !== g.wall.id && sectors.some((s) => convexOverlap(s, w.poly)));

  const variants: { flip: { hinge?: boolean; swing?: boolean }; label: string; steps: (id: string) => FixStep[] }[] = [
    { flip: { hinge: true }, label: "Hinge it on the other side", steps: (id) => [{ type: "flip", openingId: id, part: "hinge" }] },
    { flip: { swing: true }, label: "Swing it the other way", steps: (id) => [{ type: "flip", openingId: id, part: "swing" }] },
    {
      flip: { hinge: true, swing: true },
      label: "Rehinge it and swing it the other way",
      steps: (id) => [
        { type: "flip", openingId: id, part: "hinge" },
        { type: "flip", openingId: id, part: "swing" },
      ],
    },
  ];

  for (const g of geos) {
    const sectors = swingSectors(g);
    if (sectors.length === 0) continue;
    const blockers = hitsWall(g, sectors);
    if (blockers.length === 0) continue;
    const pair = isPair(g.opening);
    const fixVariant = variants.find((v) => (!pair || !v.flip.hinge) && hitsWall(g, swingSectors(g, v.flip)).length === 0);
    const name = kindName(g.opening);
    issues.push({
      id: issueId("swing-wall", [g.opening.id]),
      severity: "error",
      title: `${capital(name)} swings into a wall`,
      detail:
        g.opening.kind === "door"
          ? "It can't open all the way: the wall is in the way of its swing. Rehinge it, swing it the other way, or slide it along."
          : "The sash can't open all the way: a wall is in the way of its swing.",
      targets: { openings: [g.opening.id], walls: blockers.map((b) => b.wall.id) },
      area: [...sectors.flat(), g.gapStart, g.gapEnd],
      fix: fixVariant ? { label: fixVariant.label, steps: fixVariant.steps(g.opening.id) } : undefined,
    });
  }

  // Swings that cross each other.
  for (let i = 0; i < geos.length; i++) {
    const a = geos[i];
    const sa = swingSectors(a);
    if (sa.length === 0) continue;
    for (let j = i + 1; j < geos.length; j++) {
      const b = geos[j];
      const sb = swingSectors(b);
      if (sb.length === 0) continue;
      const clash = (x: Point[][], y: Point[][]) => x.some((p) => y.some((q) => convexOverlap(p, q)));
      if (!clash(sa, sb)) continue;
      // A fix: flip one of them so they clear each other without hitting a wall.
      let fix: IssueFix | undefined;
      for (const [g, other] of [
        [b, sa],
        [a, sb],
      ] as const) {
        const v = variants.find((v) => {
          if (isPair(g.opening) && v.flip.hinge) return false;
          const moved = swingSectors(g, v.flip);
          return !clash(moved, other) && hitsWall(g, moved).length === 0;
        });
        if (v) {
          fix = { label: v.label.replace("it", `the ${kindName(g.opening)}`), steps: v.steps(g.opening.id) };
          break;
        }
      }
      issues.push({
        id: issueId("swing-swing", [a.opening.id, b.opening.id]),
        severity: "warning",
        title: `Two ${a.opening.kind === "door" && b.opening.kind === "door" ? "doors" : "swings"} hit each other`,
        detail: "Their swings overlap, so one bangs into the other when both are open. Fine for a closet you rarely use; annoying anywhere else.",
        targets: { openings: [a.opening.id, b.opening.id] },
        area: [...sa.flat(), ...sb.flat()],
        fix,
      });
    }
  }
  return issues;
}

/**
 * How much wider than its opening a door or window cuts the wall, each side: a bay's walls bend
 * out on a miter, which takes a little more of the outdoor face.
 */
function flareOf(g: OpeningGeo): number {
  return g.opening.kind === "window" && g.opening.windowStyle === "bay" ? bayMiter(g.wall.thickness) : 0;
}

/** Half the stretch of wall an opening takes up, flared jambs included. */
function halfSpan(g: OpeningGeo): number {
  return g.opening.width / 2 + flareOf(g);
}

/** Doors and windows too close to a corner or to each other, or too wide for their wall. */
function clearanceChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  const issues: Issue[] = [];
  const byWall = new Map<string, OpeningGeo[]>();
  for (const g of geos) byWall.set(g.wall.id, [...(byWall.get(g.wall.id) ?? []), g]);
  const min = MIN_EDGE_CLEARANCE;
  const minText = `${Math.round(min * 12)}"`;

  for (const [wallId, list] of byWall) {
    const span = clearSpan(floor, wallId);
    if (!span) continue;
    const sorted = [...list].sort((a, b) => a.opening.offset - b.opening.offset);
    const lo = (g: OpeningGeo) => g.opening.offset - halfSpan(g);
    const hi = (g: OpeningGeo) => g.opening.offset + halfSpan(g);
    /** Whether a center for g keeps the minimum gap to its neighbours (and the corners). */
    const fitsAt = (i: number, c: number) => {
      const w = halfSpan(sorted[i]);
      const left = i > 0 ? hi(sorted[i - 1]) : span.from;
      const right = i < sorted.length - 1 ? lo(sorted[i + 1]) : span.to;
      return c - w - left >= min - EPS && right - (c + w) >= min - EPS;
    };
    const slide = (g: OpeningGeo, c: number): FixStep[] => [{ type: "update", openingId: g.opening.id, patch: { offset: c } }];

    sorted.forEach((g, i) => {
      const o = g.opening;
      const clear = span.to - span.from;
      // Too wide for the wall's clear span: the only fix is narrower.
      const flare = flareOf(g);
      if (o.width + 2 * flare > clear - 2 * min + EPS && sorted.length === 1) {
        const widths = o.kind === "door" ? doorWidthOptions(o.style) : windowWidthOptions(o.windowStyle);
        const fitting = widths.filter((w) => w / 12 + 2 * flare <= clear - 2 * min + EPS);
        const best = fitting.length ? fitting[fitting.length - 1] : null;
        issues.push({
          id: issueId("too-wide", [o.id]),
          severity: "error",
          title: `${capital(kindName(o))} is too wide for its wall`,
          detail: `The wall has ${formatFeetInches(clear)} clear between corners, and the ${kindName(o)} needs ${formatFeetInches(
            o.width + 2 * flare + 2 * min
          )} with ${minText} of wall each side for framing and trim${flare > 0 ? ", counting where its walls bend out" : ""}.`,
          targets: { openings: [o.id], walls: [wallId] },
          area: [g.gapStart, g.gapEnd, g.start, g.end],
          fix: best
            ? {
                label: `Make it ${formatFeetInches(best / 12)}`,
                steps: [{ type: "update", openingId: o.id, patch: { width: best / 12, offset: (span.from + span.to) / 2 } }],
              }
            : undefined,
        });
        return;
      }

      // Against a corner.
      for (const atStart of [true, false]) {
        if (atStart ? i > 0 : i < sorted.length - 1) continue;
        const gap = atStart ? lo(g) - span.from : span.to - hi(g);
        if (gap >= min - EPS) continue;
        const target = atStart ? span.from + min + halfSpan(g) : span.to - min - halfSpan(g);
        const into = gap < -EPS;
        issues.push({
          id: issueId(atStart ? "corner-start" : "corner-end", [o.id]),
          severity: "error",
          title: into ? `${capital(kindName(o))} runs into the corner` : `${capital(kindName(o))} is tight to the corner`,
          detail: into
            ? `Part of it is inside the wall it meets. Leave at least ${minText} of wall beside it for the framing and trim.`
            : `There's only ${formatFeetInches(Math.max(0, gap))} of wall beside it. Framing and trim need at least ${minText}.`,
          targets: { openings: [o.id], walls: [wallId] },
          area: [g.gapStart, g.gapEnd],
          fix: fitsAt(i, target) ? { label: `Slide it ${minText} off the corner`, steps: slide(g, target) } : undefined,
        });
      }

      // Against the next one along.
      const next = sorted[i + 1];
      if (next) {
        const gap = lo(next) - hi(g);
        if (gap < min - EPS) {
          const moveNext = hi(g) + min + halfSpan(next);
          const moveThis = lo(next) - min - halfSpan(g);
          const fix = fitsAt(i + 1, moveNext)
            ? { label: "Slide them apart", steps: slide(next, moveNext) }
            : fitsAt(i, moveThis)
              ? { label: "Slide them apart", steps: slide(g, moveThis) }
              : undefined;
          issues.push({
            id: issueId("between", [o.id, next.opening.id]),
            severity: "error",
            title: gap < -EPS ? `A ${kindName(o)} overlaps a ${kindName(next.opening)}` : `A ${kindName(o)} and ${kindName(next.opening)} are too close`,
            detail:
              gap < -EPS
                ? "They share the same stretch of wall. Move one along."
                : `There's only ${formatFeetInches(Math.max(0, gap))} of wall between them. Framing and trim for both need at least ${minText}.`,
            targets: { openings: [o.id, next.opening.id], walls: [wallId] },
            area: [g.gapStart, g.gapEnd, next.gapStart, next.gapEnd],
            fix,
          });
        }
      }
    });
  }
  return issues;
}

/** How much solid wall a pocket door has beside it to slide into, and how much it needs. */
export function pocketRoom(floor: Floor, opening: Opening, flipped = false): { needed: number; available: number } | null {
  if (opening.kind !== "door" || opening.style !== "pocket") return null;
  const span = clearSpan(floor, opening.wallId);
  if (!span) return null;
  const toEnd = flipped ? !opening.hingeAtEnd : Boolean(opening.hingeAtEnd);
  const others = floor.openings.filter((o) => o.wallId === opening.wallId && o.id !== opening.id);
  const lo = opening.offset - opening.width / 2;
  const hi = opening.offset + opening.width / 2;
  let available: number;
  if (toEnd) {
    const next = others.filter((o) => o.offset > opening.offset).map((o) => o.offset - o.width / 2);
    available = Math.min(span.to, ...next) - hi;
  } else {
    const prev = others.filter((o) => o.offset < opening.offset).map((o) => o.offset + o.width / 2);
    available = lo - Math.max(span.from, ...prev);
  }
  return { needed: opening.width, available: Math.max(0, available) };
}

function pocketChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  const issues: Issue[] = [];
  for (const g of geos) {
    const room = pocketRoom(floor, g.opening);
    if (!room || room.available + EPS >= room.needed) continue;
    const other = pocketRoom(floor, g.opening, true);
    const pocketDir = g.opening.hingeAtEnd ? 1 : -1;
    const pocketEnd = {
      x: g.start.x + g.dir.x * (g.opening.offset + pocketDir * (g.opening.width * 1.5)),
      y: g.start.y + g.dir.y * (g.opening.offset + pocketDir * (g.opening.width * 1.5)),
    };
    issues.push({
      id: issueId("pocket", [g.opening.id]),
      severity: "error",
      title: "Pocket door has no room to slide",
      detail: `It needs ${formatFeetInches(room.needed)} of solid wall beside it to slide into, but there's only ${formatFeetInches(
        room.available
      )} before the ${room.available > 0 ? "next corner or opening" : "corner"}.`,
      targets: { openings: [g.opening.id], walls: [g.wall.id] },
      area: [g.gapStart, g.gapEnd, pocketEnd],
      fix:
        other && other.available + EPS >= other.needed
          ? { label: "Pocket it the other way", steps: [{ type: "flip", openingId: g.opening.id, part: "hinge" }] }
          : undefined,
    });
  }
  return issues;
}

/**
 * Rooms joined by room lines are one open space: you walk from one to the next. Returns each
 * room's space as the list of rooms in it (just the room, for a closed one).
 */
function openSpaces(floor: Floor): Map<string, Room[]> {
  const lineIds = new Set(floor.walls.filter(isRoomLine).map((w) => w.id));
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    while (parent.has(id)) id = parent.get(id)!;
    return id;
  };
  const byLine = new Map<string, string[]>();
  for (const room of floor.rooms) {
    for (const id of room.wallIds) if (lineIds.has(id)) byLine.set(id, [...(byLine.get(id) ?? []), room.id]);
  }
  for (const ids of byLine.values()) {
    for (const id of ids.slice(1)) {
      const a = find(ids[0]);
      const b = find(id);
      if (a !== b) parent.set(b, a);
    }
  }
  const groups = new Map<string, Room[]>();
  for (const room of floor.rooms) groups.set(find(room.id), [...(groups.get(find(room.id)) ?? []), room]);
  return new Map(floor.rooms.map((room) => [room.id, groups.get(find(room.id))!]));
}

/** Rooms: a way in, a window in bedrooms, code minimum sizes, hall widths. */
function roomChecks(floor: Floor): Issue[] {
  const issues: Issue[] = [];
  const wallById = new Map(floor.walls.map((w) => [w.id, w]));
  const spaces = openSpaces(floor);
  const hasDoor = (room: Room) => {
    const walls = new Set(room.wallIds);
    return floor.openings.some((o) => o.kind === "door" && walls.has(o.wallId));
  };
  for (const room of floor.rooms) {
    const poly = roomPolygon(room, floor);
    if (poly.length < 3) continue;
    const walls = new Set(room.wallIds);
    const openings = floor.openings.filter((o) => walls.has(o.wallId));
    const label = roomLabel(room);
    const preset = presetFor(room.name);
    const targets = { rooms: [room.id] };

    // An open space is reported once, on its first room, naming all of them.
    const space = spaces.get(room.id) ?? [room];
    if (space[0].id === room.id && !space.some(hasDoor)) {
      const open = space.length > 1;
      const names = space.map((r) => (r.name?.trim() ? `the ${roomLabel(r)}` : roomLabel(r)));
      const named = open ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      issues.push({
        id: issueId("no-door", space.map((r) => r.id)),
        severity: "warning",
        title: `No way into ${named}`,
        detail: open
          ? "They're one open space, but none of its walls has a door or opening. Add one (D) so you can get in."
          : "None of its walls has a door or opening. Add one (D) so you can get in.",
        targets: { rooms: space.map((r) => r.id) },
        area: space.flatMap((r) => roomPolygon(r, floor)),
      });
    }

    const isBedroom = preset?.name === "Bedroom" || preset?.name === "Primary" || /bed\s*room|nursery/i.test(room.name ?? "");
    // A glass door out (French or sliding) does for a window: it lights the room, and a door
    // straight outside is a way out in a fire.
    const glazed = (o: Opening) => o.kind === "window" || o.style === "french" || o.style === "slider";
    const outside = openings.filter((o) => glazed(o) && (wallById.get(o.wallId)?.type ?? "exterior") === "exterior");
    if (isBedroom && outside.length === 0) {
      issues.push({
        id: issueId("bedroom-window", [room.id]),
        severity: "warning",
        title: `The ${label} has no window`,
        detail:
          "Code requires a window in every bedroom big enough to climb out of in a fire (egress): 5.7 sq ft open, at least 20\" wide, sill no higher than 44\".",
        targets,
        area: poly,
      });
    }

    const measurements = measureRoom(room, floor, poly);
    const small = roomWarning(room.name, measurements);
    if (small) {
      issues.push({
        id: issueId("room-size", [room.id]),
        severity: "warning",
        title: `The ${label} is under the code minimum`,
        detail: small,
        targets,
        area: poly,
      });
    }

    if (preset?.name === "Hall" && measurements.interior) {
      const narrow = Math.min(measurements.interior.width, measurements.interior.depth);
      if (narrow < MIN_HALL_WIDTH - EPS) {
        issues.push({
          id: issueId("hall-width", [room.id]),
          severity: "warning",
          title: `The ${label} is narrower than 3'`,
          detail: `Code requires halls at least 3' wide; this one is ${formatFeetInches(narrow)}. 3'-6" to 4' feels comfortable and lets furniture through.`,
          targets,
          area: poly,
        });
      }
    }
  }
  return issues;
}

/** A wall can be this far off true and still read as a slip of the mouse, not a design. */
const SKEW_MAX_DEG = 2;
const SKEW_MAX_FT = 3 / 12;
/** Below this, it's arithmetic noise, not a crooked wall. */
const SKEW_MIN_FT = 1e-4;

/** A small distance in inches, to the nearest 1/16": 1/2", 1 3/16", 2". */
function smallInches(feet: number): string {
  const sixteenths = Math.round(feet * 12 * 16);
  if (sixteenths === 0) return 'under 1/16"';
  const whole = Math.floor(sixteenths / 16);
  let num = sixteenths % 16;
  let den = 16;
  while (num > 0 && num % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  const fraction = num > 0 ? `${num}/${den}` : "";
  return `${whole > 0 ? whole : ""}${whole > 0 && fraction ? " " : ""}${fraction}"`;
}

/**
 * How to square up a nearly straight wall: slide one end across onto the other's line. Moves
 * the end where that knocks nothing else off true, preferring a line other corners already sit on.
 */
function straighten(floor: Floor, wall: Wall, horizontal: boolean): { nodeId: string; point: Point } {
  const key = horizontal ? "y" : "x";
  const ends = [wall.startNodeId, wall.endNodeId];
  const options = ends.map((nodeId, i) => {
    const here = floor.nodes[nodeId].point;
    const there = floor.nodes[ends[1 - i]].point;
    const point = { ...here, [key]: there[key] };
    // Other walls at this end that run true along the same line now, and would be tipped.
    const tipped = floor.walls.filter((w) => {
      if (w.id === wall.id || (w.startNodeId !== nodeId && w.endNodeId !== nodeId)) return false;
      const other = floor.nodes[w.startNodeId === nodeId ? w.endNodeId : w.startNodeId]?.point;
      return other && Math.abs(other[key] - here[key]) < SKEW_MIN_FT;
    }).length;
    const shared = Object.values(floor.nodes).filter((n) => Math.abs(n.point[key] - there[key]) < SKEW_MIN_FT).length;
    return { nodeId, point, tipped, shared };
  });
  options.sort((a, b) => a.tipped - b.tipped || b.shared - a.shared);
  return { nodeId: options[0].nodeId, point: options[0].point };
}

/** Walls drawn almost, but not quite, straight across or up and down. */
function squareChecks(floor: Floor): Issue[] {
  const issues: Issue[] = [];
  for (const wall of floor.walls) {
    const a = floor.nodes[wall.startNodeId]?.point;
    const b = floor.nodes[wall.endNodeId]?.point;
    if (!a || !b) continue;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const horizontal = dx >= dy;
    const off = horizontal ? dy : dx;
    const run = horizontal ? dx : dy;
    if (off < SKEW_MIN_FT || off > SKEW_MAX_FT) continue;
    if ((Math.atan2(off, run) * 180) / Math.PI > SKEW_MAX_DEG) continue;
    const move = straighten(floor, wall, horizontal);
    issues.push({
      id: issueId("off-square", [wall.id]),
      severity: "warning",
      title: "A wall is a hair off square",
      detail: `It drifts ${smallInches(off)} over ${formatFeetInches(
        run
      )}: too slight to be on purpose. Skews like this throw off dimensions and room sizes, and a builder builds what's drawn.`,
      targets: { walls: [wall.id] },
      area: [a, b],
      fix: { label: "Straighten it", steps: [{ type: "move", ...move }] },
    });
  }
  return issues;
}

/**
 * Interior walls left on the outside of the house: drawn first to lay out rooms, then forgotten
 * once the house was closed up. Only asked once there's an outside, so a plan laid out from the
 * inside isn't nagged while it's under way.
 */
function interiorWallChecks(floor: Floor): Issue[] {
  if (!floor.walls.some((w) => wallKind(w) === "wall" && w.type === "exterior")) return [];
  const rooms = floor.rooms.map((r) => r.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[]);
  const outside = floor.walls.filter((w) => wallKind(w) === "interior" && classifyWall(w, floor, rooms) === "exterior");
  if (outside.length === 0) return [];
  const ids = outside.map((w) => w.id);
  const one = outside.length === 1;
  return [
    {
      id: issueId("interior-outside", ids),
      severity: "warning",
      title: one ? "An interior wall is on the outside" : `${outside.length} interior walls are on the outside`,
      detail: `${one ? "It's" : "They're"} built like a partition, with nothing outside ${one ? "it" : "them"}: too thin to keep the weather out, with no room for insulation. Made ${one ? "a Wall" : "Walls"}, ${one ? "it grows" : "they grow"} outward to an exterior wall's thickness, so the rooms keep their sizes.`,
      targets: { walls: ids },
      area: outside.flatMap((w) => [floor.nodes[w.startNodeId]?.point, floor.nodes[w.endNodeId]?.point].filter(Boolean) as Point[]),
      fix: { label: one ? "Make it a Wall" : "Make them Walls", steps: [{ type: "walls", wallIds: ids, pick: { kind: "wall" } }] },
    },
  ];
}

/** The ground floor wants a proper front door. */
function entryChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  if (floor.level !== 0 || floor.rooms.length === 0) return [];
  const doorsOut = geos.filter(
    (g) =>
      g.opening.kind === "door" &&
      g.opening.style !== "opening" &&
      (g.wall.type ?? "exterior") === "exterior" &&
      g.wall.build !== "fence" // a gate isn't a way into the house
  );
  // Nor is a garage door the front door.
  const outside = doorsOut.filter((g) => g.opening.style !== "garage");
  if (outside.some((g) => g.opening.width >= ENTRY_DOOR_WIDTH - EPS)) return [];
  const area = floor.rooms.flatMap((r) => roomPolygon(r, floor));
  if (outside.length === 0) {
    return [
      {
        id: issueId("no-entry", [floor.id]),
        severity: "warning",
        title: doorsOut.length > 0 ? "No entry door" : "No door to the outside",
        detail:
          doorsOut.length > 0
            ? "Only a garage door opens to the outdoors on this floor. Add a door people come in by, usually 3'-0\" wide."
            : "Nothing on this floor's outside walls opens to the outdoors. Add an entry door, usually 3'-0\" wide.",
        targets: {},
        area,
      },
    ];
  }
  const widest = [...outside].sort((a, b) => b.opening.width - a.opening.width)[0];
  const span = clearSpan(floor, widest.wall.id);
  const room = span ? span.to - span.from : 0;
  const canWiden = room >= ENTRY_DOOR_WIDTH + 2 * MIN_EDGE_CLEARANCE;
  const offset = span
    ? Math.min(Math.max(widest.opening.offset, span.from + MIN_EDGE_CLEARANCE + ENTRY_DOOR_WIDTH / 2), span.to - MIN_EDGE_CLEARANCE - ENTRY_DOOR_WIDTH / 2)
    : widest.opening.offset;
  return [
    {
      id: issueId("entry-width", [floor.id]),
      severity: "warning",
      title: "No 3'-0\" door to the outside",
      detail: `The widest outside door is ${formatFeetInches(
        widest.opening.width
      )}. A main entry is usually 3'-0", to get furniture in and meet accessibility guidelines.`,
      targets: { openings: [widest.opening.id] },
      area: [widest.gapStart, widest.gapEnd],
      fix: canWiden
        ? {
            label: "Make it 3'-0\"",
            steps: [{ type: "update", openingId: widest.opening.id, patch: { width: ENTRY_DOOR_WIDTH, offset } }],
          }
        : undefined,
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Fixtures

/** The shortest distance between two polygons' outlines (0 if they overlap). */
function polygonGap(a: Point[], b: Point[]): number {
  if (convexOverlap(a, b)) return 0;
  const toSegment = (p: Point, s: Point, t: Point) => {
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const len2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((p.x - s.x) * dx + (p.y - s.y) * dy) / len2));
    return Math.hypot(p.x - (s.x + dx * k), p.y - (s.y + dy * k));
  };
  let best = Infinity;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ]) {
    for (const p of x) for (const [s, t] of ringEdges(y)) best = Math.min(best, toSegment(p, s, t));
  }
  return best;
}

const RUN_NOUNS: Record<Counter["kind"], string> = {
  base: "counter",
  upper: "upper cabinets",
  rod: "closet rod",
  shelves: "shelves",
  tall: "built-in cabinets",
};
const counterNoun = (c: Counter) => RUN_NOUNS[c.kind];
/** "runs" or "run": a counter runs, shelves run. */
const runVerb = (c: Counter) => (c.kind === "base" || c.kind === "rod" ? "runs" : "run");

/** A polygon drawn in a little toward its middle. */
function shrunk(pts: Point[], by = 0.96): Point[] {
  const mid = { x: pts.reduce((t, p) => t + p.x, 0) / pts.length, y: pts.reduce((t, p) => t + p.y, 0) / pts.length };
  return pts.map((p) => ({ x: mid.x + (p.x - mid.x) * by, y: mid.y + (p.y - mid.y) * by }));
}

/** Whether a (convex) shape overlaps what a fixture takes up on the floor. */
const overFixture = (poly: Point[], f: Fixture) => fixtureCores(f).some((core) => convexOverlap(poly, core));

/** Whether two fixtures' footprints overlap. */
const fixturesOverlap = (a: Fixture, b: Fixture) => fixtureCores(a).some((ca) => fixtureCores(b).some((cb) => convexOverlap(ca, cb)));

/**
 * A fixture's footprint as convex pieces pulled in a hair: one for most things, the two legs of
 * an L desk (so what stands in its crook, like its chair, isn't on it), slices of a grand piano.
 */
function fixtureCores(f: Fixture): Point[][] {
  if (lLeg(f) !== null || f.kind === "grand-piano") return fixturePieces(f, 0.5 / 12);
  return [fixtureCore(f)];
}

/** A fixture's outline pulled in a hair, so one standing flush against a wall doesn't count as in it. */
function fixtureCore(f: Fixture): Point[] {
  // A stair is only in the way up to where the plan's cut passes through it: past that there's
  // headroom under it, for a closet, a powder room, or a wall.
  if (isStair(f.kind)) return shrunk(stairOnPlan(f).below);
  if (fixtureType(f.kind).corner) {
    // A triangle in its corner: drawn in a little toward its middle.
    const pts = fixtureOutline(f);
    const mid = { x: (pts[0].x + pts[1].x + pts[2].x) / 3, y: (pts[0].y + pts[1].y + pts[2].y) / 3 };
    return pts.map((p) => ({ x: mid.x + (p.x - mid.x) * 0.96, y: mid.y + (p.y - mid.y) * 0.96 }));
  }
  const inset = 0.5 / 12;
  return fixtureCorners({ ...f, width: Math.max(0.01, f.width - 2 * inset), depth: Math.max(0.01, f.depth - 2 * inset) });
}

/** How far a ray goes before it meets one of `edges`, if it does. */
function rayHit(origin: Point, dir: Point, edges: [Point, Point][]): number {
  let best = Infinity;
  for (const [a, b] of edges) {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const denom = dir.x * ey - dir.y * ex;
    if (Math.abs(denom) < EPS) continue;
    const ox = a.x - origin.x;
    const oy = a.y - origin.y;
    const t = (ox * ey - oy * ex) / denom;
    const s = (ox * dir.y - oy * dir.x) / denom;
    if (t > EPS && s >= -EPS && s <= 1 + EPS) best = Math.min(best, t);
  }
  return best;
}

const ringEdges = (poly: Point[]): [Point, Point][] => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);

/** Inches, rounded to the nearest half. */
const inches = (feet: number) => `${Math.round(feet * 24) / 2}"`;

function fixtureChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  const issues: Issue[] = [];
  const walls = floor.walls.map((w) => ({ wall: w, poly: wallPoly(floor, w) })).filter((w) => w.poly) as {
    wall: Wall;
    poly: Point[];
  }[];

  // Standing in a wall, or in another fixture: it won't fit as drawn.
  for (const f of floor.fixtures) {
    // Columns belong in walls.
    if (fixtureType(f.kind).category === "structure") continue;
    const cores = fixtureCores(f);
    // A fire built back into a stone wall is meant to be in it.
    const builtInto = stoneBehind(floor, f);
    const blockers = walls.filter((w) => w.wall.id !== builtInto?.id && cores.some((core) => convexOverlap(core, w.poly)));
    if (blockers.length === 0) continue;
    const name = fixtureNoun(f);
    issues.push({
      id: issueId("fixture-wall", [f.id]),
      severity: "error",
      title: `The ${name} runs into a wall`,
      detail: `Part of it is drawn inside a wall. Drag it clear, or pick a smaller size.`,
      targets: { fixtures: [f.id], walls: blockers.map((b) => b.wall.id) },
      area: fixtureCorners(f),
    });
  }
  for (let i = 0; i < floor.fixtures.length; i++) {
    for (let j = i + 1; j < floor.fixtures.length; j++) {
      const a = floor.fixtures[i];
      const b = floor.fixtures[j];
      // A sink or cooktop set into an island is meant to be on it.
      if (setInto(a, b) || setInto(b, a)) continue;
      if (!fixturesOverlap(a, b)) continue;
      issues.push({
        id: issueId("fixture-fixture", [a.id, b.id]),
        severity: "error",
        title: `The ${fixtureNoun(a)} and ${fixtureNoun(b)} overlap`,
        detail: "They're drawn on top of each other. Move one over.",
        targets: { fixtures: [a.id, b.id] },
        area: [...fixtureCorners(a), ...fixtureCorners(b)],
      });
    }
  }

  // Anything standing on a hearth: a spark or a log can land there.
  for (const fire of floor.fixtures) {
    const hearth = fixtureHearth(fire);
    if (!hearth) continue;
    const onIt = floor.fixtures.filter((f) => f.id !== fire.id && overFixture(hearth, f));
    if (onIt.length === 0) continue;
    const stove = fire.kind === "wood-stove";
    issues.push({
      id: issueId("hearth", [fire.id, ...onIt.map((f) => f.id)]),
      severity: "warning",
      title: `The ${fixtureNoun(onIt[0])} is on the ${stove ? "stove's hearth pad" : "hearth"}`,
      detail: stove
        ? `The pad is there to catch embers when the door's open: keep it clear, ${STOVE_PAD_FRONT_IN}" out in front.`
        : `Code wants the hearth kept clear, ${HEARTH_FRONT_IN}" out in front and ${HEARTH_SIDE_IN}" past each side of the opening: sparks and rolling logs land there.`,
      targets: { fixtures: [fire.id, ...onIt.map((f) => f.id)] },
      area: [...hearth, ...onIt.flatMap((f) => fixtureCorners(f))],
    });
  }

  // Doors that swing into a fixture.
  for (const g of geos) {
    const sectors = swingSectors(g);
    if (sectors.length === 0) continue;
    const hit = floor.fixtures.filter((f) => sectors.some((s) => overFixture(s, f)));
    if (hit.length === 0) continue;
    const clears = (flip: { hinge?: boolean; swing?: boolean }) =>
      swingSectors(g, flip).every((s) => floor.fixtures.every((f) => !overFixture(s, f)));
    const fix: IssueFix | undefined =
      !isPair(g.opening) && clears({ hinge: true })
        ? { label: "Hinge it on the other side", steps: [{ type: "flip", openingId: g.opening.id, part: "hinge" }] }
        : clears({ swing: true })
          ? { label: "Swing it the other way", steps: [{ type: "flip", openingId: g.opening.id, part: "swing" }] }
          : undefined;
    const name = kindName(g.opening);
    issues.push({
      id: issueId("swing-fixture", [g.opening.id, ...hit.map((f) => f.id)]),
      severity: "error",
      title: `${capital(name)} swings into the ${fixtureNoun(hit[0])}`,
      detail: "It can't open all the way. Rehinge it, swing it the other way, or move one of them.",
      targets: { openings: [g.opening.id], fixtures: hit.map((f) => f.id) },
      area: [...sectors.flat(), ...hit.flatMap((f) => fixtureCorners(f))],
      fix,
    });
  }

  // A toilet's elbow and knee room (IRC R307.1).
  for (const t of floor.fixtures) {
    if (t.kind !== "toilet") continue;
    const others = floor.fixtures.filter((f) => f.id !== t.id);
    const obstacles: { edges: [Point, Point][]; label: string }[] = [
      ...walls.map((w) => ({ edges: ringEdges(w.poly), label: "wall" })),
      ...others.map((f) => ({ edges: ringEdges(fixtureCorners(f)), label: fixtureNoun(f) })),
    ];
    const nearest = (origin: Point, dir: Point) => {
      let best = { d: Infinity, label: "" };
      for (const o of obstacles) {
        const d = rayHit(origin, dir, o.edges);
        if (d < best.d) best = { d, label: o.label };
      }
      return best;
    };
    const { across, facing } = fixtureAxes(t.rotation);
    const half = t.depth / 2;
    // From its centerline, at the tank's front and out at the front of the bowl.
    const stations = [-half + 0.75, half - 2 / 12].map((v) => fixturePoint(t, 0, v));
    const sideRoom = (sign: 1 | -1) => {
      const dir = { x: across.x * sign, y: across.y * sign };
      return stations.map((p) => nearest(p, dir)).reduce((a, b) => (b.d < a.d ? b : a));
    };
    const left = sideRoom(-1);
    const right = sideRoom(1);
    const need = TOILET_SIDE_CLEARANCE_IN / 12;
    const slack = 0.25 / 12;
    const tight = [left, right].filter((s) => s.d < need - slack);
    if (tight.length > 0) {
      const worst = tight.reduce((a, b) => (b.d < a.d ? b : a));
      // Slide it away from the tight side, if the other side has room to give.
      let fix: IssueFix | undefined;
      if (tight.length === 1) {
        const sign = left.d < right.d ? 1 : -1;
        const move = need - worst.d;
        const spare = (sign === 1 ? right.d : left.d) - need;
        if (spare >= move - EPS) {
          fix = {
            label: `Move it over ${inches(move)}`,
            steps: [
              {
                type: "fixture",
                fixtureId: t.id,
                patch: { center: { x: t.center.x + across.x * sign * move, y: t.center.y + across.y * sign * move } },
              },
            ],
          };
        }
      }
      issues.push({
        id: issueId("toilet-side", [t.id]),
        severity: "warning",
        title: "Tight squeeze beside the toilet",
        detail: `Its center is ${inches(worst.d)} from the ${worst.label} beside it. Code asks for ${TOILET_SIDE_CLEARANCE_IN}" each side of center, so there's room to sit.`,
        targets: { fixtures: [t.id] },
        area: fixtureCorners(t),
        fix,
      });
    }

    const front = [-0.5, 0, 0.5]
      .map((u) => nearest(fixturePoint(t, u, half), facing))
      .reduce((a, b) => (b.d < a.d ? b : a));
    if (front.d < TOILET_FRONT_CLEARANCE_IN / 12 - slack) {
      const reach = Math.min(front.d, 3);
      issues.push({
        id: issueId("toilet-front", [t.id]),
        severity: "warning",
        title: "Not much knee room at the toilet",
        detail: `There's ${inches(front.d)} clear in front of it, up to the ${front.label}. Code asks for ${TOILET_FRONT_CLEARANCE_IN}"; 24" or more feels right.`,
        targets: { fixtures: [t.id] },
        area: [...fixtureCorners(t), fixturePoint(t, 0, half + reach)],
      });
    }
  }
  return issues;
}

/** Counters and cabinets, and the kitchen appliances that go with them. */
function kitchenChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  const issues: Issue[] = [];
  const base = floor.counters.filter((c) => c.kind === "base");
  // What takes up floor: counters, closet shelves, full-height cabinets.
  const standing = floor.counters.filter((c) => standsOnFloor(c.kind));

  // A run drawn across a doorway, or uppers hung across a window.
  const acrossDoors = new Set<string>();
  for (const g of geos) {
    const isDoor = g.opening.kind === "door";
    const inset = 0.5 / 12;
    const reach = g.half + 2 / 12;
    const a = { x: g.gapStart.x + g.dir.x * inset, y: g.gapStart.y + g.dir.y * inset };
    const b = { x: g.gapEnd.x - g.dir.x * inset, y: g.gapEnd.y - g.dir.y * inset };
    const strip = [
      { x: a.x + g.normal.x * reach, y: a.y + g.normal.y * reach },
      { x: b.x + g.normal.x * reach, y: b.y + g.normal.y * reach },
      { x: b.x - g.normal.x * reach, y: b.y - g.normal.y * reach },
      { x: a.x - g.normal.x * reach, y: a.y - g.normal.y * reach },
    ];
    for (const c of floor.counters) {
      // Under a window, a counter's fine, and so is a rod (clothes hang below it or either side).
      if (!isDoor && (c.kind === "base" || c.kind === "rod")) continue;
      if (!counterPieces(c).some((piece) => convexOverlap(piece, strip))) continue;
      const noun = counterNoun(c);
      if (isDoor) acrossDoors.add(`${c.id}:${g.opening.id}`);
      issues.push({
        id: issueId("counter-opening", [c.id, g.opening.id]),
        severity: isDoor ? "error" : "warning",
        title: isDoor ? `The ${noun} ${runVerb(c)} across a door` : `${capital(noun)} cover a window`,
        detail: isDoor
          ? `It's drawn across the ${kindName(g.opening)}, so nobody can get through. Stop the run at the door's edge.`
          : c.kind === "upper"
            ? "Wall cabinets hang where the window is. Stop them either side of it, or leave the uppers off this wall."
            : "They stand in front of the window. Stop them either side of it, or put them on another wall.",
        targets: { counters: [c.id], openings: [g.opening.id] },
        area: [...strip, ...counterOutline(c)],
      });
    }
  }

  // Doors that swing into a counter (unless that's already said: it swings into a sink or range
  // set in the counter, or the run is drawn right across the door).
  for (const g of geos) {
    if (g.opening.kind !== "door") continue;
    const sectors = swingSectors(g);
    if (sectors.length === 0) continue;
    if (floor.fixtures.some((f) => sectors.some((s) => overFixture(s, f)))) continue;
    const blocks = (secs: Point[][]) =>
      standing.filter((c) => counterPieces(c).some((piece) => secs.some((s) => convexOverlap(s, piece))));
    const hit = blocks(sectors);
    if (hit.length === 0 || hit.some((c) => acrossDoors.has(`${c.id}:${g.opening.id}`))) continue;
    const fix: IssueFix | undefined =
      !isPair(g.opening) && blocks(swingSectors(g, { hinge: true })).length === 0
        ? { label: "Hinge it on the other side", steps: [{ type: "flip", openingId: g.opening.id, part: "hinge" }] }
        : blocks(swingSectors(g, { swing: true })).length === 0
          ? { label: "Swing it the other way", steps: [{ type: "flip", openingId: g.opening.id, part: "swing" }] }
          : undefined;
    issues.push({
      id: issueId("swing-counter", [g.opening.id, ...hit.map((c) => c.id)]),
      severity: "error",
      title: `${capital(kindName(g.opening))} swings into the ${counterNoun(hit[0])}`,
      detail: "It can't open all the way. Rehinge it, swing it the other way, or shorten the run.",
      targets: { openings: [g.opening.id], counters: hit.map((c) => c.id) },
      area: [...sectors.flat(), ...hit.flatMap((c) => counterOutline(c))],
      fix,
    });
  }

  // Anything that stands on the floor, drawn into a counter (a sink or range sets into one; a
  // fridge or a tub doesn't).
  for (const f of floor.fixtures) {
    const cores = fixtureCores(f);
    const hit = (fixtureType(f.kind).inCounter ? standing.filter((c) => c.kind !== "base") : standing).filter((c) => counterPieces(c).some((piece) => cores.some((core) => convexOverlap(piece, core))));
    if (hit.length === 0) continue;
    issues.push({
      id: issueId("fixture-counter", [f.id, ...hit.map((c) => c.id)]),
      severity: "error",
      title: `The ${fixtureNoun(f)} runs into the ${counterNoun(hit[0])}`,
      detail: "They're drawn on top of each other. Move it clear, or shorten the run to make room for it.",
      targets: { fixtures: [f.id], counters: hit.map((c) => c.id) },
      area: [...fixtureCorners(f), ...hit.flatMap((c) => counterOutline(c))],
    });
  }

  // Room to walk and work all round an island.
  const walls = floor.walls.map((w) => wallPoly(floor, w)).filter(Boolean) as Point[][];
  for (const island of floor.fixtures) {
    if (island.kind !== "island") continue;
    const obstacles: { edges: [Point, Point][]; label: string }[] = [
      ...walls.map((poly) => ({ edges: ringEdges(poly), label: "wall" })),
      ...standing.flatMap((c) => counterPieces(c).map((piece) => ({ edges: ringEdges(piece), label: counterNoun(c) }))),
      ...floor.fixtures
        .filter((f) => f.id !== island.id && !setInto(f, island))
        .map((f) => ({ edges: ringEdges(fixtureCorners(f)), label: fixtureNoun(f) })),
    ];
    const { across, facing } = fixtureAxes(island.rotation);
    const hw = island.width / 2;
    const hd = island.depth / 2;
    let worst = { d: Infinity, label: "", from: island.center };
    const sides: { dir: Point; points: Point[] }[] = [
      { dir: facing, points: [-0.8, 0, 0.8].map((k) => fixturePoint(island, k * hw, hd)) },
      { dir: { x: -facing.x, y: -facing.y }, points: [-0.8, 0, 0.8].map((k) => fixturePoint(island, k * hw, -hd)) },
      { dir: across, points: [-0.7, 0, 0.7].map((k) => fixturePoint(island, hw, k * hd)) },
      { dir: { x: -across.x, y: -across.y }, points: [-0.7, 0, 0.7].map((k) => fixturePoint(island, -hw, k * hd)) },
    ];
    for (const side of sides) {
      for (const p of side.points) {
        for (const o of obstacles) {
          const d = rayHit(p, side.dir, o.edges);
          if (d < worst.d) worst = { d, label: o.label, from: p };
        }
      }
    }
    if (worst.d < ISLAND_AISLE_IN / 12 - 0.25 / 12) {
      issues.push({
        id: issueId("island-aisle", [island.id]),
        severity: "warning",
        title: "Tight aisle at the island",
        detail: `It's ${inches(worst.d)} from the ${worst.label}. Leave ${ISLAND_AISLE_IN}" all round (48" if two people cook), so drawers and the dishwasher can open with someone behind them.`,
        targets: { fixtures: [island.id] },
        area: fixtureCorners(island),
      });
    }
  }

  // The dishwasher beside the sink, so dishes go straight from one to the other.
  const sinks = floor.fixtures.filter((f) => f.kind === "sink" || f.kind === "farmhouse-sink");
  if (sinks.length > 0) {
    for (const dw of floor.fixtures) {
      if (dw.kind !== "dishwasher") continue;
      const corners = fixtureCorners(dw);
      const nearest = sinks.reduce(
        (best, s) => {
          const gap = polygonGap(corners, fixtureCorners(s));
          return gap < best.gap ? { sink: s, gap } : best;
        },
        { sink: sinks[0], gap: Infinity }
      );
      if (nearest.gap <= DISHWASHER_SINK_IN / 12 + 0.25 / 12) continue;
      issues.push({
        id: issueId("dishwasher-sink", [dw.id]),
        severity: "warning",
        title: "Dishwasher is far from the sink",
        detail: `It's ${formatFeetInches(nearest.gap)} from the sink. Within ${DISHWASHER_SINK_IN}" (right next to it is best) saves dripping across the kitchen, and shares the plumbing.`,
        targets: { fixtures: [dw.id] },
        area: [...corners, ...fixtureCorners(nearest.sink)],
      });
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------------------------
// Stairs

/**
 * Stairs: clear floor at the foot of each one on this floor; and for each that comes up from the
 * floor below, its opening kept open, clear floor at its head, and a room for it to arrive in.
 */
function stairChecks(floor: Floor, geos: OpeningGeo[], below: Floor | null): Issue[] {
  const issues: Issue[] = [];
  const walls = floor.walls.map((w) => ({ wall: w, poly: wallPoly(floor, w) })).filter((w) => w.poly) as {
    wall: Wall;
    poly: Point[];
  }[];
  const feet = formatFeetInches(LANDING_FT);

  for (const stair of floor.fixtures) {
    if (!isStair(stair.kind)) continue;
    const landing = shrunk(stairOnPlan(stair).foot.landing);
    const inWay = walls.filter((w) => convexOverlap(landing, w.poly));
    const onIt = floor.fixtures.filter((f) => f.id !== stair.id && overFixture(landing, f));
    if (inWay.length + onIt.length === 0) continue;
    issues.push({
      id: issueId("stair-foot", [stair.id]),
      severity: "warning",
      title: `The ${fixtureNoun(stair)} needs ${feet} clear at its foot`,
      detail: `Code wants a landing at the bottom, as wide as the stair and ${feet} deep the way it runs, so you step off onto floor and not into ${
        inWay.length ? "a wall" : `the ${fixtureNoun(onIt[0])}`
      }.`,
      targets: { fixtures: [stair.id, ...onIt.map((f) => f.id)], walls: inWay.map((w) => w.wall.id) },
      area: [...stairOnPlan(stair).foot.landing, ...onIt.flatMap((f) => fixtureCorners(f))],
    });
  }

  for (const stair of below?.fixtures ?? []) {
    if (!isStair(stair.kind) || !below) continue;
    const on = stairOnPlan(stair);
    const from = below.name;
    const opening = on.pieces.map((piece) => shrunk(piece));
    const outline = fixtureOutline(stair);

    const across = walls.filter((w) => opening.some((piece) => convexOverlap(piece, w.poly)));
    if (across.length > 0) {
      issues.push({
        id: issueId("stair-opening-wall", [stair.id, ...across.map((w) => w.wall.id)]),
        severity: "error",
        title: across.length > 1 ? "Walls cross the stair opening" : "A wall crosses the stair opening",
        detail: `The stair from ${from} comes up here, so this floor is open over it. Keep walls to the edges of the opening, or move the stair on ${from}.`,
        targets: { walls: across.map((w) => w.wall.id) },
        area: outline,
      });
    }
    // Another stair right over it is how stairs stack, floor on floor.
    const over = floor.fixtures.filter((f) => !isStair(f.kind) && opening.some((piece) => overFixture(piece, f)));
    if (over.length > 0) {
      issues.push({
        id: issueId("stair-opening-fixture", [stair.id, ...over.map((f) => f.id)]),
        severity: "error",
        title: `The ${fixtureNoun(over[0])} is over the stair opening`,
        detail: `The stair from ${from} comes up here, so there's no floor under it. Move it clear of the opening.`,
        targets: { fixtures: over.map((f) => f.id) },
        area: [...outline, ...over.flatMap((f) => fixtureCorners(f))],
      });
    }

    // At the head: floor to step onto before any wall, unless there's a door in it to go through.
    const landing = shrunk(on.head.landing);
    const doorIn = (wall: Wall) =>
      geos.some(
        (g) =>
          g.wall.id === wall.id &&
          g.opening.kind === "door" &&
          convexOverlap(landing, [
            { x: g.gapStart.x + g.normal.x * g.half, y: g.gapStart.y + g.normal.y * g.half },
            { x: g.gapEnd.x + g.normal.x * g.half, y: g.gapEnd.y + g.normal.y * g.half },
            { x: g.gapEnd.x - g.normal.x * g.half, y: g.gapEnd.y - g.normal.y * g.half },
            { x: g.gapStart.x - g.normal.x * g.half, y: g.gapStart.y - g.normal.y * g.half },
          ])
      );
    const inWay = walls.filter((w) => convexOverlap(landing, w.poly) && !across.includes(w) && !doorIn(w.wall));
    const onIt = floor.fixtures.filter((f) => !over.includes(f) && overFixture(landing, f));
    if (inWay.length + onIt.length > 0) {
      issues.push({
        id: issueId("stair-head", [stair.id]),
        severity: "warning",
        title: `The stair from ${from} needs ${feet} clear at its head`,
        detail: `At the top you need floor to step onto, as wide as the stair and ${feet} deep, before ${
          inWay.length ? "any wall" : `the ${fixtureNoun(onIt[0])}`
        }. A door there is fine, if it swings away from the stair.`,
        targets: { fixtures: onIt.map((f) => f.id), walls: inWay.map((w) => w.wall.id) },
        area: [...on.head.landing, ...onIt.flatMap((f) => fixtureCorners(f))],
      });
    }

    // It has to arrive in a room. (Not said of a floor that has no rooms drawn yet.)
    const arrival = { x: on.head.at.x + on.head.out.x, y: on.head.at.y + on.head.out.y };
    if (floor.rooms.length > 0 && !roomAt(floor, arrival)) {
      issues.push({
        id: issueId("stair-arrival", [stair.id]),
        severity: "warning",
        title: `The stair from ${from} comes up outside the walls`,
        detail: `Its head lands where this floor has no room. Draw a room around it, or move the stair on ${from}.`,
        targets: {},
        area: [...outline, ...on.head.landing],
      });
    }
  }
  return issues;
}

/**
 * Everything worth flagging on a floor: what won't work first, then what's worth a look. `below`
 * is the floor under it, whose stairs come up through this one.
 */
export function checkFloor(plan: Floor, below: Floor | null = null): Issue[] {
  // Trees and shrubs are outside, drawn as how far they'll spread: they don't get in the way.
  const floor = plan.fixtures.some((f) => isPlant(f.kind)) ? { ...plan, fixtures: plan.fixtures.filter((f) => !isPlant(f.kind)) } : plan;
  const geos = floor.openings.map((o) => openingGeo(floor, o)).filter(Boolean) as OpeningGeo[];
  const all = [
    ...pocketChecks(floor, geos),
    ...clearanceChecks(floor, geos),
    ...swingChecks(floor, geos),
    ...roomChecks(floor),
    ...entryChecks(floor, geos),
    ...squareChecks(floor),
    ...interiorWallChecks(floor),
    ...fixtureChecks(floor, geos),
    ...kitchenChecks(floor, geos),
    ...stairChecks(floor, geos, below),
  ];
  return [...all.filter((i) => i.severity === "error"), ...all.filter((i) => i.severity === "warning")];
}

/** The issues that involve a particular door, window, room or fixture. */
export function issuesFor(issues: Issue[], target: { opening?: string; room?: string; fixture?: string }): Issue[] {
  return issues.filter(
    (i) =>
      (target.opening && i.targets.openings?.includes(target.opening)) ||
      (target.room && i.targets.rooms?.includes(target.room)) ||
      (target.fixture && i.targets.fixtures?.includes(target.fixture))
  );
}
