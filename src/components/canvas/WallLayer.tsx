"use client";

import { useMemo } from "react";
import { Group, Shape } from "react-konva";
import type { Floor, Point } from "@/lib/types";
import { bayWallPieces, computeWallOutlines, openingGap, splitWallOutline } from "@/lib/wallOutlines";
import {
  BLUE_PENCIL,
  BLUE_PENCIL_FILL,
  FAINT_GRAPHITE,
  GRAPHITE,
  INK,
  POCHE,
  drawInkLine,
  fillPolygon,
} from "@/lib/drafting";
import { worldToScreen } from "@/lib/units";

type WallLayerProps = {
  floor: Floor;
  zoom: number;
  pan: Point;
  /** Draw as the floor below, seen faintly through tracing paper. */
  ghost?: boolean;
  selectedWallId?: string | null;
  /** Several walls picked at once (Multi-select). */
  selectedWallIds?: string[];
};

/** px a face line runs past a true corner. Scales down when zoomed far out so corners stay tidy. */
function cornerOvershoot(zoom: number) {
  return Math.min(5, 3.5 * zoom + 0.5);
}

function pointKey(p: Point) {
  return `${p.x.toFixed(4)},${p.y.toFixed(4)}`;
}

/** Screen px between insulation hatch lines. Fixed on screen, like hatching on a printed sheet. */
const HATCH_SPACING_PX = 5;

/** Fills the given polygons with fine 45° hatching, anchored to the drawing so it doesn't swim as you pan. */
function hatchPolygons(ctx: CanvasRenderingContext2D, polygons: Point[][], pan: Point, color: string) {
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
  // Lines x - y = c, with c stepping from a multiple of the spacing tied to the pan.
  const phase = (((pan.x - pan.y) % HATCH_SPACING_PX) + HATCH_SPACING_PX) % HATCH_SPACING_PX;
  const start = Math.floor((x0 - y1 - phase) / HATCH_SPACING_PX) * HATCH_SPACING_PX + phase;
  for (let c = start; c <= x1 - y0; c += HATCH_SPACING_PX) {
    ctx.moveTo(c + y0, y0);
    ctx.lineTo(c + y1, y1);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws every wall on a floor as a drafter would: mitered outlines in ink, a light poché tone
 * between the faces, crossed corners, end caps on free ends, and jamb lines at openings.
 * Exterior walls are hatched, as insulated walls are on a construction set.
 * Purely visual: interaction lives in WallShape.
 */
export default function WallLayer({
  floor,
  zoom,
  pan,
  ghost = false,
  selectedWallId = null,
  selectedWallIds,
}: WallLayerProps) {
  const picked = new Set(selectedWallIds ?? []);
  if (selectedWallId) picked.add(selectedWallId);
  const { pieces, junctions, steps } = useMemo(() => {
    const { outlines, junctions, steps } = computeWallOutlines(floor);
    const exterior = new Set(floor.walls.filter((w) => w.type === "exterior").map((w) => w.id));
    const pieces = [...outlines.values()].map((outline) => {
      const openings = floor.openings.filter((o) => o.wallId === outline.wallId);
      const split = splitWallOutline(
        outline,
        openings.map((o) => openingGap(o, outline.thickness))
      );
      // A bay window's walls are this wall bent out, so they're drawn with it.
      for (const o of openings) {
        if (o.kind !== "window" || o.windowStyle !== "bay") continue;
        const bay = bayWallPieces(outline, o);
        split.bodies.push(...bay.bodies);
        split.faces.push(...bay.faces);
        split.caps.push(...bay.caps);
      }
      return { wallId: outline.wallId, exterior: exterior.has(outline.wallId), ...split };
    });
    // A junction core belongs to the outside wall when it joins two or more exterior walls.
    const junctionsWithType = junctions.map((j) => ({
      ...j,
      exterior: j.wallIds.filter((id) => exterior.has(id)).length >= 2,
    }));
    return { pieces, junctions: junctionsWithType, steps };
  }, [floor]);

  const overshoot = cornerOvershoot(zoom);
  // A thickness jog is only an inch or two, too small for crossed corners: its lines meet clean.
  const stepPoints = new Set(steps.flatMap((st) => [pointKey(st.a), pointKey(st.b)]));
  const cornerOvershootAt = (p: Point, isCorner: boolean) =>
    isCorner && !ghost && !stepPoints.has(pointKey(p)) ? overshoot : 0;
  const toScreen = (p: Point) => worldToScreen(p, zoom, pan);

  return (
    <Group listening={false}>
      <Shape
        sceneFunc={(context) => {
          const ctx = context._context;

          // Pass 1: poché under everything, so ink overshoots read on top of neighbouring walls.
          for (const wall of pieces) {
            const selected = picked.has(wall.wallId);
            const fill = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL_FILL : POCHE;
            for (const body of wall.bodies) {
              fillPolygon(ctx, body.map(toScreen), fill, ghost ? 0.18 : 1);
            }
          }

          for (const junction of junctions) {
            fillPolygon(ctx, junction.polygon.map(toScreen), ghost ? FAINT_GRAPHITE : POCHE, ghost ? 0.18 : 1);
          }

          // Insulation hatching in the outside walls (not on the faint floor below).
          if (!ghost) {
            hatchPolygons(
              ctx,
              [
                ...pieces.filter((w) => w.exterior).flatMap((w) => w.bodies.map((b) => b.map(toScreen))),
                ...junctions.filter((j) => j.exterior).map((j) => j.polygon.map(toScreen)),
              ],
              pan,
              GRAPHITE
            );
          }

          // Pass 2: ink. Returns where a straight run changes thickness first, then each wall.
          steps.forEach((step, i) => {
            drawInkLine(ctx, toScreen(step.a), toScreen(step.b), {
              seed: `step:${i}`,
              color: ghost ? FAINT_GRAPHITE : INK,
              width: ghost ? 0.9 : 1.35,
              alpha: ghost ? 0.7 : 1,
              wobble: 0,
            });
          });
          for (const wall of pieces) {
            const selected = picked.has(wall.wallId);
            const color = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL : INK;
            const width = ghost ? 0.9 : selected ? 1.6 : 1.35;
            const alpha = ghost ? 0.7 : 1;

            wall.faces.forEach((face, i) => {
              drawInkLine(ctx, toScreen(face.a), toScreen(face.b), {
                seed: `${wall.wallId}:f${i}`,
                color,
                width,
                alpha,
                overshootStart: cornerOvershootAt(face.a, face.cornerStart),
                overshootEnd: cornerOvershootAt(face.b, face.cornerEnd),
              });
            });
            wall.caps.forEach((cap, i) => {
              drawInkLine(ctx, toScreen(cap.a), toScreen(cap.b), {
                seed: `${wall.wallId}:c${i}`,
                color,
                width,
                alpha,
                wobble: 0,
              });
            });
          }
        }}
      />
    </Group>
  );
}
