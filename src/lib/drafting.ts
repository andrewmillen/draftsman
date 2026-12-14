import type { Point } from "./types";

/**
 * The drawing's visual vocabulary: a drafted construction document. Ink linework on paper,
 * hand lettering, and non-photo-blue pencil for anything in progress or selected (drafters
 * use that blue for construction lines because it doesn't show up on prints).
 *
 * The sheet comes in two styles: ink on paper, or a blueprint (white lines on blue, as a
 * diazo print came out). Only the drawing changes; the app's chrome stays as it is.
 */
export type SheetStyle = "paper" | "blueprint";

export type Palette = {
  INK: string;
  GRAPHITE: string;
  FAINT_GRAPHITE: string;
  POCHE: string;
  PAPER: string;
  BLUE_PENCIL: string;
  BLUE_PENCIL_FILL: string;
  /** The sketch: rough red pencil under the plan. */
  RED_PENCIL: string;
  GUIDE: string;
  /** A placement that isn't allowed. */
  BLOCKED: string;
  GRID_MINOR: string;
  GRID_MAJOR: string;
  /** A light wash behind a picked-up or hovered sheet symbol (the north arrow). */
  WASH: string;
  /** The sun study: sunlight on a floor, the line round it, and the house's shadow on the ground. */
  SUNLIGHT: string;
  SUNBEAM: string;
  SUN_EDGE: string;
  SHADE: string;
};

export const PALETTES: Record<SheetStyle, Palette> = {
  paper: {
    INK: "#1d1d1b",
    GRAPHITE: "#56544f",
    FAINT_GRAPHITE: "#a8a59e",
    POCHE: "#d9d6cf",
    PAPER: "#fbfaf7",
    BLUE_PENCIL: "#3d7cc9",
    BLUE_PENCIL_FILL: "#d6e4f5",
    RED_PENCIL: "#c93a2c",
    GUIDE: "#e0457b",
    BLOCKED: "#c2412d",
    // Faint graphite graph paper: there to measure against, quiet enough that the plan reads first.
    GRID_MINOR: "rgba(86, 84, 79, 0.07)",
    GRID_MAJOR: "rgba(86, 84, 79, 0.16)",
    WASH: "rgba(255, 255, 255, 0.7)",
    SUNLIGHT: "rgba(255, 205, 64, 0.45)",
    SUNBEAM: "rgba(255, 214, 90, 0.2)",
    SUN_EDGE: "rgba(204, 138, 16, 0.75)",
    SHADE: "rgba(70, 66, 58, 0.14)",
  },
  blueprint: {
    INK: "#f3f7fc",
    GRAPHITE: "#c4d5ec",
    FAINT_GRAPHITE: "#7f9fcd",
    POCHE: "#2d5e9c",
    PAPER: "#1f4b85",
    // Blue pencil vanishes on a blueprint; picked things are marked up in yellow instead.
    BLUE_PENCIL: "#ffd166",
    BLUE_PENCIL_FILL: "rgba(255, 209, 102, 0.22)",
    RED_PENCIL: "#ff8f7a",
    GUIDE: "#ff8fb4",
    BLOCKED: "#ff8a75",
    GRID_MINOR: "rgba(255, 255, 255, 0.06)",
    GRID_MAJOR: "rgba(255, 255, 255, 0.14)",
    WASH: "rgba(255, 255, 255, 0.14)",
    SUNLIGHT: "rgba(255, 214, 110, 0.36)",
    SUNBEAM: "rgba(255, 222, 130, 0.15)",
    SUN_EDGE: "rgba(255, 224, 140, 0.9)",
    SHADE: "rgba(6, 20, 44, 0.32)",
  },
};

// The sheet's current colors. These are live bindings: setSheetStyle swaps them, and the canvas
// redraws (see useSheetStore). Anything outside the canvas that wants paper colors whatever the
// sheet (like the home page's thumbnails) reads PALETTES.paper instead.
export let INK = PALETTES.paper.INK;
export let GRAPHITE = PALETTES.paper.GRAPHITE;
export let FAINT_GRAPHITE = PALETTES.paper.FAINT_GRAPHITE;
export let POCHE = PALETTES.paper.POCHE;
export let PAPER = PALETTES.paper.PAPER;
export let BLUE_PENCIL = PALETTES.paper.BLUE_PENCIL;
export let BLUE_PENCIL_FILL = PALETTES.paper.BLUE_PENCIL_FILL;
export let RED_PENCIL = PALETTES.paper.RED_PENCIL;
/** Smart guides (alignment while placing). Not a drawing color: it never prints. */
export let GUIDE = PALETTES.paper.GUIDE;
export let BLOCKED = PALETTES.paper.BLOCKED;
export let GRID_MINOR = PALETTES.paper.GRID_MINOR;
export let GRID_MAJOR = PALETTES.paper.GRID_MAJOR;
export let WASH = PALETTES.paper.WASH;
export let SUNLIGHT = PALETTES.paper.SUNLIGHT;
export let SUNBEAM = PALETTES.paper.SUNBEAM;
export let SUN_EDGE = PALETTES.paper.SUN_EDGE;
export let SHADE = PALETTES.paper.SHADE;

export function setSheetStyle(style: SheetStyle) {
  const p = PALETTES[style];
  INK = p.INK;
  GRAPHITE = p.GRAPHITE;
  FAINT_GRAPHITE = p.FAINT_GRAPHITE;
  POCHE = p.POCHE;
  PAPER = p.PAPER;
  BLUE_PENCIL = p.BLUE_PENCIL;
  BLUE_PENCIL_FILL = p.BLUE_PENCIL_FILL;
  RED_PENCIL = p.RED_PENCIL;
  GUIDE = p.GUIDE;
  BLOCKED = p.BLOCKED;
  GRID_MINOR = p.GRID_MINOR;
  GRID_MAJOR = p.GRID_MAJOR;
  WASH = p.WASH;
  SUNLIGHT = p.SUNLIGHT;
  SUNBEAM = p.SUNBEAM;
  SUN_EDGE = p.SUN_EDGE;
  SHADE = p.SHADE;
}

/** The lettering's tracking, as a share of its size: set a little tight, as a drafter letters. */
export const LETTER_SPACING_EM = -0.05;

/** Falls back to a generic hand-ish stack until the real font loads. */
export const HAND_FONT_FALLBACK = "'Comic Sans MS', cursive";

/** Small deterministic PRNG so a line's hand quirks don't shimmer from frame to frame. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type InkLineOptions = {
  color?: string;
  width?: number;
  /** Seed for the line's quirks. Use something stable, like the wall id and side. */
  seed: string;
  /** How far (px) the line runs past each end, like a drafter's crossed corners. */
  overshootStart?: number;
  overshootEnd?: number;
  /** Max perpendicular drift in px. Keep tiny: the goal is "drafted", not "sketched". */
  wobble?: number;
  alpha?: number;
};

/**
 * Strokes a straight ink line in screen space with a hint of hand quality: a slight overshoot at
 * the ends (randomized per line), a barely-there bow, and a second faint pass for pen grain.
 */
export function drawInkLine(ctx: CanvasRenderingContext2D, a: Point, b: Point, opts: InkLineOptions) {
  const {
    color = INK,
    width = 1.25,
    seed,
    overshootStart = 0,
    overshootEnd = 0,
    wobble = 0.35,
    alpha = 1,
  } = opts;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const rand = seededRandom(seed);
  const os = overshootStart * (0.6 + rand() * 0.8);
  const oe = overshootEnd * (0.6 + rand() * 0.8);
  const start = { x: a.x - ux * os, y: a.y - uy * os };
  const end = { x: b.x + ux * oe, y: b.y + uy * oe };

  // One gentle bow, so long lines read as ruled-by-hand without looking wavy.
  const bow = (rand() * 2 - 1) * Math.min(wobble, len * 0.004);
  const mid = { x: (start.x + end.x) / 2 + nx * bow, y: (start.y + end.y) / 2 + ny * bow };

  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  // Multiply into whatever alpha is already set, so a shape's or group's opacity still applies.
  const baseAlpha = ctx.globalAlpha;

  ctx.globalAlpha = baseAlpha * alpha;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
  ctx.stroke();

  // Pen grain: a lighter pass offset a hair, so the stroke isn't perfectly uniform.
  const graina = (rand() * 2 - 1) * 0.35;
  ctx.globalAlpha = baseAlpha * alpha * 0.35;
  ctx.lineWidth = width * 0.6;
  ctx.beginPath();
  ctx.moveTo(start.x + nx * graina, start.y + ny * graina);
  ctx.quadraticCurveTo(mid.x - nx * graina, mid.y - ny * graina, end.x + nx * graina, end.y + ny * graina);
  ctx.stroke();

  ctx.restore();
}

export function fillPolygon(ctx: CanvasRenderingContext2D, points: Point[], color: string, alpha = 1) {
  if (points.length < 3) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A repeatable number in [0, 1) for a grid cell, so stippling comes out the same every frame. */
function cellNoise(x: number, y: number, salt: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Concrete as it's drawn in section: a stipple of dots with the odd little triangle of
 * aggregate, clipped to the given screen polygons. `anchor` pins the pattern to the drawing so
 * it doesn't swim as you pan.
 */
export function stipplePolygons(ctx: CanvasRenderingContext2D, polygons: Point[][], anchor: Point, color: string, cell = 6) {
  if (polygons.length === 0) return;
  ctx.save();
  ctx.beginPath();
  for (const poly of polygons) {
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
  }
  ctx.clip();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.6;
  ctx.globalAlpha *= 0.75;
  const dots = new Path2D();
  const stones = new Path2D();
  for (const poly of polygons) {
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    const gx0 = Math.floor((Math.min(...xs) - anchor.x) / cell) - 1;
    const gx1 = Math.ceil((Math.max(...xs) - anchor.x) / cell);
    const gy0 = Math.floor((Math.min(...ys) - anchor.y) / cell) - 1;
    const gy1 = Math.ceil((Math.max(...ys) - anchor.y) / cell);
    if ((gx1 - gx0) * (gy1 - gy0) > 60000) continue; // absurdly large on screen: skip the texture
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const kind = cellNoise(gx, gy, 1);
        const x = anchor.x + (gx + cellNoise(gx, gy, 2)) * cell;
        const y = anchor.y + (gy + cellNoise(gx, gy, 3)) * cell;
        if (kind < 0.1) {
          // A stone: a small triangle at a random turn.
          const r = 1.6 + cellNoise(gx, gy, 4) * 1.2;
          const t = cellNoise(gx, gy, 5) * Math.PI * 2;
          for (let k = 0; k < 3; k++) {
            const a = t + (k * Math.PI * 2) / 3;
            const px = x + Math.cos(a) * r;
            const py = y + Math.sin(a) * r;
            if (k === 0) stones.moveTo(px, py);
            else stones.lineTo(px, py);
          }
          stones.closePath();
        } else if (kind < 0.7) {
          dots.moveTo(x + 0.55, y);
          dots.arc(x, y, 0.55, 0, Math.PI * 2);
        }
      }
    }
  }
  ctx.fill(dots);
  ctx.stroke(stones);
  ctx.restore();
}

/** Screen px between insulation hatch lines. Fixed on screen, like hatching on a printed sheet. */
const HATCH_SPACING_PX = 5;

/**
 * Fills the given polygons with fine 45° hatching (rising to the right, or with `dir` -1 falling),
 * anchored to the drawing so it doesn't swim as you pan.
 */
export function hatchPolygons(ctx: CanvasRenderingContext2D, polygons: Point[][], pan: Point, color: string, dir: 1 | -1 = 1) {
  if (polygons.length === 0) return;
  const xs = polygons.flat().map((p) => p.x);
  const ys = polygons.flat().map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  ctx.save();
  ctx.beginPath();
  for (const poly of polygons) {
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
  }
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  if (dir === 1) {
    // Lines x - y = c, with c stepping from a multiple of the spacing tied to the pan.
    const phase = (((pan.x - pan.y) % HATCH_SPACING_PX) + HATCH_SPACING_PX) % HATCH_SPACING_PX;
    const start = Math.floor((x0 - y1 - phase) / HATCH_SPACING_PX) * HATCH_SPACING_PX + phase;
    for (let c = start; c <= x1 - y0; c += HATCH_SPACING_PX) {
      ctx.moveTo(c + y0, y0);
      ctx.lineTo(c + y1, y1);
    }
  } else {
    // Lines x + y = c.
    const phase = (((pan.x + pan.y) % HATCH_SPACING_PX) + HATCH_SPACING_PX) % HATCH_SPACING_PX;
    const start = Math.floor((x0 + y0 - phase) / HATCH_SPACING_PX) * HATCH_SPACING_PX + phase;
    for (let c = start; c <= x1 + y1; c += HATCH_SPACING_PX) {
      ctx.moveTo(c - y0, y0);
      ctx.lineTo(c - y1, y1);
    }
  }
  ctx.stroke();
  ctx.restore();
}
