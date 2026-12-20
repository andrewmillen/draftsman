"use client";

import { Circle, Group, Line, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, GRAPHITE, INK, PAPER, drawInkLine, seededRandom } from "@/lib/drafting";
import type { Counter, Floor, Point } from "@/lib/types";
import { counterEdge, counterFront, counterOutline, sharedEnds, standsOnFloor } from "@/lib/counters";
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

const IN = 1 / 12;
/** A closet rod's shelf, over it: this deep. */
const ROD_SHELF_FT = 16 * IN;
/** Hangers are drawn about this far apart along a rod, and this wide. */
const HANGER_SPACING_FT = 5 * IN;
const HANGER_WIDTH_FT = 17 * IN;
/** Full-height cabinets have doors about this wide; shelves, an upright at least this often. */
const TALL_BAY_FT = 2;
const SHELF_BAY_FT = 3;

/** A straight stretch of a run: from `a` to `b` along its back, `n` out into the room. */
type Leg = { a: Point; b: Point; len: number; u: Point; n: Point; insideStart: boolean; insideEnd: boolean };

function legsOf(points: Point[]): Leg[] {
  const legs = points.slice(0, -1).map((a, i) => {
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    return { a, b, len, u, n: { x: -u.y, y: u.x }, insideStart: false, insideEnd: false };
  });
  // An inside corner: the next stretch heads off into the room.
  for (let i = 1; i < legs.length; i++) {
    const inside = legs[i].u.x * legs[i - 1].n.x + legs[i].u.y * legs[i - 1].n.y > 0.1;
    legs[i - 1].insideEnd = inside;
    legs[i].insideStart = inside;
  }
  return legs;
}

/**
 * A closet rod in plan: the rod down the middle of the clothes, hangers on it, and the edge of
 * the shelf over it dashed, since that's above where the plan is cut.
 */
function drawRod(
  ctx: CanvasRenderingContext2D,
  c: Pick<Counter, "points" | "depth">,
  { toScreen, pxPerFoot, color, seed }: DrawOptions,
  width: number
) {
  const mid = c.depth / 2;
  const line = counterFront(c.points, mid);
  const stroke = color ?? GRAPHITE;
  const rand = seededRandom(`${seed}-hangers`);
  const hanger = Math.min(HANGER_WIDTH_FT, c.depth - 2 * IN) / 2;
  legsOf(c.points).forEach((leg, i) => {
    const at = (s: number, out: number) =>
      toScreen({ x: leg.a.x + leg.u.x * s + leg.n.x * out, y: leg.a.y + leg.u.y * s + leg.n.y * out });
    // Clothes stop short of an inside corner, where the two rods' would be in each other's way.
    const from = leg.insideStart ? mid + hanger : 2.5 * IN;
    const to = leg.len - (leg.insideEnd ? mid + hanger : 2.5 * IN);
    const n = Math.floor((to - from) / HANGER_SPACING_FT);
    ctx.save();
    ctx.globalAlpha *= 0.75;
    for (let k = 0; k <= n; k++) {
      const s = from + (n > 0 ? ((to - from) * k) / n : 0) + (rand() - 0.5) * 1 * IN;
      const lean = (rand() - 0.5) * 1 * IN;
      if (to < from) break;
      drawInkLine(ctx, at(s - lean, mid - hanger), at(s + lean, mid + hanger), { color: stroke, width: width * 0.6, seed: `${seed}-h${i}-${k}`, wobble: 0.2 });
    }
    ctx.restore();
    drawInkLine(ctx, toScreen(line[i]), toScreen(line[i + 1]), { color: color ?? INK, width: width * 1.1, seed: `${seed}-rod${i}`, wobble: 0.2 });
  });
  const shelf = counterFront(c.points, Math.min(ROD_SHELF_FT, c.depth * 0.7)).map(toScreen);
  const back = [toScreen(c.points[0]), toScreen(c.points[c.points.length - 1])];
  dashed(ctx, [back[0], ...shelf, back[1]], stroke, width * 0.8, pxPerFoot);
}

/** A dashed line through these (screen) points, for what's overhead. */
function dashed(ctx: CanvasRenderingContext2D, pts: Point[], color: string, width: number, pxPerFoot: number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.setLineDash([Math.max(4, pxPerFoot * 0.25), Math.max(3, pxPerFoot * 0.15)]);
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.restore();
}

/**
 * What's inside the outline of shelves (an upright every few feet, and the shelves' front edge)
 * or of full-height cabinets (a cross through each, as what's cut through full height gets).
 */
function drawBays(
  ctx: CanvasRenderingContext2D,
  c: Pick<Counter, "kind" | "points" | "depth">,
  { toScreen, color, seed }: DrawOptions,
  width: number
) {
  const stroke = { color: color ?? GRAPHITE, width: width * 0.7, wobble: 0.2 };
  legsOf(c.points).forEach((leg, i) => {
    const at = (s: number, out: number) =>
      toScreen({ x: leg.a.x + leg.u.x * s + leg.n.x * out, y: leg.a.y + leg.u.y * s + leg.n.y * out });
    const rule = (p: [number, number], q: [number, number], id: string) =>
      drawInkLine(ctx, at(...p), at(...q), { ...stroke, seed: `${seed}-${id}${i}` });
    // The corner itself goes with the stretch before it; the next starts past it.
    const from = leg.insideStart ? c.depth : 0;
    const to = leg.len;
    if (to - from < 2 * IN) return;
    const tall = c.kind === "tall";
    const bays = Math.max(1, tall ? Math.round((to - from) / TALL_BAY_FT) : Math.ceil((to - from) / SHELF_BAY_FT - 1e-6));
    const bay = (to - from) / bays;
    for (let k = 0; k < bays; k++) {
      const [s, t] = [from + bay * k, from + bay * (k + 1)];
      if (k > 0 || leg.insideStart) rule([s, 0], [s, c.depth], `up${k}-`);
      if (tall) {
        rule([s, 0], [t, c.depth], `x${k}-`);
        rule([t, 0], [s, c.depth], `y${k}-`);
      }
    }
    if (!tall) rule([from, c.depth - 1.5 * IN], [leg.insideEnd ? to - c.depth : to, c.depth - 1.5 * IN], "lip");
  });
}

/**
 * A run in plan. Base cabinets: the countertop's front edge and ends in ink, filled with paper
 * so the floor's hatching stops at it (its back is the wall's face, already drawn); a closet's
 * shelves and full-height cabinets likewise, divided into bays. Upper cabinets are overhead,
 * above where a plan is cut, so they're dashed, like a door's header.
 */
export function drawCounter(
  ctx: CanvasRenderingContext2D,
  c: Pick<Counter, "kind" | "points" | "depth" | "angledCorner">,
  opts: DrawOptions
) {
  const { toScreen, pxPerFoot, color, seed, shared = [] } = opts;
  if (c.points.length < 2) return;
  const back = c.points.map(toScreen);
  const frontWorld = counterEdge(c);
  const front = frontWorld.map(toScreen);
  const width = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05));
  if (c.kind === "rod") {
    drawRod(ctx, c, opts, width);
    return;
  }
  // The front edge, and an end at each end of the run (less what another run butts against).
  const ends = (a: Point, b: Point) => without(a, b, shared).map(([p, q]) => [toScreen(p), toScreen(q)] as [Point, Point]);
  const edges: [Point, Point][] = [
    ...ends(c.points[0], frontWorld[0]),
    ...front.slice(0, -1).map((p, i) => [p, front[i + 1]] as [Point, Point]),
    ...ends(frontWorld[frontWorld.length - 1], c.points[c.points.length - 1]),
  ];

  if (standsOnFloor(c.kind)) {
    const outline = counterOutline(c).map(toScreen);
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    outline.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (c.kind !== "base") drawBays(ctx, c, opts, width);
    edges.forEach(([a, b], i) =>
      drawInkLine(ctx, a, b, { color: color ?? INK, width, seed: `${seed}-${i}`, wobble: 0.2, overshootStart: 2, overshootEnd: 2 })
    );
  } else {
    dashed(ctx, [back[0], ...front, back[back.length - 1]], color ?? GRAPHITE, width * 0.8, pxPerFoot);
  }
}

/** The runs that stand on the floor (drawn under fixtures), or those overhead: uppers and closet rods (over them). */
export function CounterDrawings({
  floor,
  overhead = false,
  zoom,
  pan,
  selectedIds,
}: {
  floor: Floor;
  overhead?: boolean;
  zoom: number;
  pan: Point;
  selectedIds: Set<string>;
}) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const runs = floor.counters.filter((c) => standsOnFloor(c.kind) !== overhead);
        for (const c of runs) {
          drawCounter(ctx, c, {
            shared: c.kind === "base" ? sharedEnds(c, runs.filter((r) => r.kind === "base")) : [],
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

/** What you click counters by (with Select): each run's outline. What's overhead on top, where they overlap. */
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
  const ordered = [...floor.counters].sort((a, b) => Number(!standsOnFloor(a.kind)) - Number(!standsOnFloor(b.kind)));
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
