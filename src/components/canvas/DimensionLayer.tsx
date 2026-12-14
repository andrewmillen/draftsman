"use client";

import { useMemo } from "react";
import { Rect, Shape } from "react-konva";
import type { Floor, Point } from "@/lib/types";
import { computeDimensionStrings, type DimensionString } from "@/lib/dimensions";
import { BLUE_PENCIL, GRAPHITE, INK, LETTER_SPACING_EM, drawInkLine } from "@/lib/drafting";
import { formatFeetInches, worldToScreen } from "@/lib/units";

const NO_FLOORS: Floor[] = [];

type DimensionLayerProps = {
  floor: Floor;
  /** The floors below, whose chimneys standing outside rise past this one (the strings go round them). */
  below?: Floor[];
  zoom: number;
  pan: Point;
  font: string;
  /** Key of the run under the pointer or being edited, lettered in blue pencil. */
  highlight?: string | null;
};

/** One measured run of a dimension string: the span between two ticks. */
export type DimensionRun = {
  key: string;
  side: DimensionString["side"];
  /** Ends of the run, in feet along the side (x for top and bottom, y for left and right). */
  a: number;
  b: number;
  /** Screen box to click, around the line and its lettering. */
  hit: { x: number; y: number; width: number; height: number };
  /** Screen point at the middle of the lettering. */
  mid: Point;
};

/** Screen px from the building's face to the first string, and between strings. */
const FIRST_OFFSET_PX = 30;
const TIER_GAP_PX = 24;
/** Extension lines stop short of the wall, and run a little past the string. */
const EXTENSION_GAP_PX = 5;
const EXTENSION_PAST_PX = 4;
const TICK_PX = 4.5;
const FONT_PX = 12;
const MIN_FONT_PX = 9;

/**
 * Dimension strings around the plan: thin ruled lines with slash ticks, extension lines back
 * to the walls, and hand-lettered feet and inches over each run. Offsets are in screen px, so
 * the strings hug the drawing at any zoom.
 */
export default function DimensionLayer({ floor, below = NO_FLOORS, zoom, pan, font, highlight = null }: DimensionLayerProps) {
  const strings = useMemo(() => computeDimensionStrings(floor, below), [floor, below]);
  if (strings.length === 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        for (const s of strings) drawString(ctx, s, zoom, pan, font, highlight);
      }}
    />
  );
}

/** Screen-space helpers for laying out one string. */
function frame(s: DimensionString, zoom: number, pan: Point) {
  const horizontal = s.side === "top" || s.side === "bottom";
  const outward = s.side === "top" || s.side === "left" ? -1 : 1;
  const toScreen = (along: number, cross: number) =>
    worldToScreen(horizontal ? { x: along, y: cross } : { x: cross, y: along }, zoom, pan);
  const sAlong = (along: number) => (horizontal ? toScreen(along, 0).x : toScreen(along, 0).y);
  const sCross = (cross: number) => (horizontal ? toScreen(0, cross).y : toScreen(0, cross).x);
  // Strings start past anything built out from the wall, like a bay window.
  const tierCross = (i: number) => sCross(s.clear) + outward * (FIRST_OFFSET_PX + i * TIER_GAP_PX);
  return { horizontal, sAlong, tierCross };
}

/** Every run of every string, with where it sits on screen: for clicking a dimension to edit it. */
export function dimensionRuns(floor: Floor, zoom: number, pan: Point, below: Floor[] = []): DimensionRun[] {
  return computeDimensionStrings(floor, below).flatMap((s) => {
    const { horizontal, sAlong, tierCross } = frame(s, zoom, pan);
    return s.tiers.flatMap((tier, i) =>
      tier.slice(0, -1).map((a, k) => {
        const b = tier[k + 1];
        const c = tierCross(i);
        const p0 = Math.min(sAlong(a), sAlong(b)) + TICK_PX;
        const p1 = Math.max(sAlong(a), sAlong(b)) - TICK_PX;
        // The lettering sits on the reading side: above a horizontal string, left of a vertical one.
        const band = { from: c - FONT_PX - 8, to: c + 4 };
        const hit = horizontal
          ? { x: p0, y: band.from, width: Math.max(0, p1 - p0), height: band.to - band.from }
          : { x: band.from, y: p0, width: band.to - band.from, height: Math.max(0, p1 - p0) };
        const midAlong = (sAlong(a) + sAlong(b)) / 2;
        const mid = horizontal ? { x: midAlong, y: c - 9 } : { x: c - 9, y: midAlong };
        return { key: `${s.side}:${i}:${k}`, side: s.side, a, b, hit, mid };
      })
    );
  });
}

/**
 * Invisible click targets over each run, for the Select tool. Kept separate from the drawing so
 * the drawing layer can stay non-interactive.
 */
export function DimensionHits({
  runs,
  onHover,
  onPick,
}: {
  runs: DimensionRun[];
  onHover: (key: string | null) => void;
  onPick: (run: DimensionRun) => void;
}) {
  return (
    <>
      {runs.map((run) => (
        <Rect
          key={run.key}
          {...run.hit}
          fill="#000"
          opacity={0}
          onMouseEnter={(e) => {
            const container = e.target.getStage()?.container();
            if (container) container.style.cursor = "pointer";
            onHover(run.key);
          }}
          onMouseLeave={(e) => {
            const container = e.target.getStage()?.container();
            if (container) container.style.cursor = "";
            onHover(null);
          }}
          onClick={() => onPick(run)}
          onTap={() => onPick(run)}
        />
      ))}
    </>
  );
}

/** Sets the lettering's tight tracking, where the browser's canvas supports letter spacing. */
function setTracking(ctx: CanvasRenderingContext2D, size: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
}

function drawString(
  ctx: CanvasRenderingContext2D,
  s: DimensionString,
  zoom: number,
  pan: Point,
  font: string,
  highlight: string | null
) {
  const horizontal = s.side === "top" || s.side === "bottom";
  const outward = s.side === "top" || s.side === "left" ? -1 : 1;
  // Work in (along, cross) screen coordinates, then map back to x/y.
  const toScreen = (along: number, cross: number) =>
    worldToScreen(horizontal ? { x: along, y: cross } : { x: cross, y: along }, zoom, pan);
  const sAlong = (along: number) => (horizontal ? toScreen(along, 0).x : toScreen(along, 0).y);
  const sCross = (cross: number) => (horizontal ? toScreen(0, cross).y : toScreen(0, cross).x);
  const xy = (along: number, crossPx: number): Point =>
    horizontal ? { x: sAlong(along), y: crossPx } : { x: crossPx, y: sAlong(along) };

  const clearCross = sCross(s.clear);
  const tierCross = (i: number) => clearCross + outward * (FIRST_OFFSET_PX + i * TIER_GAP_PX);
  const seed = `dim-${s.side}`;

  // Extension lines, from just off each feature out past its outermost string.
  for (const e of s.extensions) {
    const from = sCross(e.from) + outward * EXTENSION_GAP_PX;
    const to = tierCross(e.tier) + outward * EXTENSION_PAST_PX;
    if ((to - from) * outward <= 0) continue;
    drawInkLine(ctx, xy(e.along, from), xy(e.along, to), {
      color: GRAPHITE,
      width: 0.6,
      wobble: 0,
      seed: `${seed}-ext-${e.along.toFixed(3)}`,
    });
  }

  s.tiers.forEach((tier, i) => {
    const c = tierCross(i);
    const first = tier[0];
    const last = tier[tier.length - 1];
    // The string runs a hair past its end ticks, like a drafter's line.
    drawInkLine(ctx, xy(first, c), xy(last, c), {
      color: GRAPHITE,
      width: 0.8,
      wobble: 0.2,
      overshootStart: 6,
      overshootEnd: 6,
      seed: `${seed}-${i}`,
    });

    for (const at of tier) {
      const p = xy(at, c);
      drawInkLine(ctx, { x: p.x - TICK_PX, y: p.y + TICK_PX }, { x: p.x + TICK_PX, y: p.y - TICK_PX }, {
        color: INK,
        width: 1.6,
        wobble: 0,
        seed: `${seed}-${i}-tick-${at.toFixed(3)}`,
      });
    }

    // Lettering sits over each run (to the left of vertical strings, reading bottom to top).
    ctx.save();
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (let k = 0; k < tier.length - 1; k++) {
      const a = tier[k];
      const b = tier[k + 1];
      const text = formatFeetInches(b - a);
      const lit = highlight === `${s.side}:${i}:${k}`;
      const runPx = Math.abs(sAlong(b) - sAlong(a));
      ctx.font = `${FONT_PX}px ${font}`;
      setTracking(ctx, FONT_PX);
      const width = ctx.measureText(text).width;
      const size = Math.min(FONT_PX, (FONT_PX * (runPx - 2 * TICK_PX - 2)) / width);
      if (size < MIN_FONT_PX) continue; // too short to letter legibly at this zoom
      ctx.font = `${size}px ${font}`;
      setTracking(ctx, size);
      ctx.fillStyle = lit ? BLUE_PENCIL : INK;
      if (lit) {
        // Pick out the run itself in blue pencil too.
        drawInkLine(ctx, xy(a, c), xy(b, c), { color: BLUE_PENCIL, width: 1.4, wobble: 0, seed: `${seed}-lit` });
      }
      const mid = xy((a + b) / 2, c);
      if (horizontal) {
        ctx.fillText(text, mid.x, mid.y - 4);
      } else {
        ctx.save();
        ctx.translate(mid.x - 4, mid.y);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  });
}
