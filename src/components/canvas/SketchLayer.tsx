"use client";

import { Shape } from "react-konva";
import { PIXELS_PER_FOOT } from "@/lib/units";
import { RED_PENCIL, GRAPHITE } from "@/lib/drafting";
import type { Point, SketchStroke } from "@/lib/types";

/**
 * The floor's sketch in red pencil: each stroke as drawn, a soft graphite-like halo under a
 * firmer line, so it reads as pencil rather than ink. Strokes about to be rubbed out fade.
 */
export function SketchDrawing({
  strokes,
  live,
  erasing,
  zoom,
  pan,
}: {
  strokes: SketchStroke[];
  /** The stroke being drawn now. */
  live: Point[] | null;
  /** Strokes the eraser has gone over, waiting for the mouse to let go. */
  erasing: Set<string> | null;
  zoom: number;
  pan: Point;
}) {
  const scale = PIXELS_PER_FOOT * zoom;
  return (
    <Shape
      listening={false}
      sceneFunc={(ctx) => {
        const c = ctx._context;
        c.save();
        c.lineCap = "round";
        c.lineJoin = "round";
        const trace = (points: Point[]) => {
          c.beginPath();
          points.forEach((p, i) => {
            const x = p.x * scale + pan.x;
            const y = p.y * scale + pan.y;
            if (i === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          });
        };
        const draw = (points: Point[], faded: boolean) => {
          if (points.length < 2) return;
          trace(points);
          c.strokeStyle = RED_PENCIL;
          c.globalAlpha = faded ? 0.06 : 0.14;
          c.lineWidth = 1.7;
          c.stroke();
          c.globalAlpha = faded ? 0.22 : 0.88;
          c.lineWidth = 0.75;
          c.stroke();
        };
        for (const s of strokes) draw(s.points, erasing?.has(s.id) ?? false);
        if (live) draw(live, false);
        c.restore();
      }}
    />
  );
}

/** The eraser, as a ring the size of what it rubs out. */
export function EraserRing({ at, radiusPx, zoom, pan }: { at: Point; radiusPx: number; zoom: number; pan: Point }) {
  const scale = PIXELS_PER_FOOT * zoom;
  return (
    <Shape
      listening={false}
      sceneFunc={(ctx) => {
        const c = ctx._context;
        c.save();
        c.beginPath();
        c.arc(at.x * scale + pan.x, at.y * scale + pan.y, radiusPx, 0, Math.PI * 2);
        c.strokeStyle = GRAPHITE;
        c.globalAlpha = 0.7;
        c.lineWidth = 1;
        c.setLineDash([3, 3]);
        c.stroke();
        c.restore();
      }}
    />
  );
}
