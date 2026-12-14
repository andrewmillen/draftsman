import type { Floor, Wall } from "./types";
import { pointAlongSegment, wallPolygon } from "./geometry";
import { bayDepth } from "./catalog";
import { wallEnds } from "./wallAxis";
import { isRoomLine } from "./wallTypes";
import { fixturePoint, outsideChimney, sharedChimneys } from "./fixtures";

/**
 * Exterior dimension strings, laid out the way a residential plan is dimensioned for the
 * framer. Each side of the house gets up to three strings, stepping outward:
 *
 *   1. Openings: corners, partitions and the centerlines of doors and windows.
 *   2. Walls: every corner and jog, and where interior walls meet the outside wall.
 *   3. Overall: outside face to outside face.
 *
 * A string is skipped when it would just repeat the one outside it.
 */

export type DimensionSide = "top" | "bottom" | "left" | "right";

export type DimensionString = {
  side: DimensionSide;
  /** The building's outside face on this side (feet, along the cross axis). */
  face: number;
  /**
   * The outermost point of anything built out from this side (a bay window), or the face if
   * nothing is: the strings start beyond it. Swings don't count; they're drawn over.
   */
  clear: number;
  /** Positions (feet, along the side) of each string's ticks, innermost string first. */
  tiers: number[][];
  /** One extension line per tick position: from the feature it measures out to its outermost string. */
  extensions: { along: number; from: number; tier: number }[];
};

const EPS = 1e-4;
/** Ticks closer than this (feet) are the same point. */
const MERGE = 1 / 48;

export function computeDimensionStrings(floor: Floor, below: Floor[] = []): DimensionString[] {
  // Room lines aren't built, so the framer has nothing to measure to.
  const walls = floor.walls
    .filter((wall) => !isRoomLine(wall))
    .map((wall) => {
      const [start, end] = wallEnds(floor, wall);
      return start && end ? { wall, start, end } : null;
    })
    .filter((w): w is { wall: Wall; start: { x: number; y: number }; end: { x: number; y: number } } => w !== null);
  if (walls.length === 0) return [];

  const corners = walls.flatMap(({ start, end, wall }) => wallPolygon(start, end, wall.thickness));
  const minX = Math.min(...corners.map((p) => p.x));
  const maxX = Math.max(...corners.map((p) => p.x));
  const minY = Math.min(...corners.map((p) => p.y));
  const maxY = Math.max(...corners.map((p) => p.y));
  const maxThickness = Math.max(...walls.map((w) => w.wall.thickness));
  // Chimneys standing outside, this floor's and those rising past it from the floors below:
  // the corners of each, outside the wall.
  const stacks = [floor, ...below].flatMap((fl) => {
    const shared = sharedChimneys(fl.fixtures);
    return fl.fixtures.flatMap((f) => {
      const stack = outsideChimney(fl, f, shared.has(f.id));
      if (!stack) return [];
      const W = f.width / 2;
      return [[fixturePoint(f, -W, stack.far), fixturePoint(f, W, stack.far), fixturePoint(f, -W, stack.outside), fixturePoint(f, W, stack.outside)]];
    });
  });

  // Where a room line meets a wall, the wall is split in two but carries straight on: no
  // corner, nothing for the framer to measure to.
  const lineNodes = new Set(floor.walls.filter(isRoomLine).flatMap((w) => [w.startNodeId, w.endNodeId]));
  const seams = new Set(
    [...lineNodes].filter((nodeId) => {
      const here = walls.filter(({ wall }) => wall.startNodeId === nodeId || wall.endNodeId === nodeId);
      if (here.length !== 2) return false;
      const [p, q] = here.map(({ start, end }) => {
        const len = Math.hypot(end.x - start.x, end.y - start.y) || 1;
        return { x: (end.x - start.x) / len, y: (end.y - start.y) / len };
      });
      return Math.abs(p.x * q.x + p.y * q.y) > 0.999;
    })
  );

  const sides: DimensionSide[] = ["top", "bottom", "left", "right"];
  return sides.flatMap((side) => {
    const horizontal = side === "top" || side === "bottom";
    const outward = side === "top" || side === "left" ? -1 : 1;
    const along = (p: { x: number; y: number }) => (horizontal ? p.x : p.y);
    const cross = (p: { x: number; y: number }) => (horizontal ? p.y : p.x);
    const face = horizontal ? (outward < 0 ? minY : maxY) : outward < 0 ? minX : maxX;
    const [lo, hi] = horizontal ? [minX, maxX] : [minY, maxY];

    // Walls running along this side.
    const parallel = walls
      .filter(({ start, end }) => Math.abs(cross(start) - cross(end)) < EPS)
      .map((w) => ({
        ...w,
        c: cross(w.start),
        a0: Math.min(along(w.start), along(w.end)),
        a1: Math.max(along(w.start), along(w.end)),
      }));

    // The ones you'd see looking at this side of the house: nothing else parallel stands in
    // front of them.
    const hidden = (at: number, c: number, self: unknown) =>
      parallel.some((o) => o !== self && (o.c - c) * outward > EPS && o.a0 - EPS <= at && at <= o.a1 + EPS);
    const facing = parallel.filter((w) => {
      const inset = Math.min(0.5, (w.a1 - w.a0) / 4);
      return [w.a0 + inset, (w.a0 + w.a1) / 2, w.a1 - inset].some((at) => !hidden(at, w.c, w));
    });
    if (facing.length === 0) return [];

    // Each tick remembers where its feature is, so its extension line can start there.
    const features = new Map<number, number>();
    const addFeature = (at: number, from: number) => {
      const key = [...features.keys()].find((k) => Math.abs(k - at) < MERGE) ?? at;
      const prev = features.get(key);
      if (prev === undefined || (from - prev) * outward > 0) features.set(key, from);
      return key;
    };

    const wallStops: number[] = [];
    const openingStops: number[] = [];
    let clear = face;
    for (const w of facing) {
      const outerFace = w.c + (outward * w.wall.thickness) / 2;
      for (const [nodeId, p] of [
        [w.wall.startNodeId, w.start],
        [w.wall.endNodeId, w.end],
      ] as const) {
        if (!seams.has(nodeId)) wallStops.push(addFeature(along(p), outerFace));
      }
      for (const o of floor.openings) {
        if (o.wallId !== w.wall.id) continue;
        // A bay built out this way: its centerline is measured from its front.
        let from = outerFace;
        if (o.kind === "window" && o.windowStyle === "bay") {
          const len = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) || 1;
          // The wall's normal is (-dy, dx); the bay projects along it times its swing.
          const normalCross = horizontal ? (w.end.x - w.start.x) / len : -(w.end.y - w.start.y) / len;
          if (normalCross * (o.swing ?? 1) * outward > 0) {
            from = outerFace + outward * bayDepth(o.width);
            if ((from - clear) * outward > 0) clear = from;
          }
        }
        openingStops.push(addFeature(along(pointAlongSegment(w.start, w.end, o.offset)), from));
      }
    }

    // A deck or porch built onto this side: the strings go out past it, clear of its drawing.
    // (A patio or path is flatwork on the ground, dimensioned on its own.)
    for (const o of floor.outdoors ?? []) {
      if (o.kind !== "deck" && o.kind !== "porch") continue;
      const a = o.points.map(along);
      const c = o.points.map(cross);
      const overlaps = Math.min(...a) < hi - EPS && Math.max(...a) > lo + EPS;
      const near = Math.min(...c.map((v) => (v - face) * outward));
      const far = Math.max(...c.map((v) => (v - face) * outward));
      if (overlaps && near < 1 && far > 0 && (face + outward * far - clear) * outward > 0) {
        clear = face + outward * far;
      }
    }

    // Likewise a chimney standing outside this side.
    for (const pts of stacks) {
      const a = pts.map(along);
      const c = pts.map(cross);
      const overlaps = Math.min(...a) < hi - EPS && Math.max(...a) > lo + EPS;
      const near = Math.min(...c.map((v) => (v - face) * outward));
      const far = Math.max(...c.map((v) => (v - face) * outward));
      if (overlaps && near < 1 && far > 0 && (face + outward * far - clear) * outward > 0) {
        clear = face + outward * far;
      }
    }

    // The overall ends are the outside corners. Corner nodes sit half a wall in from them, so
    // fold those into the ends rather than ticking a few inches of wall thickness.
    const nearEnd = (at: number) => at - lo < maxThickness / 2 + MERGE || hi - at < maxThickness / 2 + MERGE;
    const endFeature = (end: number) => {
      const near = [...features.entries()].filter(([k]) => Math.abs(k - end) < maxThickness / 2 + MERGE);
      return near.length ? near.reduce((best, [, from]) => ((from - best) * outward > 0 ? from : best), near[0][1]) : face;
    };
    const ends = [lo, hi];
    const inner = (stops: number[]) => stops.filter((s) => !nearEnd(s));
    const withEnds = (stops: number[]) => dedupe([lo, ...stops, hi]);

    const wallsTier = withEnds(inner(wallStops));
    const openingsTier = withEnds([...inner(wallStops), ...inner(openingStops)]);
    const tiers = [
      openingsTier.length > wallsTier.length ? openingsTier : null,
      wallsTier.length > 2 ? wallsTier : null,
      ends,
    ].filter((t): t is number[] => t !== null);

    const extensions = new Map<number, { along: number; from: number; tier: number }>();
    tiers.forEach((tier, i) =>
      tier.forEach((at) => {
        const from = at === lo || at === hi ? endFeature(at) : (features.get(at) ?? face);
        extensions.set(at, { along: at, from, tier: i });
      })
    );

    return [{ side, face, clear, tiers, extensions: [...extensions.values()] }];
  });
}

function dedupe(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] >= MERGE);
}
