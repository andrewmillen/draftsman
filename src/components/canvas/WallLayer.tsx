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
  stipplePolygons,
} from "@/lib/drafting";
import { wallBuild } from "@/lib/wallTypes";
import type { WallBuild } from "@/lib/types";
import { PIXELS_PER_FOOT, worldToScreen } from "@/lib/units";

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

/**
 * Fills the given polygons with fine 45° hatching (rising to the right, or with `dir` -1 falling),
 * anchored to the drawing so it doesn't swim as you pan.
 */
function hatchPolygons(ctx: CanvasRenderingContext2D, polygons: Point[][], pan: Point, color: string, dir: 1 | -1 = 1) {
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

/** How far apart a fence's posts are, at most (feet). */
const FENCE_POST_SPACING_FT = 8;
/** A 4x4 post, in feet. */
const FENCE_POST_FT = 3.5 / 12;

/**
 * A fence in plan: one line down its middle, with a small square for each post at its ends,
 * beside each gate, and no more than 8' apart between.
 */
function drawFence(
  ctx: CanvasRenderingContext2D,
  fence: { wallId: string; a: Point; b: Point; gaps: [number, number][] },
  { toScreen, pxPerFoot, color, alpha }: { toScreen: (p: Point) => Point; pxPerFoot: number; color: string; alpha: number }
) {
  const { a, b } = fence;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-6) return;
  const at = (s: number): Point => ({ x: a.x + ((b.x - a.x) * s) / len, y: a.y + ((b.y - a.y) * s) / len });
  // The runs between gates.
  const runs: [number, number][] = [];
  let from = 0;
  for (const [g0, g1] of fence.gaps) {
    if (g0 > from) runs.push([from, g0]);
    from = Math.max(from, g1);
  }
  if (from < len) runs.push([from, len]);

  const posts: number[] = [];
  runs.forEach(([s0, s1], i) => {
    drawInkLine(ctx, toScreen(at(s0)), toScreen(at(s1)), { seed: `${fence.wallId}:r${i}`, color, width: 1.2, alpha, wobble: 0.2 });
    const bays = Math.max(1, Math.ceil((s1 - s0) / FENCE_POST_SPACING_FT - 1e-6));
    for (let k = 0; k <= bays; k++) posts.push(s0 + ((s1 - s0) * k) / bays);
  });

  const half = Math.max(1.6, (FENCE_POST_FT * pxPerFoot) / 2);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  for (const s of posts) {
    const c = toScreen(at(s));
    ctx.beginPath();
    // A square turned with the fence.
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = c.x + (ux * du - uy * dv) * half;
      const y = c.y + (uy * du + ux * dv) * half;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws every wall on a floor as a drafter would: mitered outlines in ink, a light poché tone
 * between the faces, crossed corners, end caps on free ends, and jamb lines at openings.
 * Each material is filled as it's drawn on a construction set: framed outside walls hatched for
 * their insulation, concrete stippled, masonry crosshatched. A half wall is below the cut, so
 * it's left open and drawn in a lighter line.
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
  const { pieces, junctions, steps, fences } = useMemo(() => {
    const { outlines, junctions, steps } = computeWallOutlines(floor);
    const builds = new Map<string, WallBuild>(floor.walls.map((w) => [w.id, wallBuild(w)]));
    const exterior = new Set(
      floor.walls.filter((w) => w.type === "exterior" && wallBuild(w) === "framed").map((w) => w.id)
    );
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
      return {
        wallId: outline.wallId,
        exterior: exterior.has(outline.wallId),
        build: builds.get(outline.wallId) ?? "framed",
        ...split,
      };
    });
    // A junction core takes the fill of the walls meeting there when two or more of them share it.
    const shared = (j: { wallIds: string[] }, b: WallBuild) => j.wallIds.filter((id) => builds.get(id) === b).length >= 2;
    const junctionsWithType = junctions.map((j) => ({
      ...j,
      exterior: j.wallIds.filter((id) => exterior.has(id)).length >= 2,
      concrete: shared(j, "concrete"),
      masonry: shared(j, "masonry"),
      open: j.wallIds.every((id) => builds.get(id) === "half" || builds.get(id) === "fence"),
    }));
    // Fences are drawn on their centerline, broken at gates.
    const fences = floor.walls.flatMap((w) => {
      const a = floor.nodes[w.startNodeId]?.point;
      const b = floor.nodes[w.endNodeId]?.point;
      if (wallBuild(w) !== "fence" || !a || !b) return [];
      const gaps = floor.openings
        .filter((o) => o.wallId === w.id)
        .map((o) => [o.offset - o.width / 2, o.offset + o.width / 2] as [number, number])
        .sort((x, y) => x[0] - y[0]);
      return [{ wallId: w.id, a, b, gaps }];
    });
    return { pieces, junctions: junctionsWithType, steps, fences };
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
            // A half wall stays open: only a selection tint. A fence is just its line.
            if (wall.build === "fence" || (wall.build === "half" && !selected)) continue;
            const fill = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL_FILL : POCHE;
            for (const body of wall.bodies) {
              fillPolygon(ctx, body.map(toScreen), fill, ghost ? 0.18 : 1);
            }
          }

          for (const junction of junctions) {
            if (junction.open) continue;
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
            const bodiesOf = (b: WallBuild) => [
              ...pieces.filter((w) => w.build === b).flatMap((w) => w.bodies.map((body) => body.map(toScreen))),
              ...junctions.filter((j) => (b === "concrete" ? j.concrete : j.masonry)).map((j) => j.polygon.map(toScreen)),
            ];
            stipplePolygons(ctx, bodiesOf("concrete"), pan, INK);
            const masonry = bodiesOf("masonry");
            hatchPolygons(ctx, masonry, pan, GRAPHITE);
            hatchPolygons(ctx, masonry, pan, GRAPHITE, -1);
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
          for (const fence of fences) {
            drawFence(ctx, fence, {
              toScreen,
              pxPerFoot: PIXELS_PER_FOOT * zoom,
              color: ghost ? FAINT_GRAPHITE : picked.has(fence.wallId) ? BLUE_PENCIL : INK,
              alpha: ghost ? 0.7 : 1,
            });
          }
          for (const wall of pieces) {
            if (wall.build === "fence") continue;
            const selected = picked.has(wall.wallId);
            const half = wall.build === "half";
            const color = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL : half ? GRAPHITE : INK;
            const width = ghost ? 0.9 : selected ? 1.6 : half ? 1 : 1.35;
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
