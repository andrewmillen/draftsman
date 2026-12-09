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

const T = TREAD_IN / 12;

/**
 * Treads in each flight. Fourteen risers make thirteen level steps up: all treads on a straight
 * stair; a landing and twelve treads on an L or a U; three winders and ten treads on a winder.
 */
function flightTreads(kind: StairKind): number {
  return kind === "stair" ? RISERS - 1 : kind === "stair-winder" ? (RISERS - 4) / 2 : (RISERS - 2) / 2;
}

/** The box a stair of this width takes up, in inches: across its back, and back to front. */
export function stairSizeIn(kind: StairKind, widthIn: number): { widthIn: number; depthIn: number } {
  const run = flightTreads(kind) * TREAD_IN;
  if (kind === "stair") return { widthIn: run, depthIn: widthIn };
  if (kind === "stair-u") return { widthIn: widthIn * 2, depthIn: widthIn + run };
  return { widthIn: widthIn + run, depthIn: widthIn + run };
}

/** How wide the stair itself is (feet), from its box. */
export function stairWidth(f: Pick<Fixture, "kind" | "width" | "depth">): number {
  if (f.kind === "stair") return f.depth;
  if (f.kind === "stair-u") return f.width / 2;
  return f.width - flightTreads(f.kind as StairKind) * T;
}

export type Local = [number, number];

export type StairPlan = {
  /** Its footprint: a box, or an L. */
  outline: Local[];
  /** The footprint as convex pieces, for telling what overlaps it. */
  pieces: Local[][];
  /** Every riser, as a line across the flight. The first is its foot; the last, the floor above. */
  risers: [Local, Local][];
  /** Lines inside the footprint that aren't risers: the divider between a U's two flights. */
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

export function stairPlan(f: Pick<Fixture, "kind" | "width" | "depth">): StairPlan {
  const kind = f.kind as StairKind;
  const W = stairWidth(f);
  const n = flightTreads(kind);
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
    const D = f.depth / 2;
    const landing = -D + W;
    const b = D - cutAt;
    return {
      outline: [[-W, -D], [W, -D], [W, D], [-W, D]],
      pieces: [[[-W, -D], [W, -D], [W, D], [-W, D]]],
      risers: [
        ...Array.from({ length: n + 1 }, (_, k) => [[-W, D - k * T], [0, D - k * T]] as [Local, Local]),
        ...Array.from({ length: n + 1 }, (_, k) => [[0, landing + k * T], [W, landing + k * T]] as [Local, Local]),
      ],
      dividers: [[[0, landing], [0, D]]],
      walk: [[-W / 2, D], [-W / 2, -D + W / 2], [W / 2, -D + W / 2], [W / 2, D]],
      below: [[-W, D], [0, D], [0, b - slant], [-W, b + slant]],
      breakLine: [[-W, b + slant], [0, b - slant]],
      cut: [-W / 2, b],
      foot: { at: [-W / 2, D], out: [0, 1] },
      head: { at: [W / 2, D], out: [0, 1] },
    };
  }

  // An L, its landing (or its winders) in the back left corner: up the left side, then across the back.
  const H = f.width / 2;
  const inner = -H + W;
  const b = H - cutAt;
  const risers: [Local, Local][] = Array.from({ length: n + 1 }, (_, k) => [[-H, H - k * T], [inner, H - k * T]] as [Local, Local]);
  if (kind === "stair-winder") {
    // Three winders fan round the inside corner, a third of the turn each.
    const tan = Math.tan(Math.PI / 6);
    risers.push([[inner, inner], [-H, inner - W * tan]], [[inner, inner], [inner - W * tan, -H]]);
  }
  for (let k = 0; k <= n; k++) risers.push([[inner + k * T, -H], [inner + k * T, inner]]);
  return {
    outline: [[-H, -H], [H, -H], [H, inner], [inner, inner], [inner, H], [-H, H]],
    pieces: [
      [[-H, -H], [inner, -H], [inner, H], [-H, H]],
      [[inner, -H], [H, -H], [H, inner], [inner, inner]],
    ],
    risers,
    dividers: [],
    walk: [[-H + W / 2, H], [-H + W / 2, -H + W / 2], [H, -H + W / 2]],
    below: [[-H, H], [inner, H], [inner, b - slant], [-H, b + slant]],
    breakLine: [[-H, b + slant], [inner, b - slant]],
    cut: [-H + W / 2, b],
    foot: { at: [-H + W / 2, H], out: [0, 1] },
    head: { at: [H, -H + W / 2], out: [1, 0] },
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
