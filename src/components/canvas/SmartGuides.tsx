"use client";

import { Shape } from "react-konva";
import type { Point } from "@/lib/types";
import type { AlignGuide } from "@/lib/alignment";
import { GUIDE } from "@/lib/drafting";
import { worldToScreen } from "@/lib/units";

/**
 * Smart guides: a dashed line between the point being placed and the corner it lines up with,
 * with a small cross at each end, as in Figma. Drawn in a color the drawing never uses, so it
 * reads as "the tool is helping", not as part of the plan.
 */
export default function SmartGuides({ guides, zoom, pan }: { guides: AlignGuide[]; zoom: number; pan: Point }) {
  if (guides.length === 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        ctx.save();
        ctx.strokeStyle = GUIDE;
        ctx.lineWidth = 1;
        for (const g of guides) {
          const a = worldToScreen(g.from, zoom, pan);
          const b = worldToScreen(g.to, zoom, pan);
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(a.x - u.x * 8, a.y - u.y * 8);
          ctx.lineTo(b.x + u.x * 8, b.y + u.y * 8);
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
