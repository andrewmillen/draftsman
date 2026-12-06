import type { Floor, Opening, Point, Room, Wall } from "./types";
import type { OpeningPatch } from "./store";
import { distance, wallPolygon } from "./geometry";
import { doorWidthOptions, isPair, swings, windowWidthOptions } from "./catalog";
import { bayMiter } from "./bay";
import { clearSpan } from "./openingSnap";
import { measureRoom, presetFor, roomPolygon, roomWarning } from "./rooms";
import { formatFeetInches } from "./units";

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
  | { type: "move"; nodeId: string; point: Point };

export type IssueFix = { label: string; steps: FixStep[] };

export type Issue = {
  /** Stable for the same problem with the same things, so it can be ignored and stay ignored. */
  id: string;
  severity: IssueSeverity;
  title: string;
  detail: string;
  targets: { openings?: string[]; walls?: string[]; rooms?: string[] };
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
  const start = wall && floor.nodes[wall.startNodeId]?.point;
  const end = wall && floor.nodes[wall.endNodeId]?.point;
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

/** Whether two convex polygons overlap (separating axis test). */
function convexOverlap(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const axis = { x: -(q.y - p.y), y: q.x - p.x };
      const proj = (pts: Point[]) => pts.map((pt) => pt.x * axis.x + pt.y * axis.y);
      const pa = proj(a);
      const pb = proj(b);
      if (Math.max(...pa) <= Math.min(...pb) + EPS || Math.max(...pb) <= Math.min(...pa) + EPS) return false;
    }
  }
  return true;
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
    const r = Math.max(0.05, leaf.length - 2 * inset);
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

function wallPoly(floor: Floor, wall: Wall): Point[] | null {
  const a = floor.nodes[wall.startNodeId]?.point;
  const b = floor.nodes[wall.endNodeId]?.point;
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

/** Rooms: a way in, a window in bedrooms, code minimum sizes, hall widths. */
function roomChecks(floor: Floor): Issue[] {
  const issues: Issue[] = [];
  const wallById = new Map(floor.walls.map((w) => [w.id, w]));
  for (const room of floor.rooms) {
    const poly = roomPolygon(room, floor);
    if (poly.length < 3) continue;
    const walls = new Set(room.wallIds);
    const openings = floor.openings.filter((o) => walls.has(o.wallId));
    const label = roomLabel(room);
    const preset = presetFor(room.name);
    const targets = { rooms: [room.id] };

    if (!openings.some((o) => o.kind === "door")) {
      issues.push({
        id: issueId("no-door", [room.id]),
        severity: "warning",
        title: `No way into ${room.name?.trim() ? `the ${label}` : label}`,
        detail: "None of its walls has a door or opening. Add one (D) so you can get in.",
        targets,
        area: poly,
      });
    }

    const isBedroom = preset?.name === "Bedroom" || preset?.name === "Primary" || /bed\s*room|nursery/i.test(room.name ?? "");
    const outside = openings.filter((o) => o.kind === "window" && (wallById.get(o.wallId)?.type ?? "exterior") === "exterior");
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

/** The ground floor wants a proper front door. */
function entryChecks(floor: Floor, geos: OpeningGeo[]): Issue[] {
  if (floor.level !== 0 || floor.rooms.length === 0) return [];
  const outside = geos.filter(
    (g) => g.opening.kind === "door" && g.opening.style !== "opening" && (g.wall.type ?? "exterior") === "exterior"
  );
  if (outside.some((g) => g.opening.width >= ENTRY_DOOR_WIDTH - EPS)) return [];
  const area = floor.rooms.flatMap((r) => roomPolygon(r, floor));
  if (outside.length === 0) {
    return [
      {
        id: issueId("no-entry", [floor.id]),
        severity: "warning",
        title: "No door to the outside",
        detail: "Nothing on this floor's outside walls opens to the outdoors. Add an entry door, usually 3'-0\" wide.",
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

/** Everything worth flagging on a floor: what won't work first, then what's worth a look. */
export function checkFloor(floor: Floor): Issue[] {
  const geos = floor.openings.map((o) => openingGeo(floor, o)).filter(Boolean) as OpeningGeo[];
  const all = [
    ...pocketChecks(floor, geos),
    ...clearanceChecks(floor, geos),
    ...swingChecks(floor, geos),
    ...roomChecks(floor),
    ...entryChecks(floor, geos),
    ...squareChecks(floor),
  ];
  return [...all.filter((i) => i.severity === "error"), ...all.filter((i) => i.severity === "warning")];
}

/** The issues that involve a particular door, window or room. */
export function issuesFor(issues: Issue[], target: { opening?: string; room?: string }): Issue[] {
  return issues.filter(
    (i) =>
      (target.opening && i.targets.openings?.includes(target.opening)) || (target.room && i.targets.rooms?.includes(target.room))
  );
}
