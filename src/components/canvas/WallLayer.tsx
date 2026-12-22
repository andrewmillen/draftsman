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
  PAPER,
  POCHE,
  BRICK_HATCH_PX,
  drawInkLine,
  fillPolygon,
  hatchPolygons,
  rubblePolygons,
  stipplePolygons,
} from "@/lib/drafting";
import { isRoomLine, wallBuild } from "@/lib/wallTypes";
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

/**
 * px a face line runs past a true corner: just enough to read as a pen lifted a touch late, not as
 * a line that missed. Scales down when zoomed far out so corners stay tidy.
 */
function cornerOvershoot(zoom: number) {
  return Math.min(3, 1.9 * zoom + 0.5);
}

function pointKey(p: Point) {
  return `${p.x.toFixed(4)},${p.y.toFixed(4)}`;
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
 * their insulation, concrete stippled, brick closely hatched, stone drawn as its stones (hatched,
 * in dark mortar). A half wall is below the cut, so it's left open and drawn in a lighter line,
 * with its cap down the middle: picked, it stays that way, so it never reads as a partition.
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
  const { pieces, junctions, steps, fences, lines } = useMemo(() => {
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
      // The material it's filled with, where it's the one most of the walls meeting there share.
      fill: (["concrete", "brick", "stone"] as const).find((b) => shared(j, b)) ?? null,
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
    // Room lines: nothing built, just where one room of an open space ends and the next begins.
    const lines = floor.walls.flatMap((w) => {
      const a = floor.nodes[w.startNodeId]?.point;
      const b = floor.nodes[w.endNodeId]?.point;
      return isRoomLine(w) && a && b ? [{ wallId: w.id, a, b }] : [];
    });
    return { pieces, junctions: junctionsWithType, steps, fences, lines };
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

          // Room lines first, so the walls they run into cover their ends.
          for (const line of lines) {
            const selected = picked.has(line.wallId);
            const a = toScreen(line.a);
            const b = toScreen(line.b);
            ctx.save();
            ctx.globalAlpha *= ghost ? 0.5 : 1;
            ctx.setLineDash([7, 4]);
            ctx.strokeStyle = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL : GRAPHITE;
            ctx.lineWidth = selected ? 1.4 : 0.9;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            ctx.restore();
          }

          // Pass 1: poché under everything, so ink overshoots read on top of neighbouring walls.
          for (const wall of pieces) {
            const selected = picked.has(wall.wallId);
            // A half wall stays open: only a faint selection tint. A fence is just its line.
            if (wall.build === "fence" || (wall.build === "half" && !selected)) continue;
            const fill = ghost ? FAINT_GRAPHITE : selected ? BLUE_PENCIL_FILL : POCHE;
            for (const body of wall.bodies) {
              fillPolygon(ctx, body.map(toScreen), fill, ghost ? 0.18 : wall.build === "half" ? 0.35 : 1);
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
            const worldBodiesOf = (b: WallBuild) => [
              ...pieces.filter((w) => w.build === b).flatMap((w) => w.bodies),
              ...junctions.filter((j) => j.fill === b).map((j) => j.polygon),
            ];
            const bodiesOf = (b: WallBuild) => worldBodiesOf(b).map((body) => body.map(toScreen));
            stipplePolygons(ctx, bodiesOf("concrete"), pan, INK);
            hatchPolygons(ctx, bodiesOf("brick"), pan, GRAPHITE, 1, BRICK_HATCH_PX);
            // A selected stone wall's stones take its blue too, so it still reads as picked.
            const stone = (sel: boolean) => [
              ...pieces.filter((w) => w.build === "stone" && picked.has(w.wallId) === sel).flatMap((w) => w.bodies),
              ...(sel ? [] : junctions.filter((j) => j.fill === "stone").map((j) => j.polygon)),
            ];
            rubblePolygons(ctx, stone(false), toScreen, PIXELS_PER_FOOT * zoom, { line: INK, stone: PAPER, mortar: FAINT_GRAPHITE });
            rubblePolygons(ctx, stone(true), toScreen, PIXELS_PER_FOOT * zoom, {
              line: BLUE_PENCIL,
              stone: BLUE_PENCIL_FILL,
              mortar: BLUE_PENCIL,
            });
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
            // A half wall's cap, seen from above: a fine line down its middle.
            if (half) {
              wall.bodies.forEach((body, i) => {
                if (body.length !== 4) return;
                const mid = (p: Point, q: Point) => toScreen({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
                drawInkLine(ctx, mid(body[0], body[3]), mid(body[1], body[2]), {
                  seed: `${wall.wallId}:cap${i}`,
                  color,
                  width: width * 0.6,
                  alpha: alpha * 0.85,
                });
              });
            }
          }
        }}
      />
    </Group>
  );
}
