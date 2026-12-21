import type { Fixture, FixtureKind } from "./types";

/**
 * Stairs. One is placed like a fixture (a box against a wall, turned and flipped the same way),
 * and climbs from the floor it's drawn on to the floor above, where it shows again as the way
 * down, in its opening.
 *
 * Everything here is in the stair's own coordinates, before any mirroring: `u` across its box
 * and `v` from its back to its front, in feet from its middle (see fixtures.ts).
 */

export type StairKind = "stair" | "stair-l" | "stair-u" | "stair-winder" | "stair-spiral";
export const STAIR_KINDS: StairKind[] = ["stair", "stair-l", "stair-u", "stair-winder", "stair-spiral"];

export function isStair(kind: FixtureKind): kind is StairKind {
  return (STAIR_KINDS as FixtureKind[]).includes(kind);
}

/** What a stair needs of its fixture: its kind, box, and how it's set up. */
type StairShape = Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "well" | "risers" | "rails" | "mirrored" | "flare">>;

/** The shallowest tread code allows (IRC R311.7.5.2). */
export const TREAD_IN = 10;
/** The tallest riser code allows (IRC R311.7.5.1); a spiral's may be taller (R311.7.10.1). */
export const MAX_RISER_IN = 7.75;
export const SPIRAL_MAX_RISER_IN = 9.5;
/** Code minimum is 36" clear; 42" and 48" are generous, and easier to move furniture up. */
export const STAIR_WIDTHS_IN = [36, 42, 48];
/** Across a spiral: 5' is the smallest with the 26" clear from pole to rail code wants. */
export const SPIRAL_DIAMETERS_IN = [60, 66, 72];
/** A spiral's center pole, across (inches). */
const POLE_IN = 4.5;
/** A spiral's treads each turn this far round its pole: twelve to a full turn. */
const SPIRAL_TREAD_DEG = 30;
/** Clear floor wanted at the foot and the head of a stair, the way it runs (IRC R311.7.6). */
export const LANDING_FT = 3;
/** The open wells a U stair can have between its flights (inches): none, up to two feet. */
export const STAIR_WELLS_IN = [0, 6, 12, 24];
/** A railing's middle, in from the side of the flight. */
const RAIL_INSET_FT = 3 / 12;

const T = TREAD_IN / 12;
const POLE_R = POLE_IN / 24;

/** From one floor to the next under ceilings `feet` high: the wall, then a 2x10 floor and its subfloor. */
function floorToFloorIn(feet: number): number {
  return feet * 12 + 1 + 10.75;
}

function maxRiserIn(kind: FixtureKind): number {
  return kind === "stair-spiral" ? SPIRAL_MAX_RISER_IN : MAX_RISER_IN;
}

/** Steps (risers) to climb between floors under 8' ceilings: 14, or a spiral's taller steps, 12. */
export function defaultRisers(kind: FixtureKind): number {
  return Math.ceil(floorToFloorIn(8) / maxRiserIn(kind));
}

/** The fewest and most steps a stair can be given. */
export function riserLimits(kind: FixtureKind): { min: number; max: number } {
  return kind === "stair-spiral" ? { min: 9, max: 16 } : { min: 10, max: 20 };
}

/** How many steps (risers) it climbs, from its foot to the floor above. */
export function stairRisers(f: Pick<Fixture, "kind"> & Partial<Pick<Fixture, "risers">>): number {
  const { min, max } = riserLimits(f.kind);
  return Math.max(min, Math.min(max, Math.round(f.risers ?? defaultRisers(f.kind))));
}

/** The tallest ceilings (whole feet) its steps reach the floor above under, none over code height. */
export function stairCeilingFt(f: Pick<Fixture, "kind"> & Partial<Pick<Fixture, "risers">>): number {
  return Math.floor((stairRisers(f) * maxRiserIn(f.kind) - floorToFloorIn(0)) / 12);
}

/**
 * Its steps made another kind of stair, climbing as high: a spiral's steps are taller, so it
 * takes fewer of them.
 */
export function risersAs(f: Pick<Fixture, "kind"> & Partial<Pick<Fixture, "risers">>, kind: StairKind): number {
  const r = stairRisers(f);
  if ((f.kind === "stair-spiral") === (kind === "stair-spiral")) return stairRisers({ kind, risers: r });
  const rise = (r * floorToFloorIn(8)) / defaultRisers(f.kind);
  return stairRisers({ kind, risers: Math.ceil(rise / maxRiserIn(kind) - 1e-6) });
}

/**
 * Treads in a flight. `r` risers make r - 1 level steps up: all treads on a straight stair; a
 * landing and the rest treads on an L or a U (the first flight of a U takes the odd one); three
 * winders and the rest treads on a winder.
 */
function flightTreads(kind: StairKind, r: number): number {
  if (kind === "stair" || kind === "stair-spiral") return r - 1;
  if (kind === "stair-u") return Math.ceil((r - 2) / 2);
  return Math.floor((kind === "stair-winder" ? r - 4 : r - 2) / 2);
}

/** Whether a stair turns a corner on the way up: an L or a winder. */
export function turnsCorner(kind: FixtureKind): kind is "stair-l" | "stair-winder" {
  return kind === "stair-l" || kind === "stair-winder";
}

/** Treads on an L or a winder, both flights together: they're split either side of the turn. */
function turnTreads(kind: StairKind, r: number): number {
  return kind === "stair-winder" ? r - 4 : r - 2;
}

/**
 * The box a stair takes up, in inches: across its back, and back to front. `spanIn` is how wide
 * the stair is, or a spiral's diameter. An L or a winder turns halfway up unless `upper` says how
 * many treads come after the turn: its first flight runs back to front, its second across the
 * back, so moving the turn up the stair lengthens one leg of its box and shortens the other.
 */
export function stairSizeIn(
  kind: StairKind,
  spanIn: number,
  { upper, wellIn = 0, risers }: { upper?: number; wellIn?: number; risers?: number } = {}
): { widthIn: number; depthIn: number } {
  const r = stairRisers({ kind, risers });
  if (kind === "stair-spiral") return { widthIn: spanIn, depthIn: spanIn };
  const run = flightTreads(kind, r) * TREAD_IN;
  if (kind === "stair") return { widthIn: run, depthIn: spanIn };
  if (kind === "stair-u") return { widthIn: spanIn * 2 + wellIn, depthIn: spanIn + run };
  const after = clampUpper(kind, upper ?? flightTreads(kind, r), r);
  return { widthIn: spanIn + after * TREAD_IN, depthIn: spanIn + (turnTreads(kind, r) - after) * TREAD_IN };
}

/** How wide the stair itself is (feet), from its box: a spiral, from its pole to its rim. */
export function stairWidth(f: Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "well" | "risers">>): number {
  if (f.kind === "stair-spiral") return Math.min(f.width, f.depth) / 2 - POLE_R;
  if (f.kind === "stair") return f.depth;
  if (f.kind === "stair-u") return (f.width - (f.well ?? 0)) / 2;
  // Both legs are the stair's width plus their treads, and the treads add up to a set number.
  return (f.width + f.depth - turnTreads(f.kind as StairKind, stairRisers(f)) * T) / 2;
}

/** What a stair's size is known by (inches): how wide it is, or a spiral, across. */
export function stairSpanIn(f: Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "well" | "risers">>): number {
  return Math.round((f.kind === "stair-spiral" ? Math.min(f.width, f.depth) : stairWidth(f)) * 12);
}

/** The size a stair made another kind keeps: its width, or as near as a spiral comes (and back). */
export function spanAs(f: Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "well" | "risers">>, kind: StairKind): number {
  const span = stairSpanIn(f);
  const spiral = f.kind === "stair-spiral";
  if (spiral === (kind === "stair-spiral")) return span;
  const nearest = (list: number[], x: number) => list.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
  return spiral ? nearest(STAIR_WIDTHS_IN, stairWidth(f) * 12) : nearest(SPIRAL_DIAMETERS_IN, 2 * (span + POLE_IN / 2));
}

/** At least one tread either side of the turn. */
function clampUpper(kind: StairKind, upper: number, r: number): number {
  return Math.max(1, Math.min(turnTreads(kind, r) - 1, Math.round(upper)));
}

/**
 * Where an L or a winder turns: the treads after its landing (or winders), and the most and
 * fewest there can be. Steps up from the landing to the floor above are one more than this: the
 * last riser lands on the floor itself.
 */
export function stairTurn(f: Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "risers">>): {
  upper: number;
  min: number;
  max: number;
  middle: number;
} {
  const kind = f.kind as StairKind;
  const r = stairRisers(f);
  const upper = clampUpper(kind, (f.width - stairWidth(f)) / T, r);
  return { upper, min: 1, max: turnTreads(kind, r) - 1, middle: flightTreads(kind, r) };
}

export type Local = [number, number];

export type StairPlan = {
  /** Its footprint: a box, an L, or a spiral's circle. */
  outline: Local[];
  /** The footprint as convex pieces, for telling what overlaps it. */
  pieces: Local[][];
  /** Every riser, as a line across the flight. The first is its foot; the last, the floor above. */
  risers: [Local, Local][];
  /**
   * Lines inside the footprint that aren't risers: the divider between a U's two flights (or,
   * with a well between them, each flight's inside edge); a spiral's landing's far edge.
   */
  dividers: [Local, Local][];
  /** The line you walk, up the middle from the foot to the top. */
  walk: Local[];
  /** The walk line from the foot up to where the plan's cut crosses it. */
  upPath: Local[];
  /**
   * The part below where a plan is cut, 4' above the floor: the foot of the first flight, up to
   * the break line. Convex.
   */
  below: Local[];
  /** The break line across the first flight, and where it crosses the walk line. */
  breakLine: [Local, Local];
  cut: Local;
  /** The middle of the first riser and of the last, and the way out from each (unit vectors). */
  foot: { at: Local; out: Local };
  head: { at: Local; out: Local };
  /** Its railings, each down its middle, from the foot to the head. */
  rails: Local[][];
  /** A spiral's center pole: its radius. */
  pole?: number;
  /**
   * Its flared bottom step, where it runs out past the sides: each round end as a convex outline
   * (also among `pieces`), the edges to draw (the outline less the side of the flight), and
   * the stretches of the flight's sides not drawn: beside the bottom step, which runs on into the
   * round.
   */
  flares: { fills: Local[][]; lines: Local[][]; open: [Local, Local][] };
};

/** A flared bottom step's round end, past the side of the flight: its radius. */
const FLARE_R_FT = 8 / 12;

/** A plan is cut 4' above the floor: about six and a half risers up. */
const CUT_TREADS = 6.5;

/**
 * A line `d` to the left of a path (as you walk it: on the sheet, y runs down), its corners
 * mitred, as a railing follows the side of a flight round a landing.
 */
export function offsetPath(path: Local[], d: number): Local[] {
  const left = (a: Local, b: Local): Local => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  };
  return path.map((p, i) => {
    const before = i > 0 ? left(path[i - 1], p) : null;
    const after = i < path.length - 1 ? left(p, path[i + 1]) : null;
    if (!before || !after) {
      const n = (before ?? after)!;
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    }
    const k = d / Math.max(0.2, 1 + before[0] * after[0] + before[1] * after[1]);
    return [p[0] + (before[0] + after[0]) * k, p[1] + (before[1] + after[1]) * k];
  });
}

/** Railings down the sides asked for, left and right as you go up. */
function railsAlong(f: StairShape, walk: Local[], W: number): Local[][] {
  const sides = f.rails === "both" ? [1, -1] : f.rails === "left" ? [1] : f.rails === "right" ? [-1] : [];
  // Mirrored, the stair's own left is the climber's right.
  const flip = f.mirrored ? -1 : 1;
  return sides.map((side) => offsetPath(walk, side * flip * (W / 2 - RAIL_INSET_FT)));
}

/**
 * A stair in plan. A flared bottom step runs out past whichever sides `flareOn` allows (the side
 * on the left of the foot, then the right, unmirrored), where there are no walls in the way:
 * without it, none do.
 */
export function stairPlan(f: StairShape, flareOn: [boolean, boolean] = [false, false]): StairPlan {
  const plan = basePlan(f);
  if (!f.flare || f.kind === "stair-spiral") return plan;
  // The foot: the middle of its first riser, the way up the flight, and across it.
  const F = plan.foot.at;
  const U: Local = [-plan.foot.out[0], -plan.foot.out[1]];
  const A: Local = [-U[1], U[0]];
  const hw = stairWidth(f) / 2;
  const fills: Local[][] = [];
  const open: [Local, Local][] = [];
  // A U's first flight has its second right beside it: it only flares to the outside.
  const sides = ([-1, 1] as const).filter((s, i) => flareOn[i] && !(f.kind === "stair-u" && s === 1));
  for (const s of sides) {
    const pt = (along: number, out: number): Local => [
      F[0] + U[0] * along + A[0] * s * (hw + out),
      F[1] + U[1] * along + A[1] * s * (hw + out),
    ];
    // A half round on the side of the flight, from the corner of the bottom step (its front
    // edge runs on into the round) out and back to the side, past the first riser.
    const R = FLARE_R_FT;
    open.push([pt(0, 0), pt(T, 0)]);
    fills.push(
      Array.from({ length: 25 }, (_, k) => {
        const a = (Math.PI * k) / 24;
        return pt(R - R * Math.cos(a), R * Math.sin(a));
      })
    );
  }
  // A railing on a flared side stops half a tread up from the first riser, by the round, as it
  // would at a newel there.
  const rails = plan.rails.map((rail) => {
    const side = Math.sign((rail[0][0] - F[0]) * A[0] + (rail[0][1] - F[1]) * A[1]);
    return sides.includes(side as -1 | 1) ? trimStart(rail, 1.5 * T) : rail;
  });
  return { ...plan, rails, pieces: [...plan.pieces, ...fills], flares: { fills, lines: fills, open } };
}

/** A path with its first `d` taken off. */
function trimStart(path: Local[], d: number): Local[] {
  let left = d;
  for (let i = 0; i < path.length - 1; i++) {
    const [p, q] = [path[i], path[i + 1]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > left) {
      const t = left / len;
      return [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], ...path.slice(i + 1)];
    }
    left -= len;
  }
  return path.slice(-1);
}

function basePlan(f: StairShape): StairPlan {
  const kind = f.kind as StairKind;
  if (kind === "stair-spiral") return spiralPlan(f);
  const W = stairWidth(f);
  const r = stairRisers(f);
  // Treads in the first flight: the cut falls in it (it's 6 1/2 risers up, or just short of the
  // turn when the turn comes sooner).
  const n = turnsCorner(kind) ? turnTreads(kind, r) - stairTurn(f).upper : flightTreads(kind, r);
  // The break line slants across the flight, as it's drawn by hand.
  const slant = W * 0.28;
  const cutAt = Math.min(CUT_TREADS, n - 0.5) * T;

  if (kind === "stair") {
    const L = f.width / 2;
    const H = f.depth / 2;
    const b = -L + cutAt;
    const walk: Local[] = [[-L, 0], [L, 0]];
    return {
      outline: [[-L, -H], [L, -H], [L, H], [-L, H]],
      pieces: [[[-L, -H], [L, -H], [L, H], [-L, H]]],
      risers: Array.from({ length: n + 1 }, (_, k) => [[-L + k * T, -H], [-L + k * T, H]] as [Local, Local]),
      dividers: [],
      walk,
      upPath: [walk[0], [b, 0]],
      below: [[-L, -H], [b + slant, -H], [b - slant, H], [-L, H]],
      breakLine: [[b + slant, -H], [b - slant, H]],
      cut: [b, 0],
      foot: { at: [-L, 0], out: [-1, 0] },
      head: { at: [L, 0], out: [1, 0] },
      rails: railsAlong(f, walk, W),
      flares: { fills: [], lines: [], open: [] },
    };
  }

  if (kind === "stair-u") {
    // Up the left flight, round the landing at the back, and up the right. With a well, the
    // flights stand apart, open between them from the landing to the front. With an odd tread,
    // the second flight is a step shorter, and the floor above comes out over the rest.
    const X = f.width / 2;
    const D = f.depth / 2;
    const left = -X + W;
    const right = X - W;
    const landing = -D + W;
    const m = r - 2 - n;
    const top = landing + m * T;
    const b = D - cutAt;
    const walk: Local[] = [[-X + W / 2, D], [-X + W / 2, -D + W / 2], [X - W / 2, -D + W / 2], [X - W / 2, top]];
    const short = top < D - 1e-6;
    return {
      outline: short
        ? [[-X, -D], [X, -D], [X, top], [right, top], [right, D], [-X, D]]
        : [[-X, -D], [X, -D], [X, D], [-X, D]],
      pieces: short
        ? [[[-X, -D], [right, -D], [right, D], [-X, D]], [[right, -D], [X, -D], [X, top], [right, top]]]
        : [[[-X, -D], [X, -D], [X, D], [-X, D]]],
      risers: [
        ...Array.from({ length: n + 1 }, (_, k) => [[-X, D - k * T], [left, D - k * T]] as [Local, Local]),
        ...Array.from({ length: m + 1 }, (_, k) => [[right, landing + k * T], [X, landing + k * T]] as [Local, Local]),
      ],
      dividers:
        right - left > 1e-6
          ? [[[left, landing], [left, D]], [[right, landing], [right, top]]]
          : // (Short, the outline's notch runs down the rest of it.)
            [[[left, landing], [left, short ? top : D]]],
      walk,
      upPath: [walk[0], [-X + W / 2, b]],
      below: [[-X, D], [left, D], [left, b - slant], [-X, b + slant]],
      breakLine: [[-X, b + slant], [left, b - slant]],
      cut: [-X + W / 2, b],
      foot: { at: [-X + W / 2, D], out: [0, 1] },
      head: { at: [X - W / 2, top], out: [0, 1] },
      rails: railsAlong(f, walk, W),
      flares: { fills: [], lines: [], open: [] },
    };
  }

  // An L, its landing (or its winders) in the back left corner: up the left side, then across
  // the back. The legs are as long as their flights: `n` treads up the side, `m` across the back.
  const X = f.width / 2;
  const Y = f.depth / 2;
  const m = turnTreads(kind, r) - n;
  const innerU = -X + W;
  const innerV = -Y + W;
  const b = Y - cutAt;
  const risers: [Local, Local][] = Array.from({ length: n + 1 }, (_, k) => [[-X, Y - k * T], [innerU, Y - k * T]] as [Local, Local]);
  if (kind === "stair-winder") {
    // Three winders fan round the inside corner, a third of the turn each.
    const tan = Math.tan(Math.PI / 6);
    risers.push([[innerU, innerV], [-X, innerV - W * tan]], [[innerU, innerV], [innerU - W * tan, -Y]]);
  }
  for (let k = 0; k <= m; k++) risers.push([[innerU + k * T, -Y], [innerU + k * T, innerV]]);
  const walk: Local[] = [[-X + W / 2, Y], [-X + W / 2, -Y + W / 2], [X, -Y + W / 2]];
  return {
    outline: [[-X, -Y], [X, -Y], [X, innerV], [innerU, innerV], [innerU, Y], [-X, Y]],
    pieces: [
      [[-X, -Y], [innerU, -Y], [innerU, Y], [-X, Y]],
      [[innerU, -Y], [X, -Y], [X, innerV], [innerU, innerV]],
    ],
    risers,
    dividers: [],
    walk,
    upPath: [walk[0], [-X + W / 2, b]],
    below: [[-X, Y], [innerU, Y], [innerU, b - slant], [-X, b + slant]],
    breakLine: [[-X, b + slant], [innerU, b - slant]],
    cut: [-X + W / 2, b],
    foot: { at: [-X + W / 2, Y], out: [0, 1] },
    head: { at: [X, -Y + W / 2], out: [1, 0] },
    rails: railsAlong(f, walk, W),
    flares: { fills: [], lines: [], open: [] },
  };
}

/**
 * A spiral: treads wound round a pole, climbing clockwise (on the sheet) from the left side,
 * where you step on from the front. Twelve treads make a full turn; the top one is the landing,
 * a quarter of the circle, level with the floor above. Its railing runs round the outside.
 */
function spiralPlan(f: StairShape): StairPlan {
  const R = Math.min(f.width, f.depth) / 2;
  const r = stairRisers(f);
  const n = r - 1;
  const step = (SPIRAL_TREAD_DEG * Math.PI) / 180;
  const a0 = Math.PI;
  const head = a0 + n * step;
  const polar = (rad: number, a: number): Local => [Math.cos(a) * rad, Math.sin(a) * rad];
  const arc = (rad: number, from: number, to: number): Local[] => {
    const k = Math.max(2, Math.ceil(Math.abs(to - from) / (Math.PI / 24)));
    return Array.from({ length: k + 1 }, (_, i) => polar(rad, from + ((to - from) * i) / k));
  };
  const circle = arc(R, 0, Math.PI * 2).slice(0, -1);
  // The walk line, on the treads halfway out; the cut, about five and a half steps up (a
  // spiral's are taller), so what's under it is less than half the circle.
  const mid = (POLE_R + R) / 2;
  const cut = a0 + Math.min(5.5, n - 0.5) * step;
  const slant = 0.1;
  const tangent = (a: number): Local => [-Math.sin(a), Math.cos(a)];
  return {
    outline: circle,
    pieces: [circle],
    risers: Array.from({ length: n + 1 }, (_, k) => [polar(POLE_R, a0 + k * step), polar(R, a0 + k * step)] as [Local, Local]),
    dividers: [[polar(POLE_R, head + Math.PI / 2), polar(R, head + Math.PI / 2)]],
    walk: arc(mid, a0, head),
    upPath: arc(mid, a0, cut),
    below: [[0, 0], ...arc(R, a0, cut - slant), polar(POLE_R, cut + slant)],
    breakLine: [polar(POLE_R, cut + slant), polar(R, cut - slant)],
    cut: polar(mid, cut),
    foot: { at: polar(mid, a0), out: [-tangent(a0)[0], -tangent(a0)[1]] },
    head: { at: polar(mid, head), out: tangent(head) },
    rails: [arc(R - RAIL_INSET_FT, a0, head)],
    pole: POLE_R,
    flares: { fills: [], lines: [], open: [] },
  };
}

/**
 * The same stair climbed the other way, on the same footprint. A straight stair, a U or a spiral
 * swaps ends (or sides, or which way it winds); an L is mirrored across its corner, so its
 * landing stays where it is.
 */
export function reverseStair(f: Pick<Fixture, "kind" | "rotation" | "mirrored">): Pick<Fixture, "rotation" | "mirrored"> {
  const mirrored = !f.mirrored;
  if (!turnsCorner(f.kind)) return { rotation: f.rotation, mirrored };
  return { rotation: (((f.rotation + (f.mirrored ? 90 : 270)) % 360) + 360) % 360, mirrored };
}
