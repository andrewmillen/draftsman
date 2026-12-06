"use client";

import { Group, Line, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, GRAPHITE, INK, PAPER, drawInkLine } from "@/lib/drafting";
import type { Counter, CounterKind, Floor, Point } from "@/lib/types";
import { counterFront, counterOutline } from "@/lib/counters";
import { PIXELS_PER_FOOT, worldToScreen } from "@/lib/units";

type DrawOptions = { toScreen: (p: Point) => Point; pxPerFoot: number; color?: string; seed: string };

/**
 * A counter run in plan. Base cabinets: the countertop's front edge and ends in ink, filled with
 * paper so the floor's hatching stops at it (its back is the wall's face, already drawn). Upper
 * cabinets are overhead, above where a plan is cut, so they're dashed, like a door's header.
 */
export function drawCounter(
  ctx: CanvasRenderingContext2D,
  c: Pick<Counter, "kind" | "points" | "depth">,
  { toScreen, pxPerFoot, color, seed }: DrawOptions
) {
  if (c.points.length < 2) return;
  const back = c.points.map(toScreen);
  const front = counterFront(c.points, c.depth).map(toScreen);
  const width = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05));
  // The front edge, and an end at each end of the run.
  const edges: [Point, Point][] = [[back[0], front[0]], ...front.slice(0, -1).map((p, i) => [p, front[i + 1]] as [Point, Point]), [front[front.length - 1], back[back.length - 1]]];

  if (c.kind === "base") {
    const outline = counterOutline(c).map(toScreen);
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    outline.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    edges.forEach(([a, b], i) =>
      drawInkLine(ctx, a, b, { color: color ?? INK, width, seed: `${seed}-${i}`, wobble: 0.2, overshootStart: 2, overshootEnd: 2 })
    );
  } else {
    ctx.save();
    ctx.strokeStyle = color ?? GRAPHITE;
    ctx.lineWidth = width * 0.8;
    ctx.lineCap = "round";
    ctx.setLineDash([Math.max(4, pxPerFoot * 0.25), Math.max(3, pxPerFoot * 0.15)]);
    ctx.beginPath();
    ctx.moveTo(back[0].x, back[0].y);
    for (const p of front) ctx.lineTo(p.x, p.y);
    ctx.lineTo(back[back.length - 1].x, back[back.length - 1].y);
    ctx.stroke();
    ctx.restore();
  }
}

/** Every run of one kind on the floor, drawn: base runs go under fixtures, uppers over them. */
export function CounterDrawings({
  floor,
  kind,
  zoom,
  pan,
  selectedIds,
}: {
  floor: Floor;
  kind: CounterKind;
  zoom: number;
  pan: Point;
  selectedIds: Set<string>;
}) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        for (const c of floor.counters) {
          if (c.kind !== kind) continue;
          drawCounter(ctx, c, {
            toScreen: (p) => worldToScreen(p, zoom, pan),
            pxPerFoot: PIXELS_PER_FOOT * zoom,
            color: selectedIds.has(c.id) ? BLUE_PENCIL : undefined,
            seed: c.id,
          });
        }
      }}
    />
  );
}

/** What you click counters by (with Select): each run's outline. Uppers on top, where they overlap. */
export default function CounterHits({
  floor,
  zoom,
  pan,
  onSelect,
}: {
  floor: Floor;
  zoom: number;
  pan: Point;
  onSelect: (id: string) => void;
}) {
  const ordered = [...floor.counters].sort((a, b) => Number(a.kind === "upper") - Number(b.kind === "upper"));
  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  return (
    <Group>
      {ordered.map((c) => (
        <Line
          key={c.id}
          name="counter"
          points={counterOutline(c)
            .map((p) => worldToScreen(p, zoom, pan))
            .flatMap((p) => [p.x, p.y])}
          closed
          fill="#000"
          opacity={0}
          onClick={() => onSelect(c.id)}
          onTap={() => onSelect(c.id)}
          onMouseEnter={(e) => setCursor(e, "pointer")}
          onMouseLeave={(e) => setCursor(e, "")}
        />
      ))}
    </Group>
  );
}

/**
 * The run being drawn, at half strength, with a dot where it started; or before it starts, a dot
 * on the wall face where the next click would start one.
 */
export function CounterDraft({
  run,
  start,
  zoom,
  pan,
}: {
  run: Pick<Counter, "kind" | "points" | "depth"> | null;
  start: Point | null;
  zoom: number;
  pan: Point;
}) {
  return (
    <Group listening={false}>
      <Shape
        sceneFunc={(context) => {
          const ctx = context._context;
          const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
          if (run && run.points.length >= 2) {
            ctx.save();
            ctx.globalAlpha = 0.55;
            drawCounter(ctx, run, { toScreen, pxPerFoot: PIXELS_PER_FOOT * zoom, seed: "draft" });
            ctx.restore();
          }
          if (!start) return;
          const c = toScreen(start);
          ctx.save();
          ctx.strokeStyle = BLUE_PENCIL;
          ctx.fillStyle = PAPER;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(c.x, c.y, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }}
      />
    </Group>
  );
}
