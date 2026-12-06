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
  GUIDE: string;
  /** A placement that isn't allowed. */
  BLOCKED: string;
  GRID_MINOR: string;
  GRID_MAJOR: string;
  /** A light wash behind a picked-up or hovered sheet symbol (the north arrow). */
  WASH: string;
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
    GUIDE: "#e0457b",
    BLOCKED: "#c2412d",
    // Faint graphite graph paper: there to measure against, quiet enough that the plan reads first.
    GRID_MINOR: "rgba(86, 84, 79, 0.07)",
    GRID_MAJOR: "rgba(86, 84, 79, 0.16)",
    WASH: "rgba(255, 255, 255, 0.7)",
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
    GUIDE: "#ff8fb4",
    BLOCKED: "#ff8a75",
    GRID_MINOR: "rgba(255, 255, 255, 0.06)",
    GRID_MAJOR: "rgba(255, 255, 255, 0.14)",
    WASH: "rgba(255, 255, 255, 0.14)",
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
/** Smart guides (alignment while placing). Not a drawing color: it never prints. */
export let GUIDE = PALETTES.paper.GUIDE;
export let BLOCKED = PALETTES.paper.BLOCKED;
export let GRID_MINOR = PALETTES.paper.GRID_MINOR;
export let GRID_MAJOR = PALETTES.paper.GRID_MAJOR;
export let WASH = PALETTES.paper.WASH;

export function setSheetStyle(style: SheetStyle) {
  const p = PALETTES[style];
  INK = p.INK;
  GRAPHITE = p.GRAPHITE;
  FAINT_GRAPHITE = p.FAINT_GRAPHITE;
  POCHE = p.POCHE;
  PAPER = p.PAPER;
  BLUE_PENCIL = p.BLUE_PENCIL;
  BLUE_PENCIL_FILL = p.BLUE_PENCIL_FILL;
  GUIDE = p.GUIDE;
  BLOCKED = p.BLOCKED;
  GRID_MINOR = p.GRID_MINOR;
  GRID_MAJOR = p.GRID_MAJOR;
  WASH = p.WASH;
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
