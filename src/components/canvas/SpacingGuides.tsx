"use client";

import { Shape } from "react-konva";
import type { Point } from "@/lib/types";
import type { GapGuide, OpeningGuides } from "@/lib/openingSnap";
import { BLUE_PENCIL, GUIDE } from "@/lib/drafting";
import { formatFeetInches, worldToScreen } from "@/lib/units";

/** Canvas can't read CSS variables, so look up the interface font's real family name once. */
let uiFont: string | null = null;
function labelFont(): string {
  if (!uiFont) {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-ui-sans").trim();
    uiFont = `600 10px ${family || "system-ui"}, system-ui, sans-serif`;
  }
  return uiFont;
}

/** A gap drawn as a little dimension: a line with end ticks and its length in a pill. */
function drawGap(ctx: CanvasRenderingContext2D, gap: GapGuide, color: string, toScreen: (p: Point) => Point) {
  const a = toScreen(gap.a);
  const b = toScreen(gap.b);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 2) return;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const n = { x: -u.y, y: u.x };

  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  for (const p of [a, b]) {
    ctx.moveTo(p.x - n.x * 4, p.y - n.y * 4);
    ctx.lineTo(p.x + n.x * 4, p.y + n.y * 4);
  }
  ctx.stroke();

  const label = formatFeetInches(gap.length);
  ctx.font = labelFont();
  const w = ctx.measureText(label).width + 8;
  const hgt = 14;
  // On the line when there's room; nudged off to the side of short gaps.
  const room = len > w + 6;
  const mid = { x: (a.x + b.x) / 2 + (room ? 0 : n.x * 14), y: (a.y + b.y) / 2 + (room ? 0 : n.y * 14) };
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(mid.x - w / 2, mid.y - hgt / 2, w, hgt, 4);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, mid.x, mid.y + 0.5);
}

/**
 * Spacing guides for a door or window being placed or moved: the clear distance to whatever's
 * either side (blue pencil), and, when it snaps, the gaps it made equal (pink) and any opening
 * it lined up with across the room (a dashed pink line).
 */
export default function SpacingGuides({ guides, zoom, pan }: { guides: OpeningGuides; zoom: number; pan: Point }) {
  const { equal, aligns, measures } = guides;
  if (equal.length + aligns.length + measures.length === 0) return null;
  const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
  const key = (g: GapGuide) => [g.a, g.b].map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join("|");
  const shown = new Set(equal.map(key));

  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        ctx.save();
        for (const m of measures) if (!shown.has(key(m))) drawGap(ctx, m, BLUE_PENCIL, toScreen);
        for (const g of equal) drawGap(ctx, g, GUIDE, toScreen);

        ctx.strokeStyle = GUIDE;
        ctx.lineWidth = 1;
        for (const { from, to } of aligns) {
          const a = toScreen(from);
          const b = toScreen(to);
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
          for (const p of [a, b]) {
            ctx.beginPath();
            ctx.moveTo(p.x - 3.5, p.y - 3.5);
            ctx.lineTo(p.x + 3.5, p.y + 3.5);
            ctx.moveTo(p.x + 3.5, p.y - 3.5);
            ctx.lineTo(p.x - 3.5, p.y + 3.5);
            ctx.stroke();
          }
        }
        ctx.restore();
      }}
    />
  );
}
