import { GRAPHITE, INK, LETTER_SPACING_EM, PAPER, drawInkLine } from "@/lib/drafting";
import type { Fixture, Point } from "@/lib/types";
import { fixturePoint } from "@/lib/fixtures";
import { offsetPath, stairPlan, type Local } from "@/lib/stairs";

/**
 * Which floor a stair is seen from. On the floor it climbs from ("up"), it's drawn to the break
 * line, where the plan's cut passes through it, and dashed beyond, overhead. On the floor it
 * arrives at ("down"), all of it shows, looking down its opening.
 */
export type StairView = "up" | "down";

type Options = {
  toScreen: (p: Point) => Point;
  pxPerFoot: number;
  /** Overrides the ink (blue pencil when selected). */
  color?: string;
  font: string;
  view: StairView;
  /**
   * The outlines (on the plan) of stairs coming up from the floor below. Where one lies under
   * this stair, past the break line, it shows instead of this one's dashes: the plan is cut
   * through this flight, and beyond the cut you look down at the flight below.
   */
  under?: Point[][];
  /**
   * Just the stair, or just its UP/DN lettering (drawn last, so a stair over this one's head
   * doesn't paint over it), or both. Or, seen from below, its two halves apart: "cut", what's
   * under the plan's cut (its lettering too), drawn with the walls; and "overhead", the dashes
   * beyond the break line, drawn over everything on the floor, as anything overhead is. Under the
   * high end of a flight there's floor, and whatever's on it (a closet, a desk) shows.
   */
  part?: "all" | "body" | "label" | "cut" | "overhead";
  /** Which sides its flared bottom steps run out to (see stairFlareSides): none, unless said. */
  flare?: [boolean, boolean];
};

/** The stretch of a segment (as fractions along it) inside a convex polygon, edges included. */
function insideConvex(a: Local, b: Local, poly: Local[]): [number, number] | null {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    area += x0 * y1 - x1 * y0;
  }
  const sign = area >= 0 ? 1 : -1;
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    // How far inside this edge each end is (a hair's grace, so a line along an edge is inside).
    const side = (p: Local) => sign * ((x1 - x0) * (p[1] - y0) - (y1 - y0) * (p[0] - x0)) + 1e-6;
    const da = side(a);
    const db = side(b);
    if (da < 0 && db < 0) return null;
    if (da < 0) t0 = Math.max(t0, da / (da - db));
    else if (db < 0) t1 = Math.min(t1, da / (da - db));
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : null;
}

const lerp = (a: Local, b: Local, t: number): Local => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** A segment less any stretches of `gaps` that lie along it. */
function openUp(a: Local, b: Local, gaps: [Local, Local][]): [Local, Local][] {
  const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  if (len2 < 1e-12) return [];
  const t = (p: Local) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2;
  const off = (p: Local) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / Math.sqrt(len2);
  let pieces: [number, number][] = [[0, 1]];
  for (const [g0, g1] of gaps) {
    if (off(g0) > 1e-6 || off(g1) > 1e-6) continue;
    const [lo, hi] = [Math.min(t(g0), t(g1)), Math.max(t(g0), t(g1))];
    pieces = pieces.flatMap(([s, e]) => [
      ...(lo > s ? [[s, Math.min(e, lo)] as [number, number]] : []),
      ...(hi < e ? [[Math.max(s, hi), e] as [number, number]] : []),
    ]).filter(([s, e]) => e - s > 1e-6);
  }
  return pieces.map(([s, e]) => [lerp(a, b, s), lerp(a, b, e)]);
}

/**
 * A stair's plan symbol: its treads ruled across between its strings, an arrow up the walk line
 * from the foot, and UP or DN lettered at the arrow's tail.
 */
export function drawStair(
  ctx: CanvasRenderingContext2D,
  f: Fixture,
  { toScreen, pxPerFoot, color, font, view, under = [], part = "all", flare }: Options
) {
  // Looking down from above, its bottom steps are out of sight, down on the floor below.
  const plan = stairPlan(f, view === "up" ? flare : undefined);
  const flip = f.mirrored ? -1 : 1;
  const at = ([u, v]: Local) => toScreen(fixturePoint(f, u * flip, v));
  const ink = color ?? INK;
  const light = color ?? GRAPHITE;
  if (part === "label") return drawLabel(ctx, plan, at, { pxPerFoot, font, view, light });
  // Looking down a stair, it's all there to see: nothing's overhead.
  if (view === "down" && part === "overhead") return;
  const cut = part !== "overhead";
  const overhead = part !== "cut";
  const heavy = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05));
  const fine = heavy * 0.75;

  const fill = (poly: Local[]) => {
    const pts = poly.map(at);
    ctx.save();
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.restore();
  };
  const solid = (a: Local, b: Local, width: number, seed: string, stroke = ink) =>
    drawInkLine(ctx, at(a), at(b), { color: stroke, width, seed: `${f.id}-${seed}`, wobble: 0.2 });
  const dashed = (a: Local, b: Local) => {
    const p = at(a);
    const q = at(b);
    ctx.save();
    ctx.setLineDash([Math.max(3, pxPerFoot * 0.18), Math.max(2, pxPerFoot * 0.12)]);
    ctx.strokeStyle = light;
    ctx.lineWidth = fine;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.restore();
  };

  // What's above the cut, overhead, is drawn everywhere but over a stair coming up from below:
  // that one is what you'd see there. (Clipped out with an even-odd path: the whole canvas, less
  // each stair underneath.)
  const below = view === "up" ? under.filter((o) => o.length >= 3) : [];
  const outsideBelow = (draw: () => void) => {
    if (below.length === 0) return draw();
    ctx.save();
    ctx.beginPath();
    ctx.rect(-1e5, -1e5, 2e5, 2e5);
    for (const outline of below) {
      outline.map(toScreen).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    }
    ctx.clip("evenodd");
    draw();
    ctx.restore();
  };

  // The floor's hatching stops at a stair's treads. Looking down it, that's the whole of it (an
  // opening in this floor); from below, only up to the cut: past it, the floor runs on under the
  // flight overhead.
  if (cut) fill(view === "down" ? plan.outline : plan.below);
  // Flared bottom steps: on the floor, under the cut, so in ink.
  if (cut) {
    plan.flares.fills.forEach(fill);
    plan.flares.lines.forEach((line, i) => {
      for (let k = 0; k < line.length - 1; k++) solid(line[k], line[k + 1], heavy, `f${i}-${k}`);
    });
  }

  const strings: [Local, Local][] = [
    ...plan.outline.flatMap((p, i) => openUp(p, plan.outline[(i + 1) % plan.outline.length], plan.flares.open)),
    ...plan.dividers,
  ];
  const rule = (a: Local, b: Local, width: number, seed: string) => {
    if (view === "down") return solid(a, b, width, seed);
    // Below the cut in ink; above it dashed, as what's overhead is.
    const within = insideConvex(a, b, plan.below);
    if (within && cut) solid(lerp(a, b, within[0]), lerp(a, b, within[1]), width, seed);
    if (!overhead) return;
    outsideBelow(() => {
      if (!within) return dashed(a, b);
      if (within[0] > 1e-6) dashed(a, lerp(a, b, within[0]));
      if (within[1] < 1 - 1e-6) dashed(lerp(a, b, within[1]), b);
    });
  };
  plan.risers.forEach(([a, b], i) => rule(a, b, fine, `r${i}`));
  strings.forEach(([a, b], i) => rule(a, b, heavy, `s${i}`));
  // A railing: a narrow double line inside the side of the flight.
  plan.rails.forEach((rail, i) =>
    [-0.06, 0.06].forEach((d, j) => {
      const line = offsetPath(rail, d);
      for (let k = 0; k < line.length - 1; k++) rule(line[k], line[k + 1], fine * 0.8, `g${i}-${j}-${k}`);
    })
  );
  if (!cut) return;

  // A spiral's pole runs up through the cut, so it's cut too: solid.
  if (plan.pole) {
    const c = at([0, 0]);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1.5, plan.pole * pxPerFoot), 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.restore();
  }

  if (view === "up") {
    // The break line: a slant across the flight with a kink in it, run a little past each string.
    const [a, b] = plan.breakLine;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d: Local = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n: Local = [-d[1], d[0]];
    const mid = lerp(a, b, 0.5);
    const along = (p: Local, k: number, h = 0): Local => [p[0] + d[0] * k + n[0] * h, p[1] + d[1] * k + n[1] * h];
    const kink = Math.min(0.2, len * 0.12);
    const pts = [along(a, -0.15), along(mid, -kink), along(mid, -kink * 0.3, kink * 0.8), along(mid, kink * 0.3, -kink * 0.8), along(mid, kink), along(b, 0.15)];
    for (let i = 0; i < pts.length - 1; i++) solid(pts[i], pts[i + 1], fine * 1.15, `b${i}`);
  }

  // The arrow: from the foot to the break line going up, from the head all the way down.
  const path = view === "up" ? plan.upPath : [...plan.walk].reverse();
  // Stopped a little short of the break line (or the last riser), so its head reads clear of it:
  // taken back along the path (a spiral's walk line is an arc, in short steps).
  const line = [...path];
  let short = 0.3;
  while (line.length > 2) {
    const [p, q] = [line[line.length - 2], line[line.length - 1]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > short) break;
    short -= len;
    line.pop();
  }
  const [prev, last] = [line[line.length - 2], line[line.length - 1]];
  const run = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1;
  const dir: Local = [(last[0] - prev[0]) / run, (last[1] - prev[1]) / run];
  const tip: Local = [last[0] - dir[0] * Math.min(short, run * 0.9), last[1] - dir[1] * Math.min(short, run * 0.9)];
  line[line.length - 1] = tip;
  for (let i = 0; i < line.length - 1; i++) solid(line[i], line[i + 1], fine, `a${i}`, light);
  const barb = Math.max(0.22, Math.min(0.34, 7 / pxPerFoot));
  for (const side of [1, -1]) {
    solid(tip, [tip[0] - dir[0] * barb - dir[1] * barb * 0.45 * side, tip[1] - dir[1] * barb + dir[0] * barb * 0.45 * side], fine, `h${side}`, light);
  }

  if (part === "all" || part === "cut") drawLabel(ctx, plan, at, { pxPerFoot, font, view, light });
}

/** UP or DN at the arrow's tail, just off the stair, upright on the sheet. */
function drawLabel(
  ctx: CanvasRenderingContext2D,
  plan: ReturnType<typeof stairPlan>,
  at: (p: Local) => Point,
  { pxPerFoot, font, view, light }: { pxPerFoot: number; font: string; view: StairView; light: string }
) {
  const tail = view === "up" ? plan.foot : plan.head;
  const size = Math.max(7, Math.min(14, pxPerFoot * 0.32));
  const off = Math.max(0.42, (size * 0.9) / pxPerFoot);
  const p = at([tail.at[0] + tail.out[0] * off, tail.at[1] + tail.out[1] * off]);
  ctx.save();
  ctx.fillStyle = light;
  ctx.font = `${size}px ${font}`;
  ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(view === "up" ? "UP" : "DN", p.x, p.y);
  ctx.restore();
}
