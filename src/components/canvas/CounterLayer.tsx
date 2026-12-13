"use client";

import { Circle, Group, Line, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, GRAPHITE, INK, PAPER, drawInkLine } from "@/lib/drafting";
import type { Counter, CounterKind, Floor, Point } from "@/lib/types";
import { counterEdge, counterFront, counterOutline, sharedEnds } from "@/lib/counters";
import { PIXELS_PER_FOOT, worldToScreen } from "@/lib/units";

type DrawOptions = {
  toScreen: (p: Point) => Point;
  pxPerFoot: number;
  color?: string;
  seed: string;
  /** Stretches of its ends that another run butts against: left undrawn, so the two read as one. */
  shared?: [Point, Point][];
};

/** What's left of the segment a–b with the stretches lying along it taken out. */
function without(a: Point, b: Point, gaps: [Point, Point][]): [Point, Point][] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9) return [];
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const cuts = gaps
    .filter(([p, q]) => Math.abs((p.x - a.x) * u.y - (p.y - a.y) * u.x) < 0.01 && Math.abs((q.x - a.x) * u.y - (q.y - a.y) * u.x) < 0.01)
    .map(([p, q]) => {
      const s = (p.x - a.x) * u.x + (p.y - a.y) * u.y;
      const t = (q.x - a.x) * u.x + (q.y - a.y) * u.y;
      return [Math.min(s, t), Math.max(s, t)] as const;
    })
    .sort((x, y) => x[0] - y[0]);
  const out: [Point, Point][] = [];
  let at = 0;
  for (const [lo, hi] of cuts) {
    if (lo > at + 0.01) out.push([{ x: a.x + u.x * at, y: a.y + u.y * at }, { x: a.x + u.x * Math.min(lo, len), y: a.y + u.y * Math.min(lo, len) }]);
    at = Math.max(at, hi);
  }
  if (at < len - 0.01) out.push([{ x: a.x + u.x * at, y: a.y + u.y * at }, b]);
  return out;
}

/**
 * A counter run in plan. Base cabinets: the countertop's front edge and ends in ink, filled with
 * paper so the floor's hatching stops at it (its back is the wall's face, already drawn). Upper
 * cabinets are overhead, above where a plan is cut, so they're dashed, like a door's header.
 */
export function drawCounter(
  ctx: CanvasRenderingContext2D,
  c: Pick<Counter, "kind" | "points" | "depth" | "angledCorner">,
  { toScreen, pxPerFoot, color, seed, shared = [] }: DrawOptions
) {
  if (c.points.length < 2) return;
  const back = c.points.map(toScreen);
  const frontWorld = counterEdge(c);
  const front = frontWorld.map(toScreen);
  const width = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05));
  // The front edge, and an end at each end of the run (less what another run butts against).
  const ends = (a: Point, b: Point) => without(a, b, shared).map(([p, q]) => [toScreen(p), toScreen(q)] as [Point, Point]);
  const edges: [Point, Point][] = [
    ...ends(c.points[0], frontWorld[0]),
    ...front.slice(0, -1).map((p, i) => [p, front[i + 1]] as [Point, Point]),
    ...ends(frontWorld[frontWorld.length - 1], c.points[c.points.length - 1]),
  ];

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
        const runs = floor.counters.filter((c) => c.kind === kind);
        for (const c of runs) {
          drawCounter(ctx, c, {
            shared: kind === "base" ? sharedEnds(c, runs) : [],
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

/**
 * Knobs on the two ends of a selected run: drag one along the wall (and round its corners) to
 * lengthen or shorten the run from that end.
 */
export function CounterEndHandles({
  counter,
  zoom,
  pan,
  onStart,
  onDrag,
  onEnd,
}: {
  counter: Pick<Counter, "points" | "depth">;
  zoom: number;
  pan: Point;
  /** Which end: 0 for where its points start, 1 for where they end. */
  onStart: (end: 0 | 1) => void;
  /** The pointer on screen, and whether ⌘ is held (no snapping). */
  onDrag: (pointer: Point, free: boolean) => void;
  onEnd: () => void;
}) {
  const front = counterFront(counter.points, counter.depth);
  const n = counter.points.length;
  const knobs = ([0, 1] as const).map((end) => {
    const back = counter.points[end === 0 ? 0 : n - 1];
    const fr = front[end === 0 ? 0 : n - 1];
    return { end, at: worldToScreen({ x: (back.x + fr.x) / 2, y: (back.y + fr.y) / 2 }, zoom, pan) };
  });
  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  function begin(e: KonvaEventObject<MouseEvent>, end: 0 | 1) {
    if (e.evt.button !== 0) return;
    // Keep the press from reaching the canvas (which would pan, deselect, or place).
    e.cancelBubble = true;
    const container = e.target.getStage()?.container();
    if (!container) return;
    onStart(end);
    container.style.cursor = "grabbing";
    const move = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      onDrag({ x: ev.clientX - rect.left, y: ev.clientY - rect.top }, ev.metaKey || ev.ctrlKey);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      container.style.cursor = "";
      onEnd();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }
  return (
    <Group>
      {knobs.map(({ end, at }) => (
        <Group key={end}>
          <Circle x={at.x} y={at.y} radius={5.5} fill={PAPER} stroke={BLUE_PENCIL} strokeWidth={1.5} listening={false} />
          {/* A bigger, invisible target than the knob you see. */}
          <Circle
            name="counter-end"
            x={at.x}
            y={at.y}
            radius={11}
            fill="#000"
            opacity={0}
            onMouseDown={(e) => begin(e, end)}
            onMouseEnter={(e) => setCursor(e, "pointer")}
            onMouseLeave={(e) => setCursor(e, "")}
          />
        </Group>
      ))}
    </Group>
  );
}
