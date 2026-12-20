"use client";

import { Group, Shape } from "react-konva";
import type { Floor, FloorFinish, Point } from "@/lib/types";
import { roomPolygon } from "@/lib/rooms";
import { DEFAULT_TILE_SIZE, TILE_SIZES, floorDirection } from "@/lib/floors";
import { FAINT_GRAPHITE, GRAPHITE, PAPER } from "@/lib/drafting";
import { PIXELS_PER_FOOT, worldToScreen } from "@/lib/units";

/** Finish lines are drawn light and thin so walls stay the strongest thing on the sheet. */
const LINE_PX = 0.7;
const LINE_ALPHA = 0.85;
/** Closer than this on screen, repeated lines merge into a gray smudge, so they're thinned out. */
const MIN_SPACING_PX = 3.5;

const HARDWOOD = { width: 5 / 12, minLength: 1.5, maxLength: 6 };
const VINYL = { width: 7 / 12, length: 4 };
const HERRINGBONE = { width: 3 / 12, length: 15 / 12 };

/** A repeatable pseudo-random number in [0, 1) for an integer cell, so patterns hold still. */
function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h ^= Math.imul(v | 0, 2654435761);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
  }
  return ((h >>> 0) % 100000) / 100000;
}

type Frame = {
  ctx: CanvasRenderingContext2D;
  /** Pixels per foot on screen. */
  scale: number;
  /** The room outline in pattern coordinates (feet; u runs with the boards, v across them). */
  local: Point[];
  bounds: { u0: number; u1: number; v0: number; v1: number };
};

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
}

/** How many repeats to skip so lines stay at least MIN_SPACING_PX apart on screen. */
function thinning(spacingFt: number, scale: number): number {
  return Math.max(1, Math.ceil(MIN_SPACING_PX / (spacingFt * scale)));
}

/** Boards: long lines between them, and staggered butt joints where boards end. */
function drawPlanks(f: Frame, width: number, jointAt: (row: number) => number[]) {
  const { ctx, bounds, scale } = f;
  const step = thinning(width, scale);
  const first = Math.floor(bounds.v0 / width);
  for (let k = first; k * width <= bounds.v1; k += step) {
    const v = k * width;
    line(ctx, bounds.u0, v, bounds.u1, v);
    if (step > 1) continue; // too small to show where boards end
    for (const u of jointAt(k)) line(ctx, u, v, u, v + width);
  }
}

function hardwoodJoints(bounds: Frame["bounds"]) {
  return (row: number) => {
    const joints: number[] = [];
    let u = bounds.u0 - hash(row, 7) * HARDWOOD.maxLength;
    let i = 0;
    while (u < bounds.u1) {
      joints.push(u);
      u += HARDWOOD.minLength + hash(row, i++) * (HARDWOOD.maxLength - HARDWOOD.minLength);
    }
    return joints;
  };
}

function vinylJoints(bounds: Frame["bounds"]) {
  return (row: number) => {
    // Fixed-length planks, each row shifted by a third (and a little noise) so joints never line up.
    const shift = (((row % 3) + 3) % 3) / 3 + hash(row, 3) * 0.12;
    const joints: number[] = [];
    const start = Math.floor(bounds.u0 / VINYL.length) * VINYL.length - shift * VINYL.length;
    for (let u = start; u < bounds.u1; u += VINYL.length) joints.push(u);
    return joints;
  };
}

/** Flagstone courses (feet): each 12", 18" or 24" deep; slabs 15" to 36" long. */
const FLAGSTONE = { courses: [1, 1.5, 2], minLength: 1.25, maxLength: 3 };

/**
 * Flagstones in random courses: rows of mixed depths, slabs of mixed lengths in each, and now and
 * then a deep slab split in two across it, so the joints wander as a laid stone floor's do.
 */
function drawFlagstone(f: Frame) {
  const { ctx, bounds, scale } = f;
  if (FLAGSTONE.courses[0] * scale < 6) return false;
  const height = (k: number) => FLAGSTONE.courses[Math.floor(hash(k, 41) * FLAGSTONE.courses.length)];
  // Courses outward from the room's first corner, so the floor holds still.
  const courses: [number, number, number][] = [];
  for (let v = 0, k = 0; v < bounds.v1; v += height(k), k++) courses.push([v, v + height(k), k]);
  for (let v = 0, k = -1; v > bounds.v0; v -= height(k), k--) courses.push([v - height(k), v, k]);
  for (const [v0, v1, k] of courses) {
    line(ctx, bounds.u0, v0, bounds.u1, v0);
    let u = bounds.u0 - hash(k, 43) * FLAGSTONE.maxLength;
    for (let i = 0; u < bounds.u1; i++) {
      const next = u + FLAGSTONE.minLength + hash(k, i, 47) * (FLAGSTONE.maxLength - FLAGSTONE.minLength);
      line(ctx, next, v0, next, v1);
      // A deep course's slab, now and then, is two smaller ones.
      if (v1 - v0 >= 2 - 1e-6 && hash(k, i, 53) < 0.3) line(ctx, u, (v0 + v1) / 2, next, (v0 + v1) / 2);
      u = next;
    }
  }
  return true;
}

function drawTile(f: Frame, finish: FloorFinish) {
  const { ctx, bounds, scale } = f;
  const size = TILE_SIZES.find((t) => t.id === (finish.tileSize ?? DEFAULT_TILE_SIZE)) ?? TILE_SIZES[1];
  const rowStep = thinning(size.across, scale);
  for (let k = Math.floor(bounds.v0 / size.across); k * size.across <= bounds.v1; k += rowStep) {
    line(ctx, bounds.u0, k * size.across, bounds.u1, k * size.across);
  }
  const colStep = thinning(size.along, scale);
  if (size.offset === 0) {
    for (let j = Math.floor(bounds.u0 / size.along); j * size.along <= bounds.u1; j += colStep) {
      line(ctx, j * size.along, bounds.v0, j * size.along, bounds.v1);
    }
    return;
  }
  if (rowStep > 1 || colStep > 1) return;
  for (let k = Math.floor(bounds.v0 / size.across); k * size.across <= bounds.v1; k++) {
    const shift = ((((k % 3) + 3) % 3) * size.offset) * size.along;
    for (let u = Math.floor(bounds.u0 / size.along) * size.along - shift; u <= bounds.u1; u += size.along) {
      line(ctx, u, k * size.across, u, (k + 1) * size.across);
    }
  }
}

/**
 * Herringbone, built in a frame turned 45° from the run: each column is a staircase of slats
 * alternating flat and upright, and columns repeat every (L, -L).
 */
function drawHerringbone(f: Frame) {
  const { ctx, local, scale } = f;
  const { width: W, length: L } = HERRINGBONE;
  if (W * scale < 2.5) return false;
  const c = Math.SQRT1_2;
  // Pattern coordinates (a, b) for a point (u, v): turned -45° so the zigzag runs along u.
  const ab = local.map((p) => ({ a: c * (p.x - p.y), b: c * (p.x + p.y) }));
  const ks = ab.map((p) => (p.a + p.b) / (2 * W));
  const ms = ab.map((p) => (p.a - p.b) / (2 * L));
  const k0 = Math.floor(Math.min(...ks)) - 2 - Math.ceil(L / W);
  const k1 = Math.ceil(Math.max(...ks)) + 2;
  const m0 = Math.floor(Math.min(...ms)) - 2;
  const m1 = Math.ceil(Math.max(...ms)) + 2;
  ctx.save();
  ctx.rotate(-Math.PI / 4);
  for (let m = m0; m <= m1; m++) {
    for (let k = k0; k <= k1; k++) {
      const x = k * W + m * L;
      const y = k * W - m * L;
      ctx.rect(x, y, L, W);
      ctx.rect(x, y + W, W, L);
    }
  }
  ctx.restore();
  return true;
}

/** Scattered dots (carpet), or dots with bits of aggregate (concrete), anchored to the plan. */
function drawStipple(f: Frame, kind: "carpet" | "concrete") {
  const { ctx, bounds, scale } = f;
  // Carpet is a fine, even stipple; concrete is coarser, with flecks of aggregate.
  const base = kind === "carpet" ? 2 / 12 : 4 / 12;
  const minPx = kind === "carpet" ? 3.5 : 7;
  // Coarsen in doublings so dots don't reshuffle on every zoom step.
  const cell = base * 2 ** Math.max(0, Math.ceil(Math.log2(minPx / (base * scale))));
  const dot = (kind === "carpet" ? 0.8 : 1.2) / scale;
  const grit = 3.2 / scale;
  for (let i = Math.floor(bounds.u0 / cell); i * cell <= bounds.u1; i++) {
    for (let j = Math.floor(bounds.v0 / cell); j * cell <= bounds.v1; j++) {
      const x = (i + hash(i, j, 1)) * cell;
      const y = (j + hash(i, j, 2)) * cell;
      if (kind === "concrete" && hash(i, j, 3) < 0.07) {
        const t = hash(i, j, 4) * Math.PI;
        ctx.moveTo(x + Math.cos(t) * grit, y + Math.sin(t) * grit);
        ctx.lineTo(x + Math.cos(t + 2.1) * grit, y + Math.sin(t + 2.1) * grit);
        ctx.lineTo(x + Math.cos(t + 4.2) * grit, y + Math.sin(t + 4.2) * grit);
        ctx.closePath();
      } else {
        ctx.rect(x, y, dot, dot);
      }
    }
  }
}

/** A garage slab's saw-cut control joints: no panel more than this across (feet). */
const SLAB_PANEL_MAX = 10;

/**
 * Control joints: the room's extent split each way into equal panels no more than 10' across,
 * squared to the walls (the frame is turned to the room's long side).
 */
function drawControlJoints(f: Frame) {
  const { ctx, bounds } = f;
  const split = (a: number, b: number, along: (t: number) => void) => {
    const n = Math.max(1, Math.ceil((b - a) / SLAB_PANEL_MAX - 1e-6));
    for (let i = 1; i < n; i++) along(a + ((b - a) * i) / n);
  };
  split(bounds.u0, bounds.u1, (u) => line(ctx, u, bounds.v0, u, bounds.v1));
  split(bounds.v0, bounds.v1, (v) => line(ctx, bounds.u0, v, bounds.u1, v));
}

function drawFinish(ctx: CanvasRenderingContext2D, points: Point[], finish: FloorFinish, zoom: number, pan: Point) {
  const scale = PIXELS_PER_FOOT * zoom;
  const screen = points.map((p) => worldToScreen(p, zoom, pan));
  // A garage slab isn't laid in a direction, but its joints run square to the walls.
  const directional = finish.material !== "carpet" && finish.material !== "concrete";
  // Boards and tile start from the room's first corner, so a course lines up with a wall.
  const theta = directional ? floorDirection(points, finish.material === "garage" ? "long" : finish.layout) : 0;
  const origin = directional ? points[0] : { x: 0, y: 0 };
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const local = points.map((p) => {
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  });
  const us = local.map((p) => p.x);
  const vs = local.map((p) => p.y);
  const frame: Frame = {
    ctx,
    scale,
    local,
    bounds: { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) },
  };

  ctx.save();
  ctx.beginPath();
  screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();
  // A finished floor covers the drawing grid, so the pattern reads cleanly.
  ctx.fillStyle = PAPER;
  ctx.fill();

  const o = worldToScreen(origin, zoom, pan);
  ctx.translate(o.x, o.y);
  ctx.rotate(theta);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.globalAlpha *= LINE_ALPHA;
  ctx.lineWidth = LINE_PX / scale;
  ctx.strokeStyle = FAINT_GRAPHITE;

  switch (finish.material) {
    case "hardwood":
      drawPlanks(frame, HARDWOOD.width, hardwoodJoints(frame.bounds));
      ctx.stroke();
      break;
    case "vinyl":
      drawPlanks(frame, VINYL.width, vinylJoints(frame.bounds));
      ctx.stroke();
      break;
    case "tile":
      drawTile(frame, finish);
      ctx.stroke();
      break;
    case "herringbone":
      if (drawHerringbone(frame)) ctx.stroke();
      else {
        // Too small to see the slats: a light tone, as a drafter would shade it.
        ctx.globalAlpha *= 0.25;
        ctx.fillStyle = FAINT_GRAPHITE;
        ctx.fillRect(frame.bounds.u0, frame.bounds.v0, frame.bounds.u1 - frame.bounds.u0, frame.bounds.v1 - frame.bounds.v0);
      }
      break;
    case "flagstone":
      if (drawFlagstone(frame)) ctx.stroke();
      else {
        ctx.globalAlpha *= 0.25;
        ctx.fillStyle = FAINT_GRAPHITE;
        ctx.fillRect(frame.bounds.u0, frame.bounds.v0, frame.bounds.u1 - frame.bounds.u0, frame.bounds.v1 - frame.bounds.v0);
      }
      break;
    case "carpet":
    case "concrete":
      ctx.fillStyle = GRAPHITE;
      ctx.globalAlpha *= 0.45;
      drawStipple(frame, finish.material);
      ctx.fill();
      break;
    case "garage":
      // Saw cuts, a touch stronger than finish lines, over a sparser concrete stipple.
      ctx.lineWidth = 1 / scale;
      drawControlJoints(frame);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = GRAPHITE;
      ctx.globalAlpha *= 0.3;
      drawStipple(frame, "concrete");
      ctx.fill();
      break;
  }
  ctx.restore();
}

/** Each room's floor finish, hatched beneath the walls. */
export default function FloorLayer({ floor, zoom, pan }: { floor: Floor; zoom: number; pan: Point }) {
  return (
    <Group listening={false}>
      {floor.rooms.map((room) => {
        const finish = room.floor;
        if (!finish) return null;
        const points = roomPolygon(room, floor);
        if (points.length < 3) return null;
        return <Shape key={room.id} sceneFunc={(context) => drawFinish(context._context, points, finish, zoom, pan)} />;
      })}
    </Group>
  );
}

/** Outdoors: what a patio, deck, porch or path is laid with. */
export type GroundPattern = "deck" | "pavers" | "concrete" | "gravel" | "mulch";

const DECK_BOARD = 0.5; // a 5½" board and its gap
const PAVER = { along: 1.5, across: 1 }; // 12" × 18" pavers in running bond

/** Deck boards come 8' to 16' long, in 2' steps, butted end to end. */
function deckJoints(bounds: Frame["bounds"]) {
  return (row: number) => {
    const joints: number[] = [];
    let u = bounds.u0 - hash(row, 11) * 16;
    let i = 0;
    while (u < bounds.u1) {
      joints.push(u);
      u += 8 + Math.floor(hash(row, i++, 5) * 5) * 2;
    }
    return joints;
  };
}

function drawPavers(f: Frame) {
  const { ctx, bounds, scale } = f;
  const rowStep = thinning(PAVER.across, scale);
  for (let k = Math.floor(bounds.v0 / PAVER.across); k * PAVER.across <= bounds.v1; k += rowStep) {
    line(ctx, bounds.u0, k * PAVER.across, bounds.u1, k * PAVER.across);
  }
  if (rowStep > 1 || thinning(PAVER.along, scale) > 1) return;
  for (let k = Math.floor(bounds.v0 / PAVER.across); k * PAVER.across <= bounds.v1; k++) {
    const shift = (((k % 2) + 2) % 2) * (PAVER.along / 2);
    for (let u = Math.floor(bounds.u0 / PAVER.along) * PAVER.along - shift; u <= bounds.u1; u += PAVER.along) {
      line(ctx, u, k * PAVER.across, u, (k + 1) * PAVER.across);
    }
  }
}

/** Gravel: a close scatter of dots and little pebbles. */
function drawGravel(f: Frame) {
  const { ctx, bounds, scale } = f;
  const base = 2.5 / 12;
  const cell = base * 2 ** Math.max(0, Math.ceil(Math.log2(4.5 / (base * scale))));
  const dot = 1.1 / scale;
  for (let i = Math.floor(bounds.u0 / cell); i * cell <= bounds.u1; i++) {
    for (let j = Math.floor(bounds.v0 / cell); j * cell <= bounds.v1; j++) {
      const x = (i + hash(i, j, 21)) * cell;
      const y = (j + hash(i, j, 22)) * cell;
      if (hash(i, j, 23) < 0.22) {
        const r = (1.3 + hash(i, j, 24) * 1.2) / scale;
        ctx.moveTo(x + r, y);
        ctx.ellipse(x, y, r, r * 0.75, hash(i, j, 25) * Math.PI, 0, Math.PI * 2);
      } else {
        ctx.rect(x, y, dot, dot);
      }
    }
  }
}

/** Mulch: bark chips, little strokes lying every which way, sparser than gravel. */
function drawMulch(f: Frame) {
  const { ctx, bounds, scale } = f;
  const base = 4 / 12;
  const cell = base * 2 ** Math.max(0, Math.ceil(Math.log2(7 / (base * scale))));
  const chip = Math.min(cell * 0.45, 3.5 / scale);
  for (let i = Math.floor(bounds.u0 / cell); i * cell <= bounds.u1; i++) {
    for (let j = Math.floor(bounds.v0 / cell); j * cell <= bounds.v1; j++) {
      if (hash(i, j, 31) < 0.3) continue;
      const x = (i + hash(i, j, 32)) * cell;
      const y = (j + hash(i, j, 33)) * cell;
      const a = hash(i, j, 34) * Math.PI;
      const len = chip * (0.6 + hash(i, j, 35) * 0.8);
      const dx = (Math.cos(a) * len) / 2;
      const dy = (Math.sin(a) * len) / 2;
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
    }
  }
}

/**
 * A patio's, deck's or path's surface, inside `points` (plan feet): boards and pavers run at
 * `theta` (radians) from `points[0]`; concrete and gravel are scattered, pinned to the plan.
 */
export function drawGroundPattern(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  pattern: GroundPattern,
  zoom: number,
  pan: Point,
  theta = floorDirection(points)
) {
  if (points.length < 3) return;
  const scale = PIXELS_PER_FOOT * zoom;
  const directional = pattern === "deck" || pattern === "pavers";
  const angle = directional ? theta : 0;
  const origin = directional ? points[0] : { x: 0, y: 0 };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const local = points.map((p) => {
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  });
  const us = local.map((p) => p.x);
  const vs = local.map((p) => p.y);
  const frame: Frame = {
    ctx,
    scale,
    local,
    bounds: { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) },
  };
  const screen = points.map((p) => worldToScreen(p, zoom, pan));
  ctx.save();
  ctx.beginPath();
  screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();
  const o = worldToScreen(origin, zoom, pan);
  ctx.translate(o.x, o.y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.lineWidth = LINE_PX / scale;
  ctx.strokeStyle = GRAPHITE;
  ctx.globalAlpha *= 0.5;
  switch (pattern) {
    case "deck":
      drawPlanks(frame, DECK_BOARD, deckJoints(frame.bounds));
      ctx.stroke();
      break;
    case "pavers":
      drawPavers(frame);
      ctx.stroke();
      break;
    case "concrete":
      ctx.fillStyle = GRAPHITE;
      ctx.globalAlpha *= 0.9;
      drawStipple(frame, "concrete");
      ctx.fill();
      break;
    case "gravel":
      ctx.fillStyle = GRAPHITE;
      ctx.globalAlpha *= 0.9;
      drawGravel(frame);
      ctx.fill();
      break;
    case "mulch":
      ctx.lineCap = "round";
      ctx.lineWidth = (LINE_PX * 1.1) / scale;
      drawMulch(frame);
      ctx.stroke();
      break;
  }
  ctx.restore();
}
