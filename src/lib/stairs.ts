import type { Fixture, FixtureKind } from "./types";

/**
 * Stairs. One is placed like a fixture (a box against a wall, turned and flipped the same way),
 * and climbs from the floor it's drawn on to the floor above, where it shows again as the way
 * down, in its opening.
 *
 * Everything here is in the stair's own coordinates, before any mirroring: `u` across its box
 * and `v` from its back to its front, in feet from its middle (see fixtures.ts).
 */

export type StairKind = "stair" | "stair-l" | "stair-u" | "stair-winder";
export const STAIR_KINDS: StairKind[] = ["stair", "stair-l", "stair-u", "stair-winder"];

export function isStair(kind: FixtureKind): kind is StairKind {
  return (STAIR_KINDS as FixtureKind[]).includes(kind);
}

/** The shallowest tread code allows (IRC R311.7.5.2). */
export const TREAD_IN = 10;
/** The tallest riser code allows (IRC R311.7.5.1). */
export const MAX_RISER_IN = 7.75;
/**
 * Risers in a flight between floors: 14 climb the 8'-11" from one floor to the next under 8'
 * ceilings (an 8'-1" wall, a 2x10 floor and its subfloor) at 7⅝" each.
 */
export const RISERS = 14;
/** Code minimum is 36" clear; 42" and 48" are generous, and easier to move furniture up. */
export const STAIR_WIDTHS_IN = [36, 42, 48];
/** Clear floor wanted at the foot and the head of a stair, the way it runs (IRC R311.7.6). */
export const LANDING_FT = 3;
/** The open wells a U stair can have between its flights (inches): none, up to two feet. */
export const STAIR_WELLS_IN = [0, 6, 12, 24];

const T = TREAD_IN / 12;

/**
 * Treads in each flight. Fourteen risers make thirteen level steps up: all treads on a straight
 * stair; a landing and twelve treads on an L or a U; three winders and ten treads on a winder.
 */
function flightTreads(kind: StairKind): number {
  return kind === "stair" ? RISERS - 1 : kind === "stair-winder" ? (RISERS - 4) / 2 : (RISERS - 2) / 2;
}

/** Whether a stair turns a corner on the way up: an L or a winder. */
export function turnsCorner(kind: FixtureKind): kind is "stair-l" | "stair-winder" {
  return kind === "stair-l" || kind === "stair-winder";
}

/** Treads on an L or a winder, both flights together: they're split either side of the turn. */
function turnTreads(kind: StairKind): number {
  return flightTreads(kind) * 2;
}

/**
 * The box a stair of this width takes up, in inches: across its back, and back to front. An L
 * or a winder turns halfway up unless `upper` says how many treads come after the turn: its
 * first flight runs back to front, its second across the back, so moving the turn up the stair
 * lengthens one leg of its box and shortens the other.
 */
export function stairSizeIn(kind: StairKind, widthIn: number, upper?: number, wellIn = 0): { widthIn: number; depthIn: number } {
  const run = flightTreads(kind) * TREAD_IN;
  if (kind === "stair") return { widthIn: run, depthIn: widthIn };
  if (kind === "stair-u") return { widthIn: widthIn * 2 + wellIn, depthIn: widthIn + run };
  const after = clampUpper(kind, upper ?? flightTreads(kind));
  return { widthIn: widthIn + after * TREAD_IN, depthIn: widthIn + (turnTreads(kind) - after) * TREAD_IN };
}

/** How wide the stair itself is (feet), from its box. */
export function stairWidth(f: Pick<Fixture, "kind" | "width" | "depth" | "well">): number {
  if (f.kind === "stair") return f.depth;
  if (f.kind === "stair-u") return (f.width - (f.well ?? 0)) / 2;
  // Both legs are the stair's width plus their treads, and the treads add up to a set number.
  return (f.width + f.depth - turnTreads(f.kind as StairKind) * T) / 2;
}

/** At least one tread either side of the turn. */
function clampUpper(kind: StairKind, upper: number): number {
  return Math.max(1, Math.min(turnTreads(kind) - 1, Math.round(upper)));
}

/**
 * Where an L or a winder turns: the treads after its landing (or winders), and the most and
 * fewest there can be. Steps up from the landing to the floor above are one more than this: the
 * last riser lands on the floor itself.
 */
export function stairTurn(f: Pick<Fixture, "kind" | "width" | "depth">): { upper: number; min: number; max: number; middle: number } {
  const kind = f.kind as StairKind;
  const upper = clampUpper(kind, (f.width - stairWidth(f)) / T);
  return { upper, min: 1, max: turnTreads(kind) - 1, middle: flightTreads(kind) };
}

export type Local = [number, number];

export type StairPlan = {
  /** Its footprint: a box, or an L. */
  outline: Local[];
  /** The footprint as convex pieces, for telling what overlaps it. */
  pieces: Local[][];
  /** Every riser, as a line across the flight. The first is its foot; the last, the floor above. */
  risers: [Local, Local][];
  /** Lines inside the footprint that aren't risers: the divider between a U's two flights (or, with a well between them, each flight's inside edge). */
  dividers: [Local, Local][];
  /** The line you walk, up the middle from the foot to the top. */
  walk: Local[];
  /**
   * The part below where a plan is cut, 4' above the floor: the foot of the first flight, up to
   * the break line.
   */
  below: Local[];
  /** The break line across the first flight, and where it crosses the walk line. */
  breakLine: [Local, Local];
  cut: Local;
  /** The middle of the first riser and of the last, and the way out from each (unit vectors). */
  foot: { at: Local; out: Local };
  head: { at: Local; out: Local };
};

/** A plan is cut 4' above the floor: about six and a half risers up. */
const CUT_TREADS = 6.5;

export function stairPlan(f: Pick<Fixture, "kind" | "width" | "depth" | "well">): StairPlan {
  const kind = f.kind as StairKind;
  const W = stairWidth(f);
  // Treads in the first flight: the cut falls in it (it's 6 1/2 risers up, or just short of the
  // turn when the turn comes sooner).
  const n = turnsCorner(kind) ? turnTreads(kind) - stairTurn(f).upper : flightTreads(kind);
  // The break line slants across the flight, as it's drawn by hand.
  const slant = W * 0.28;
  const cutAt = Math.min(CUT_TREADS, n - 0.5) * T;

  if (kind === "stair") {
    const L = f.width / 2;
    const H = f.depth / 2;
    const b = -L + cutAt;
    return {
      outline: [[-L, -H], [L, -H], [L, H], [-L, H]],
      pieces: [[[-L, -H], [L, -H], [L, H], [-L, H]]],
      risers: Array.from({ length: n + 1 }, (_, k) => [[-L + k * T, -H], [-L + k * T, H]] as [Local, Local]),
      dividers: [],
      walk: [[-L, 0], [L, 0]],
      below: [[-L, -H], [b + slant, -H], [b - slant, H], [-L, H]],
      breakLine: [[b + slant, -H], [b - slant, H]],
      cut: [b, 0],
      foot: { at: [-L, 0], out: [-1, 0] },
      head: { at: [L, 0], out: [1, 0] },
    };
  }

  if (kind === "stair-u") {
    // Up the left flight, round the landing at the back, and up the right. With a well, the
    // flights stand apart, open between them from the landing to the front.
    const X = f.width / 2;
    const D = f.depth / 2;
    const left = -X + W;
    const right = X - W;
    const landing = -D + W;
    const b = D - cutAt;
    return {
      outline: [[-X, -D], [X, -D], [X, D], [-X, D]],
      pieces: [[[-X, -D], [X, -D], [X, D], [-X, D]]],
      risers: [
        ...Array.from({ length: n + 1 }, (_, k) => [[-X, D - k * T], [left, D - k * T]] as [Local, Local]),
        ...Array.from({ length: n + 1 }, (_, k) => [[right, landing + k * T], [X, landing + k * T]] as [Local, Local]),
      ],
      dividers: right - left > 1e-6 ? [[[left, landing], [left, D]], [[right, landing], [right, D]]] : [[[left, landing], [left, D]]],
      walk: [[-X + W / 2, D], [-X + W / 2, -D + W / 2], [X - W / 2, -D + W / 2], [X - W / 2, D]],
      below: [[-X, D], [left, D], [left, b - slant], [-X, b + slant]],
      breakLine: [[-X, b + slant], [left, b - slant]],
      cut: [-X + W / 2, b],
      foot: { at: [-X + W / 2, D], out: [0, 1] },
      head: { at: [X - W / 2, D], out: [0, 1] },
    };
  }

  // An L, its landing (or its winders) in the back left corner: up the left side, then across
  // the back. The legs are as long as their flights: `n` treads up the side, `m` across the back.
  const X = f.width / 2;
  const Y = f.depth / 2;
  const m = turnTreads(kind) - n;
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
  return {
    outline: [[-X, -Y], [X, -Y], [X, innerV], [innerU, innerV], [innerU, Y], [-X, Y]],
    pieces: [
      [[-X, -Y], [innerU, -Y], [innerU, Y], [-X, Y]],
      [[innerU, -Y], [X, -Y], [X, innerV], [innerU, innerV]],
    ],
    risers,
    dividers: [],
    walk: [[-X + W / 2, Y], [-X + W / 2, -Y + W / 2], [X, -Y + W / 2]],
    below: [[-X, Y], [innerU, Y], [innerU, b - slant], [-X, b + slant]],
    breakLine: [[-X, b + slant], [innerU, b - slant]],
    cut: [-X + W / 2, b],
    foot: { at: [-X + W / 2, Y], out: [0, 1] },
    head: { at: [X, -Y + W / 2], out: [1, 0] },
  };
}

/**
 * The same stair climbed the other way, on the same footprint. A straight stair or a U swaps
 * ends (or sides); an L is mirrored across its corner, so its landing stays where it is.
 */
export function reverseStair(f: Pick<Fixture, "kind" | "rotation" | "mirrored">): Pick<Fixture, "rotation" | "mirrored"> {
  const mirrored = !f.mirrored;
  if (f.kind === "stair" || f.kind === "stair-u") return { rotation: f.rotation, mirrored };
  return { rotation: (((f.rotation + (f.mirrored ? 90 : 270)) % 360) + 360) % 360, mirrored };
}
