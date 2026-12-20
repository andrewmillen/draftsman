"use client";

import { useRef } from "react";
import { Circle, Group, Line, Rect, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, GRAPHITE, INK, LETTER_SPACING_EM, PAPER, drawInkCurve, drawInkLine, seededRandom } from "@/lib/drafting";
import type { Floor, Outdoor, OutdoorKind, OutdoorMaterial, Point } from "@/lib/types";
import {
  OUTDOOR_KINDS,
  PORCH_POST_FT,
  curvesFor,
  drawOrder,
  isSurface,
  outdoorArea,
  outdoorMaterial,
  outdoorOutline,
  outdoorPolygons,
  outdoorSide,
  pathLength,
  outdoorWidth,
  outdoors,
  porchPosts,
} from "@/lib/outdoors";
import { distance, polygonLabelPoint } from "@/lib/geometry";
import { PIXELS_PER_FOOT, formatFeetInches, screenToWorld, worldToScreen } from "@/lib/units";
import { snapOff } from "@/lib/keys";
import { drawGroundPattern, type GroundPattern } from "./FloorLayer";

const PATTERN: Record<OutdoorMaterial, GroundPattern | null> = {
  concrete: "concrete",
  pavers: "pavers",
  gravel: "gravel",
  boards: "deck",
  stones: null,
  mulch: "mulch",
};
/** Control joints are cut across a concrete walk this far apart. */
const WALK_JOINT_FT = 4;
/** Stepping stones: one every this far along the path. */
const STONE_SPACING_FT = 2;

type DrawOptions = {
  zoom: number;
  pan: Point;
  font: string;
  /** Selected: drawn in blue pencil. */
  color?: string;
  /** Lettered with its kind and size. */
  label?: boolean;
};

function polyPath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/** Points every `spacing` along a line of points, with the direction there; from `start` in. */
function alongLine(points: Point[], spacing: number, start: number): { at: Point; dir: Point }[] {
  const out: { at: Point; dir: Point }[] = [];
  let next = start;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = distance(a, b);
    if (len < 1e-9) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    while (next <= walked + len + 1e-9) {
      const t = next - walked;
      out.push({ at: { x: a.x + dir.x * t, y: a.y + dir.y * t }, dir });
      next += spacing;
    }
    walked += len;
  }
  return out;
}

/**
 * A patio, deck, porch or path in plan: its ground filled with paper (so the grid stops at it),
 * laid with its pattern, and outlined in a light line; it's at grade, below the walls' cut.
 */
export function drawOutdoor(ctx: CanvasRenderingContext2D, floor: Floor, o: Outdoor, opts: DrawOptions) {
  const { zoom, pan, font, color } = opts;
  const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
  const px = PIXELS_PER_FOOT * zoom;
  const lineColor = color ?? GRAPHITE;
  const lineWidth = Math.max(0.8, Math.min(1.25, px * 0.05));
  const material = outdoorMaterial(o);
  const pieces = outdoorPolygons(o);
  if (pieces.length === 0) return;
  const edge = (a: Point, b: Point, seed: string) =>
    drawInkLine(ctx, toScreen(a), toScreen(b), {
      color: lineColor,
      width: lineWidth,
      seed: `${o.id}-${seed}`,
      wobble: 0.25,
      overshootStart: 1.5,
      overshootEnd: 1.5,
    });

  if (o.kind === "path" && material === "stones") {
    drawStones(ctx, o, { toScreen, lineColor, lineWidth, px });
    return;
  }

  // The ground, then its pattern.
  ctx.save();
  ctx.fillStyle = PAPER;
  for (const piece of pieces) {
    polyPath(ctx, piece.map(toScreen));
    ctx.fill();
  }
  ctx.restore();
  const pattern = PATTERN[material];
  if (pattern) {
    if (isSurface(o.kind)) drawGroundPattern(ctx, outdoorOutline(o), pattern, zoom, pan);
    else
      for (const piece of pieces) {
        drawGroundPattern(ctx, piece, pattern, zoom, pan, Math.atan2(piece[1].y - piece[0].y, piece[1].x - piece[0].x));
      }
  }

  if (isSurface(o.kind)) {
    o.points.forEach((p, i) => {
      const side = outdoorSide(o, i);
      if (side.length === 2) edge(p, side[1], `e${i}`);
      else drawInkCurve(ctx, side.map(toScreen), { color: lineColor, width: lineWidth, seed: `${o.id}-e${i}` });
    });
    // A porch's posts, holding up its roof.
    const posts = porchPosts(floor, o);
    if (posts.length > 0) {
      const a = o.points[0];
      const b = o.points[1];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const half = (PORCH_POST_FT / 2) * px;
      ctx.save();
      ctx.fillStyle = color ?? INK;
      for (const post of posts) {
        const c = toScreen(post);
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(angle);
        ctx.fillRect(-half, -half, half * 2, half * 2);
        ctx.restore();
      }
      ctx.restore();
    }
    // A bed isn't lettered: it's plain to see, and its plants stand over the middle of it.
    if (opts.label && o.kind !== "bed") letterSurface(ctx, o, { toScreen, px, font, color: color ?? GRAPHITE });
  } else {
    // A path: its two sides, squared off at its ends.
    pieces.forEach((piece, i) => {
      edge(piece[0], piece[1], `l${i}`);
      edge(piece[3], piece[2], `r${i}`);
    });
    edge(pieces[0][0], pieces[0][3], "start");
    const last = pieces[pieces.length - 1];
    edge(last[1], last[2], "end");
    if (material === "concrete") {
      const half = outdoorWidth(o) / 2;
      const joints = alongLine(o.points, WALK_JOINT_FT, WALK_JOINT_FT);
      const total = joints.length;
      ctx.save();
      ctx.strokeStyle = lineColor;
      ctx.globalAlpha *= 0.55;
      ctx.lineWidth = lineWidth * 0.7;
      ctx.beginPath();
      joints.forEach(({ at, dir }, i) => {
        // Not one right at the far end, where the walk stops anyway.
        if (i === total - 1 && distance(at, o.points[o.points.length - 1]) < 0.5) return;
        const n = { x: -dir.y * half, y: dir.x * half };
        const p = toScreen({ x: at.x + n.x, y: at.y + n.y });
        const q = toScreen({ x: at.x - n.x, y: at.y - n.y });
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Stepping stones: slabs laid across the path's line, each set a little askew. */
function drawStones(
  ctx: CanvasRenderingContext2D,
  o: Outdoor,
  { toScreen, lineColor, lineWidth, px }: { toScreen: (p: Point) => Point; lineColor: string; lineWidth: number; px: number }
) {
  const rand = seededRandom(o.id);
  const across = Math.min(outdoorWidth(o) * 0.85, 2.25);
  const along = Math.min(1.25, across * 0.75);
  const length = o.points.slice(1).reduce((sum, p, i) => sum + distance(o.points[i], p), 0);
  const count = Math.max(1, Math.round(length / STONE_SPACING_FT));
  const spacing = length / count;
  for (const { at, dir } of alongLine(o.points, spacing, spacing / 2)) {
    const c = toScreen(at);
    const turn = Math.atan2(dir.y, dir.x) + (rand() - 0.5) * 0.25;
    const w = along * px * (0.9 + rand() * 0.2);
    const h = across * px * (0.9 + rand() * 0.15);
    const r = Math.min(w, h) * 0.3;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(turn);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, r);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }
}

/** "PATIO" and its size, in the middle of it, on a patch of paper so the pattern doesn't fight it. */
function letterSurface(
  ctx: CanvasRenderingContext2D,
  o: Outdoor,
  { toScreen, px, font, color }: { toScreen: (p: Point) => Point; px: number; font: string; color: string }
) {
  const area = outdoorArea(o);
  if (area < 24) return;
  const at = toScreen(polygonLabelPoint(o.points));
  const size = Math.max(9, Math.min(15, px * 0.42));
  const small = size * 0.78;
  const name = OUTDOOR_KINDS[o.kind].label.toUpperCase();
  const sqft = `${Math.round(area)} SQ FT`;
  ctx.save();
  ctx.font = `${size}px ${font}`;
  ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
  const w1 = ctx.measureText(name).width;
  ctx.font = `${small}px ${font}`;
  const w2 = ctx.measureText(sqft).width;
  const w = Math.max(w1, w2) + size * 0.8;
  const h = size + small + size * 0.6;
  ctx.fillStyle = PAPER;
  ctx.globalAlpha *= 0.9;
  ctx.fillRect(at.x - w / 2, at.y - h / 2, w, h);
  ctx.globalAlpha /= 0.9;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${size}px ${font}`;
  ctx.fillText(name, at.x, at.y - small * 0.55);
  ctx.font = `${small}px ${font}`;
  ctx.letterSpacing = `${small * LETTER_SPACING_EM}px`;
  ctx.fillText(sqft, at.x, at.y + size * 0.6);
  ctx.restore();
}

/** Everything outdoors on the floor: paths, then patios, decks and porches over them. */
export function OutdoorDrawings({
  floor,
  zoom,
  pan,
  font,
  selectedId,
}: {
  floor: Floor;
  zoom: number;
  pan: Point;
  font: string;
  selectedId: string | null;
}) {
  const list = drawOrder(outdoors(floor));
  if (list.length === 0) return null;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        for (const o of list) {
          drawOutdoor(ctx, floor, o, { zoom, pan, font, color: o.id === selectedId ? BLUE_PENCIL : undefined, label: true });
        }
      }}
    />
  );
}

/**
 * One being drawn: what's been clicked so far and on to the cursor, at half strength, with the
 * length of the side being drawn.
 */
export function OutdoorDraft({
  floor,
  kind,
  material,
  width,
  points,
  curved = false,
  cursor,
  closes,
  zoom,
  pan,
  font,
}: {
  floor: Floor;
  kind: OutdoorKind;
  material: OutdoorMaterial;
  width: number;
  points: Point[];
  /** A bed with curved edges. */
  curved?: boolean;
  cursor: Point | null;
  closes: boolean;
  zoom: number;
  pan: Point;
  font: string;
}) {
  const pts = cursor && !closes ? [...points, cursor] : points;
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
        const shape: Outdoor = { id: "draft", kind, material, width, points: pts, ...(curved && { curves: curvesFor(floor, pts) }) };
        ctx.save();
        ctx.globalAlpha = 0.6;
        if (isSurface(kind) ? pts.length >= 3 : pts.length >= 2) drawOutdoor(ctx, floor, shape, { zoom, pan, font, color: BLUE_PENCIL });
        else if (pts.length === 2) {
          drawInkLine(ctx, toScreen(pts[0]), toScreen(pts[1]), { color: BLUE_PENCIL, width: 1.2, seed: "draft" });
        }
        ctx.restore();
        // The corners so far; the first gets a ring once there's enough to close on it.
        ctx.save();
        ctx.strokeStyle = BLUE_PENCIL;
        ctx.fillStyle = PAPER;
        ctx.lineWidth = 1.5;
        points.forEach((p, i) => {
          const c = toScreen(p);
          ctx.beginPath();
          ctx.arc(c.x, c.y, i === 0 && isSurface(kind) && points.length >= 3 ? (closes ? 7 : 5) : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        if (cursor) {
          const c = toScreen(cursor);
          ctx.beginPath();
          ctx.moveTo(c.x - 6, c.y);
          ctx.lineTo(c.x + 6, c.y);
          ctx.moveTo(c.x, c.y - 6);
          ctx.lineTo(c.x, c.y + 6);
          ctx.stroke();
        }
        // The side being drawn, measured.
        const last = points[points.length - 1];
        const end = closes ? points[0] : cursor;
        if (last && end && distance(last, end) >= 0.1) {
          const c = toScreen(end);
          const size = 15;
          ctx.font = `${size}px ${font}`;
          ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
          ctx.fillStyle = BLUE_PENCIL;
          ctx.fillText(formatFeetInches(distance(last, end)), c.x + 12, c.y - 12);
        }
        ctx.restore();
      }}
    />
  );
}

/** The length of each side of the selected one, in blue pencil, just outside it. */
export function OutdoorSides({ outdoor, zoom, pan, font }: { outdoor: Outdoor; zoom: number; pan: Point; font: string }) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const pts = outdoor.points;
        const closed = isSurface(outdoor.kind);
        const n = closed ? pts.length : pts.length - 1;
        // Which way is out, for a closed outline.
        let signed = 0;
        if (closed) pts.forEach((a, i) => (signed += a.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * a.y));
        const size = 13;
        ctx.save();
        ctx.font = `${size}px ${font}`;
        ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
        ctx.fillStyle = BLUE_PENCIL;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < n; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const across = distance(a, b);
          if (across < 0.5) continue;
          // Round a curve, its length is the edging it'd take.
          const side = closed ? outdoorSide(outdoor, i) : [a, b];
          const curve = side.length > 2;
          const len = curve ? pathLength(side) : across;
          const mid = curve ? side[Math.floor(side.length / 2)] : toMid(a, b);
          const out = closed ? (signed > 0 ? -1 : 1) : 1;
          const reach = (closed ? 0 : outdoorWidth(outdoor) / 2) * PIXELS_PER_FOOT * zoom + 12;
          const nx = (-(b.y - a.y) / across) * out;
          const ny = ((b.x - a.x) / across) * out;
          const c = worldToScreen(mid, zoom, pan);
          ctx.fillText(formatFeetInches(len), c.x + nx * reach, c.y + ny * reach);
        }
        ctx.restore();
      }}
    />
  );
}

function toMid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Hit areas to pick a patio, deck, porch or path, and drag it somewhere else. */
export function OutdoorHits({
  floor,
  zoom,
  pan,
  onSelect,
  onMoveStart,
  onMove,
  onMoveEnd,
}: {
  floor: Floor;
  zoom: number;
  pan: Point;
  onSelect: (id: string) => void;
  onMoveStart: (o: Outdoor) => void;
  /** How far (plan feet) it's been dragged, and whether ⌘ is held. */
  onMove: (delta: Point, free: boolean) => void;
  onMoveEnd: () => void;
}) {
  const grab = useRef<Point | null>(null);
  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  const pointerWorld = (e: KonvaEventObject<DragEvent | MouseEvent>): Point | null => {
    const pointer = e.target.getStage()?.getPointerPosition();
    return pointer ? screenToWorld(pointer, zoom, pan) : null;
  };
  return (
    <Group>
      {drawOrder(outdoors(floor)).map((o) => (
        <Group
          key={o.id}
          name="outdoor"
          draggable
          onClick={() => onSelect(o.id)}
          onTap={() => onSelect(o.id)}
          onMouseEnter={(e) => setCursor(e, "move")}
          onMouseLeave={(e) => setCursor(e, "")}
          // Where it was grabbed: on the press, since the drag only starts once the pointer's moved.
          onMouseDown={(e) => {
            grab.current = pointerWorld(e);
          }}
          onDragStart={(e) => {
            onSelect(o.id);
            grab.current ??= pointerWorld(e);
            onMoveStart(o);
          }}
          onDragMove={(e) => {
            e.target.position({ x: 0, y: 0 });
            const at = pointerWorld(e);
            if (!at || !grab.current) return;
            onMove({ x: at.x - grab.current.x, y: at.y - grab.current.y }, snapOff(e.evt));
          }}
          onDragEnd={(e) => {
            e.target.position({ x: 0, y: 0 });
            grab.current = null;
            onMoveEnd();
          }}
        >
          {outdoorPolygons(o).map((piece, i) => (
            <Line
              key={i}
              name="outdoor"
              points={piece.flatMap((p) => {
                const s = worldToScreen(p, zoom, pan);
                return [s.x, s.y];
              })}
              closed
              fill="#000"
              opacity={0}
            />
          ))}
        </Group>
      ))}
    </Group>
  );
}

/**
 * The selected one's corners (or a path's points), to drag; and a smaller knob on each side,
 * which pulls out a new corner there. Double-click a corner to take it out. A bed's corners
 * switch between square and curved with a click, and their knobs show which they are.
 */
export function OutdoorHandles({
  outdoor,
  zoom,
  pan,
  onStart,
  onDrag,
  onEnd,
  onToggle,
  onRemove,
}: {
  outdoor: Outdoor;
  zoom: number;
  pan: Point;
  /** Which corner: `insert` when it's a new one pulled out of the side before `index`. */
  onStart: (index: number, insert: boolean) => void;
  onDrag: (pointer: Point, free: boolean) => void;
  onEnd: () => void;
  /** Clicked without dragging. */
  onToggle?: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  const bed = outdoor.kind === "bed";
  const pts = outdoor.points;
  const closed = isSurface(outdoor.kind);
  const min = closed ? 3 : 2;
  const sides = closed ? pts.length : pts.length - 1;
  function begin(e: KonvaEventObject<MouseEvent>, index: number, insert: boolean) {
    if (e.evt.button !== 0) return;
    e.cancelBubble = true;
    const container = e.target.getStage()?.container();
    if (!container) return;
    onStart(index, insert);
    container.style.cursor = "grabbing";
    const from = { x: e.evt.clientX, y: e.evt.clientY };
    let dragging = insert;
    const move = (ev: MouseEvent) => {
      // A hair's movement is still a click.
      if (!dragging && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 3) return;
      dragging = true;
      const rect = container.getBoundingClientRect();
      onDrag({ x: ev.clientX - rect.left, y: ev.clientY - rect.top }, ev.metaKey || ev.ctrlKey);
    };
    const up = (ev: MouseEvent) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      container.style.cursor = "";
      onEnd();
      // (Not the second click of a double-click, which takes the corner out.)
      if (!dragging && ev.detail < 2) onToggle?.(index);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }
  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  return (
    <Group>
      {Array.from({ length: sides }, (_, i) => {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (distance(a, b) * PIXELS_PER_FOOT * zoom < 28) return null;
        const side = closed ? outdoorSide(outdoor, i) : [a, b];
        const c = worldToScreen(side.length > 2 ? side[Math.floor(side.length / 2)] : toMid(a, b), zoom, pan);
        return (
          <Group key={`m${i}`}>
            <Circle x={c.x} y={c.y} radius={3.5} fill={PAPER} stroke={BLUE_PENCIL} strokeWidth={1.1} opacity={0.8} listening={false} />
            <Circle
              x={c.x}
              y={c.y}
              radius={8}
              fill="#000"
              opacity={0}
              onMouseEnter={(e) => setCursor(e, "pointer")}
              onMouseLeave={(e) => setCursor(e, "")}
              onMouseDown={(e) => begin(e, i + 1, true)}
            />
          </Group>
        );
      })}
      {pts.map((p, i) => {
        const c = worldToScreen(p, zoom, pan);
        return (
          <Group key={`v${i}`}>
            {bed && !outdoor.curves?.[i] ? (
              <Rect x={c.x - 4.75} y={c.y - 4.75} width={9.5} height={9.5} fill={PAPER} stroke={BLUE_PENCIL} strokeWidth={1.5} listening={false} />
            ) : (
              <Circle x={c.x} y={c.y} radius={5.5} fill={PAPER} stroke={BLUE_PENCIL} strokeWidth={1.5} listening={false} />
            )}
            <Circle
              x={c.x}
              y={c.y}
              radius={10}
              fill="#000"
              opacity={0}
              onMouseEnter={(e) => setCursor(e, "pointer")}
              onMouseLeave={(e) => setCursor(e, "")}
              onMouseDown={(e) => begin(e, i, false)}
              onDblClick={(e) => {
                e.cancelBubble = true;
                if (pts.length > min) onRemove(i);
              }}
            />
          </Group>
        );
      })}
    </Group>
  );
}
