"use client";

import { useMemo } from "react";
import { Shape } from "react-konva";
import { PAPER, SHADE, SUNBEAM, SUNLIGHT, SUN_EDGE } from "@/lib/drafting";
import type { Floor, Point } from "@/lib/types";
import { groundShadows, lightDirection, sunPatches } from "@/lib/sun";
import { usePlanStore } from "@/lib/store";
import { useSun } from "@/lib/useSun";
import { worldToScreen } from "@/lib/units";

// Each of these watches the sun study itself, so that playing a day through redraws them and
// not the whole canvas around them.
type Props = { floor: Floor; zoom: number; pan: Point };

/** How far outside the plan the sun is drawn (pixels). */
const SUN_MARK_OUT = 88;

function trace(ctx: CanvasRenderingContext2D, pts: Point[]) {
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/**
 * The house's shadow on the ground, as a wash: it shows at a glance which way the sun is and how
 * low. Drawn under the plan, and not across the rooms themselves.
 */
export function SunShadow({ floor, zoom, pan }: Props) {
  const sun = useSun();
  const northAngle = usePlanStore((s) => s.northAngle);
  const shadows = useMemo(() => (sun ? groundShadows(floor, sun.position, northAngle, sun.height) : []), [floor, sun, northAngle]);
  if (shadows.length === 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const screen = (p: Point) => worldToScreen(p, zoom, pan);
        ctx.save();
        // Everywhere but inside the rooms.
        ctx.beginPath();
        ctx.rect(-1e5, -1e5, 2e5, 2e5);
        for (const room of floor.rooms) {
          const pts = room.nodeIds.map((id) => floor.nodes[id]?.point).filter(Boolean) as Point[];
          if (pts.length >= 3) trace(ctx, pts.map(screen));
        }
        ctx.clip("evenodd");
        // One fill for all of them, so where they overlap is no darker.
        ctx.beginPath();
        for (const quad of shadows) trace(ctx, quad.map(screen));
        ctx.fillStyle = SHADE;
        ctx.fill("nonzero");
        ctx.restore();
      }}
    />
  );
}

/** Sunlight on the floor through each window, stopped by the walls of the room it falls in. */
export function SunPatches({ floor, zoom, pan }: Props) {
  const sun = useSun();
  const northAngle = usePlanStore((s) => s.northAngle);
  const patches = useMemo(() => (sun ? sunPatches(floor, sun.position, northAngle, sun.storeys) : []), [floor, sun, northAngle]);
  if (patches.length === 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const screen = (p: Point) => worldToScreen(p, zoom, pan);
        for (const patch of patches) {
          ctx.save();
          ctx.beginPath();
          trace(ctx, patch.room.map(screen));
          ctx.clip();
          // The beam through the air, faintly; then where it lands on the floor.
          ctx.beginPath();
          trace(ctx, patch.beam.map(screen));
          ctx.fillStyle = SUNBEAM;
          ctx.fill();
          ctx.beginPath();
          trace(ctx, patch.light.map(screen));
          ctx.fillStyle = SUNLIGHT;
          ctx.fill();
          ctx.strokeStyle = SUN_EDGE;
          ctx.lineWidth = 0.9;
          ctx.lineJoin = "round";
          ctx.stroke();
          ctx.restore();
        }
      }}
    />
  );
}

/** The sun itself, set out beyond the plan on the side it's shining from. */
export function SunMark({ floor, zoom, pan }: Props) {
  const sun = useSun()?.position;
  const northAngle = usePlanStore((s) => s.northAngle);
  if (!sun || sun.altitude <= 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const pts = Object.values(floor.nodes).map((n) => n.point);
        if (pts.length === 0) return;
        const ctx = context._context;
        // On the edge of a box drawn round the plan, out past its dimension strings.
        const corners = pts.map((p) => worldToScreen(p, zoom, pan));
        const xs = corners.map((p) => p.x);
        const ys = corners.map((p) => p.y);
        const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
        const halfW = (Math.max(...xs) - Math.min(...xs)) / 2 + SUN_MARK_OUT;
        const halfH = (Math.max(...ys) - Math.min(...ys)) / 2 + SUN_MARK_OUT;
        const light = lightDirection(sun.azimuth, northAngle);
        const out = Math.min(halfW / Math.max(1e-6, Math.abs(light.x)), halfH / Math.max(1e-6, Math.abs(light.y)));
        const at = { x: mid.x - light.x * out, y: mid.y - light.y * out };
        const r = 7;
        ctx.save();
        ctx.strokeStyle = SUN_EDGE;
        ctx.fillStyle = PAPER;
        ctx.lineWidth = 1.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = SUNLIGHT;
        ctx.fill();
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(at.x + Math.cos(a) * (r + 3.5), at.y + Math.sin(a) * (r + 3.5));
          ctx.lineTo(at.x + Math.cos(a) * (r + 7.5), at.y + Math.sin(a) * (r + 7.5));
          ctx.stroke();
        }
        ctx.restore();
      }}
    />
  );
}
