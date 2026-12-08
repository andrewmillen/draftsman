import type { Floor, Point } from "./types";
import { fixtureAxes, fixturePoint, sideReach, wallGap } from "./fixtures";
import { wallShifts } from "./wallAxis";

/** Feet: how exactly something has to sit on a wall's old face to count as placed against it. */
const ON_FACE = 1e-4;

type MovedWall = { a: Point; dir: Point; normal: Point; len: number; half: number; shift: Point };

/**
 * Brings a floor saved before walls sat flush with the thicker wall they carry on from (see
 * wallAxis) up to date: a counter traced along a wall that has moved over, or a fixture stood
 * against one, moves over with it. Anything not exactly on such a wall's old face is left alone.
 */
export function reseatOnMovedWalls(floor: Floor): Floor {
  const shifts = wallShifts(floor);
  const moved: MovedWall[] = [];
  for (const wall of floor.walls) {
    const shift = shifts.get(wall.id);
    const a = floor.nodes[wall.startNodeId]?.point;
    const b = floor.nodes[wall.endNodeId]?.point;
    if (!shift || !a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    moved.push({ a, dir, normal: { x: -dir.y, y: dir.x }, len, half: wall.thickness / 2, shift });
  }
  if (moved.length === 0) return floor;

  /**
   * How far the wall that `p` sat against has moved: `p` on either of its old faces, or, with
   * `toward` (a unit vector from `p` to the wall), `gap` off the face on that side.
   */
  const shiftAt = (p: Point, toward?: Point, gap = 0): Point | null => {
    for (const w of moved) {
      const rel = { x: p.x - w.a.x, y: p.y - w.a.y };
      const along = rel.x * w.dir.x + rel.y * w.dir.y;
      if (along < -ON_FACE || along > w.len + ON_FACE) continue;
      const across = rel.x * w.normal.x + rel.y * w.normal.y;
      if (toward) {
        const square = toward.x * w.normal.x + toward.y * w.normal.y;
        if (Math.abs(Math.abs(square) - 1) > 1e-6) continue;
        if (Math.abs(across + Math.sign(square) * (w.half + gap)) > ON_FACE) continue;
      } else if (Math.abs(Math.abs(across) - w.half) > ON_FACE) continue;
      return w.shift;
    }
    return null;
  };

  let changed = false;
  const counters = floor.counters.map((counter) => {
    let touched = false;
    const points = counter.points.map((p) => {
      const shift = shiftAt(p);
      if (!shift) return p;
      touched = true;
      return { x: p.x + shift.x, y: p.y + shift.y };
    });
    if (!touched) return counter;
    const tidy = withoutStraightPoints(points);
    if (tidy.length < 2) return counter;
    changed = true;
    return { ...counter, points: tidy };
  });

  const fixtures = floor.fixtures.map((f) => {
    if (f.kind === "island") return f;
    const { across, facing } = fixtureAxes(f.rotation);
    const side = sideReach(f.kind, f.width);
    const edges: [Point, Point, number][] = [
      [fixturePoint(f, 0, -f.depth / 2), { x: -facing.x, y: -facing.y }, wallGap(f.kind)],
      [fixturePoint(f, -side, 0), { x: -across.x, y: -across.y }, 0],
      [fixturePoint(f, side, 0), across, 0],
    ];
    let center = f.center;
    for (const [at, toward, gap] of edges) {
      const shift = shiftAt(at, toward, gap);
      if (shift) center = { x: center.x + shift.x, y: center.y + shift.y };
    }
    if (center === f.center) return f;
    changed = true;
    return { ...f, center };
  });

  return changed ? { ...floor, counters, fixtures } : floor;
}

/** A run's points without repeats or points partway along a straight stretch (where a jog in the wall closed up). */
function withoutStraightPoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1e-6) continue;
    out.push(p);
  }
  return out.filter((p, i) => {
    if (i === 0 || i === out.length - 1) return true;
    const a = out[i - 1];
    const b = out[i + 1];
    const cross = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
    const dot = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y);
    return Math.abs(cross) > 1e-6 || dot < 0;
  });
}
