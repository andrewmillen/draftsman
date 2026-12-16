"use client";

import { useRef } from "react";
import { Group, Line, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLOCKED, BLUE_PENCIL, BLUE_PENCIL_FILL, FAINT_GRAPHITE, GRAPHITE, INK, PAPER, POCHE, drawInkLine, fillPolygon } from "@/lib/drafting";
import type { Floor, Opening, Point, Tool } from "@/lib/types";
import { pointAlongSegment, projectOntoSegment, wallPolygon } from "@/lib/geometry";
import { GARAGE_DOOR_HEIGHT_IN, isPair, isPairStyle, swingReach, windowUnits } from "@/lib/catalog";
import { bayGeometry, bayWallParts, type Local } from "@/lib/bay";
import { clampOpeningOffset, outwardSide } from "@/lib/openingPlacement";
import { snapOff } from "@/lib/keys";
import { PIXELS_PER_FOOT, worldToScreen, screenToWorld } from "@/lib/units";
import { wallEnds } from "@/lib/wallAxis";
import { INSET_REBATE_IN, INSET_SETBACK_IN, INSET_UNIT_IN, insetFits, insetSide } from "@/lib/insetWindows";

type OpeningLayerProps = {
  floor: Floor;
  zoom: number;
  pan: Point;
  tool: Tool;
  /** The walls layer is locked: doors and windows can be seen but not picked or moved. */
  locked?: boolean;
  selectedOpeningId: string | null;
  /** Several picked at once (Multi-select). */
  selectedOpeningIds?: string[];
  onSelect?: (id: string) => void;
  /** `free` when a modifier is held to skip snapping. */
  onMove?: (id: string, offset: number, free: boolean) => void;
  /** Bracket a drag, so sliding an opening along its wall is one undo step. */
  onMoveStart?: () => void;
  onMoveEnd?: () => void;
};

/** Where an opening sits on its wall, in world coordinates. */
export type OpeningFrame = {
  gapStart: Point;
  gapEnd: Point;
  center: Point;
  /** Unit vector along the wall, start -> end. */
  dir: Point;
  /** Unit normal, (-dir.y, dir.x). */
  normal: Point;
  wallLength: number;
};

export function openingFrame(opening: Opening, wallStart: Point, wallEnd: Point): OpeningFrame {
  const wallLength = Math.hypot(wallEnd.x - wallStart.x, wallEnd.y - wallStart.y) || 1;
  const dir = { x: (wallEnd.x - wallStart.x) / wallLength, y: (wallEnd.y - wallStart.y) / wallLength };
  return {
    gapStart: pointAlongSegment(wallStart, wallEnd, Math.max(0, opening.offset - opening.width / 2)),
    gapEnd: pointAlongSegment(wallStart, wallEnd, opening.offset + opening.width / 2),
    center: pointAlongSegment(wallStart, wallEnd, opening.offset),
    dir,
    normal: { x: -dir.y, y: dir.x },
    wallLength,
  };
}

export default function OpeningLayer({
  floor,
  zoom,
  pan,
  tool,
  locked = false,
  selectedOpeningId,
  selectedOpeningIds,
  onSelect,
  onMove,
  onMoveStart,
  onMoveEnd,
}: OpeningLayerProps) {
  // While drawing walls, panning or box-selecting, clicks belong to the canvas.
  const interactive = tool !== "wall" && tool !== "multiselect" && !locked;
  const picked = new Set(selectedOpeningIds ?? []);
  return (
    <Group listening={interactive}>
      {floor.openings.map((opening) => {
        const wall = floor.walls.find((w) => w.id === opening.wallId);
        if (!wall) return null;
        const [start, end] = wallEnds(floor, wall);
        if (!start || !end) return null;

        return (
          <OpeningSymbol
            key={opening.id}
            opening={opening}
            wallStart={start}
            wallEnd={end}
            thickness={wall.thickness}
            inset={insetSide(floor, opening, wall) ?? undefined}
            seat={opening.kind === "window" && opening.seat && opening.windowStyle !== "bay" ? (outwardSide(floor, opening) ?? opening.swing ?? 1) : undefined}
            zoom={zoom}
            pan={pan}
            selected={opening.id === selectedOpeningId || picked.has(opening.id)}
            onSelect={() => onSelect?.(opening.id)}
            onMove={(offset, free) => onMove?.(opening.id, offset, free)}
            onMoveStart={onMoveStart}
            onMoveEnd={onMoveEnd}
          />
        );
      })}
    </Group>
  );
}

/** How strongly a set-in window's deep sill is toned: light, like a half wall's top. */
const SILL_ALPHA = 0.3;

/** px: the smallest hit area across a wall, so thin openings are still easy to grab. */
const MIN_HIT_DEPTH_PX = 14;

function OpeningSymbol({
  opening,
  wallStart,
  wallEnd,
  thickness,
  inset,
  seat,
  zoom,
  pan,
  selected,
  onSelect,
  onMove,
  onMoveStart,
  onMoveEnd,
}: {
  opening: Opening;
  wallStart: Point;
  wallEnd: Point;
  thickness: number;
  /** For a window set into the wall's depth (thick stone, see setsInWall): which side's outdoors. */
  inset?: 1 | -1;
  /** For a window with a seat built in under it: which side's outdoors (the seat's on the other). */
  seat?: 1 | -1;
  zoom: number;
  pan: Point;
  selected: boolean;
  onSelect: () => void;
  onMove: (offset: number, free: boolean) => void;
  onMoveStart?: () => void;
  onMoveEnd?: () => void;
}) {
  const frame = openingFrame(opening, wallStart, wallEnd);
  const { gapStart, gapEnd, normal } = frame;
  const half = thickness / 2;
  const pxPerFoot = PIXELS_PER_FOOT * zoom;
  const minHalfDepth = MIN_HIT_DEPTH_PX / 2 / pxPerFoot;

  // The hit area covers the whole symbol: the gap in the wall plus, for swinging doors, the
  // area the leaf sweeps through. That's what people reach for when they grab a door.
  const swing = opening.swing ?? 1;
  const sweepDepth = swingReach(opening);
  const back = Math.max(half, minHalfDepth);
  // Swings and a bay's projection start at the wall's face, half a wall out from the centerline.
  const front = Math.max(half, minHalfDepth, sweepDepth > 0 ? half + sweepDepth : 0);
  const across = (p: Point, d: number) => ({ x: p.x + normal.x * swing * d, y: p.y + normal.y * swing * d });
  const hitPolygon = [across(gapStart, -back), across(gapEnd, -back), across(gapEnd, front), across(gapStart, front)]
    .map((p) => worldToScreen(p, zoom, pan))
    .flatMap((p) => [p.x, p.y]);

  // Offset between where the door was grabbed and its center, so it doesn't jump to the cursor.
  const grabDeltaRef = useRef(0);

  function pointerOffset(e: KonvaEventObject<DragEvent>): number | null {
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return null;
    return projectOntoSegment(screenToWorld(pointer, zoom, pan), wallStart, wallEnd);
  }

  function setCursor(e: KonvaEventObject<MouseEvent>, cursor: string) {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  }

  return (
    <Group>
      <Line
        name="opening"
        points={hitPolygon}
        closed
        fill="#000"
        opacity={0}
        draggable
        onClick={onSelect}
        onTap={onSelect}
        onMouseEnter={(e) => setCursor(e, "move")}
        onMouseLeave={(e) => setCursor(e, "")}
        onDragStart={(e) => {
          onSelect();
          onMoveStart?.();
          const at = pointerOffset(e);
          grabDeltaRef.current = at === null ? 0 : opening.offset - at;
        }}
        onDragMove={(e) => {
          // The shape itself stays put; we move the opening along its wall instead.
          e.target.position({ x: 0, y: 0 });
          const at = pointerOffset(e);
          if (at === null) return;
          onMove(clampOpeningOffset(at + grabDeltaRef.current, opening.width, frame.wallLength), snapOff(e.evt));
        }}
        onDragEnd={(e) => {
          e.target.position({ x: 0, y: 0 });
          onMoveEnd?.();
        }}
      />

      <Shape
        listening={false}
        sceneFunc={(context) => {
          const ctx = context._context;
          const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
          if (opening.kind === "door") {
            drawDoor(ctx, { opening, frame, toScreen, pxPerFoot, selected, half });
          } else {
            drawWindow(ctx, { opening, frame, half, toScreen, pxPerFoot, selected, seed: opening.id, inset });
            if (seat) drawWindowSeat(ctx, { opening, frame, half, out: seat, inset: inset !== undefined, toScreen, selected });
          }
        }}
      />
    </Group>
  );
}

/** How deep a window seat is (feet): 18", from the window's frame, or from the wall's face. */
const WINDOW_SEAT_FT = 1.5;

/**
 * A seat built in under a window, on the room side: in a stone wall's deep reveal, from the
 * window's frame out into the room, or from the face of a thinner wall. Its top, then its
 * cushions, each up to about 30" long.
 */
function drawWindowSeat(
  ctx: CanvasRenderingContext2D,
  {
    opening,
    frame,
    half,
    out,
    inset,
    toScreen,
    selected,
  }: { opening: Opening; frame: OpeningFrame; half: number; out: 1 | -1; inset: boolean; toScreen: (p: Point) => Point; selected: boolean }
) {
  const { gapStart: start, normal, dir } = frame;
  const at = (along: number, across: number) =>
    toScreen({ x: start.x + dir.x * along + normal.x * across, y: start.y + dir.y * along + normal.y * across });
  const w = opening.width;
  // Across the wall, from its back (at the window) to its front edge, in the room.
  const from = inset && insetFits(2 * half) ? out * (half - (INSET_SETBACK_IN + INSET_UNIT_IN) / 12) : -out * half;
  const to = from - out * WINDOW_SEAT_FT;
  const color = selected ? BLUE_PENCIL : INK;
  const light = selected ? BLUE_PENCIL : GRAPHITE;
  const top = [at(0, from), at(w, from), at(w, to), at(0, to)];
  fillPolygon(ctx, top, selected ? BLUE_PENCIL_FILL : PAPER);
  for (let i = 0; i < 4; i++) {
    drawInkLine(ctx, top[i], top[(i + 1) % 4], { seed: `${opening.id}:seat${i}`, color, width: 0.9, wobble: 0 });
  }
  const pad = 1.5 / 12;
  const cushions = Math.max(1, Math.ceil((w - 2 * pad) / 2.5));
  const each = (w - 2 * pad) / cushions;
  for (let i = 0; i < cushions; i++) {
    const u0 = pad + i * each + (i > 0 ? 0.5 / 12 : 0);
    const u1 = pad + (i + 1) * each - (i < cushions - 1 ? 0.5 / 12 : 0);
    const a = from - out * pad;
    const b = to + out * pad;
    const c = [at(u0, a), at(u1, a), at(u1, b), at(u0, b)];
    ctx.save();
    ctx.beginPath();
    c.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }
}


/**
 * A see-through preview of a door or window that's about to be placed: the wall opened up where
 * it would be cut, and the symbol drawn as it will look, at half strength. `floating` is one
 * carried under the cursor with no wall in reach yet: fainter, until it snaps onto a wall.
 */
export function OpeningGhost({
  opening,
  wallStart,
  wallEnd,
  thickness,
  inset,
  zoom,
  pan,
  blocked,
  floating = false,
}: {
  opening: Opening;
  wallStart: Point;
  wallEnd: Point;
  thickness: number;
  /** Which side's outdoors, for a window set into the wall's depth (see setsInWall). */
  inset?: 1 | -1;
  zoom: number;
  pan: Point;
  blocked: boolean;
  floating?: boolean;
}) {
  const frame = openingFrame(opening, wallStart, wallEnd);
  const tint = blocked ? BLOCKED : undefined;
  return (
    <Group listening={false} opacity={floating ? 0.4 : 0.5}>
      <Shape
        sceneFunc={(context) => {
          const ctx = context._context;
          const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
          // Cut the opening out of the wall (slightly oversize so no poché peeks through). A bay
          // cuts its own, mitered where the wall bends out.
          const bay = opening.kind === "window" && opening.windowStyle === "bay";
          if (!bay) fillPolygon(ctx, wallPolygon(frame.gapStart, frame.gapEnd, thickness + 0.04).map(toScreen), PAPER);
          const jambs = bay ? [] : [frame.gapStart, frame.gapEnd];
          for (const [i, j] of jambs.entries()) {
            const a = toScreen({ x: j.x + frame.normal.x * (thickness / 2), y: j.y + frame.normal.y * (thickness / 2) });
            const b = toScreen({ x: j.x - frame.normal.x * (thickness / 2), y: j.y - frame.normal.y * (thickness / 2) });
            drawInkLine(ctx, a, b, { seed: `ghost-jamb${i}`, color: tint ?? INK, width: 1.35, wobble: 0 });
          }
          if (opening.kind === "door") {
            drawDoor(ctx, { opening, frame, toScreen, pxPerFoot: PIXELS_PER_FOOT * zoom, selected: false, tint, half: thickness / 2 });
          } else {
            drawWindow(ctx, {
              opening,
              frame,
              half: thickness / 2,
              toScreen,
              pxPerFoot: PIXELS_PER_FOOT * zoom,
              selected: false,
              seed: "ghost",
              tint,
              inset,
              bayWalls: true,
            });
          }
        }}
      />
    </Group>
  );
}

/** Door leaf thickness, drawn to scale (1 3/4" is a standard interior door). */
const DOOR_LEAF_THICKNESS_FT = 1.75 / 12;
/** A garage door's sections, about 2" thick, and how far they lap the jambs. */
const GARAGE_PANEL_FT = 2 / 12;
const GARAGE_LAP_FT = 2 / 12;
/** The opener's rail runs on this far past the open door, to a motor about this big. */
const GARAGE_RAIL_FT = 3;
const GARAGE_MOTOR_FT = 1.25;

type DoorDrawing = {
  opening: Opening;
  frame: OpeningFrame;
  /** Overrides the ink color (e.g. red for a placement that isn't allowed). */
  tint?: string;
  toScreen: (p: Point) => Point;
  pxPerFoot: number;
  selected: boolean;
  /** Half the wall's thickness (feet): where the wall faces run. */
  half: number;
};

/**
 * A door in plan view, per style:
 * - single: one leaf drawn open at 90deg, with a thin swing arc back to the strike jamb,
 * - double: two half-width leaves hinged at each jamb, arcs meeting in the middle,
 * - french: a double door whose leaves are drawn glazed (a light line down each),
 * - pocket: no swing; the leaf partly drawn out of a dashed pocket inside the wall,
 * - bifold: each leaf's two panels drawn half folded, a V out from the jamb, with no arc (a pair
 *   from 4' wide, folding to each jamb),
 * - garage: an overhead door, closed across the inside face of the wall, and dashed above it,
 *   rolled up into the garage on its tracks, with the opener's rail running on back,
 * - opening: no door at all. The header (or arch) above is dashed across the gap along both wall
 *   faces: it's overhead, above the height a plan is cut at, and things above the cut are dashed.
 */
function drawDoor(ctx: CanvasRenderingContext2D, { opening, frame, toScreen, pxPerFoot, selected, tint, half }: DoorDrawing) {
  const color = tint ?? (selected ? BLUE_PENCIL : INK);
  const lightColor = tint ?? (selected ? BLUE_PENCIL : GRAPHITE);
  const style = opening.style ?? "single";
  const swing = opening.swing ?? 1;
  const { gapStart, gapEnd, dir, normal } = frame;
  const swingDir = { x: normal.x * swing, y: normal.y * swing };
  const leafT = DOOR_LEAF_THICKNESS_FT;
  const at = (p: Point, along: number, out = 0) => ({
    x: p.x + dir.x * along + swingDir.x * out,
    y: p.y + dir.y * along + swingDir.y * out,
  });

  if (style === "opening") {
    ctx.save();
    ctx.setLineDash([5, 3.5]);
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (const side of [half, -half]) {
      const a = toScreen({ x: gapStart.x + normal.x * side, y: gapStart.y + normal.y * side });
      const b = toScreen({ x: gapEnd.x + normal.x * side, y: gapEnd.y + normal.y * side });
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === "slider") {
    // Two glass panels, each a little over half the width, in tracks a little apart across the
    // wall and overlapping at the middle, as a sliding window's sashes are. The one that slides
    // runs on the inside track (the "swing" side) and closes at the "hinge" end; an arrow on it
    // points the way it opens, across the fixed one.
    const w = opening.width;
    const track = Math.min(half * 0.35, 1.5 / 12);
    const panelT = Math.min(half * 0.3, 1.75 / 12);
    const panel = (from: number, to: number, center: number, key: string) => {
      drawLeafRect(
        ctx,
        [at(gapStart, from, center - panelT / 2), at(gapStart, to, center - panelT / 2), at(gapStart, to, center + panelT / 2), at(gapStart, from, center + panelT / 2)].map(
          toScreen
        ),
        color,
        `${opening.id}:${key}`
      );
      // The glass, a light line down the panel.
      const g0 = toScreen(at(gapStart, from + w * 0.03, center));
      const g1 = toScreen(at(gapStart, to - w * 0.03, center));
      ctx.save();
      ctx.strokeStyle = lightColor;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(g0.x, g0.y);
      ctx.lineTo(g1.x, g1.y);
      ctx.stroke();
      ctx.restore();
    };
    const atEnd = Boolean(opening.hingeAtEnd);
    const sliding: [number, number] = atEnd ? [w * 0.44, w] : [0, w * 0.56];
    const fixed: [number, number] = atEnd ? [0, w * 0.56] : [w * 0.44, w];
    panel(fixed[0], fixed[1], -track, "fixed");
    panel(sliding[0], sliding[1], track, "sliding");
    // The arrow: out from the panel's middle, the way it slides, just inside the room.
    const way = atEnd ? -1 : 1;
    const mid = (sliding[0] + sliding[1]) / 2;
    const reach = Math.min(w * 0.22, 1.25);
    const off = half + Math.min(0.35, w * 0.06);
    const tail = toScreen(at(gapStart, mid - (way * reach) / 2, off));
    const head = toScreen(at(gapStart, mid + (way * reach) / 2, off));
    const len = Math.hypot(head.x - tail.x, head.y - tail.y) || 1;
    const ux = (head.x - tail.x) / len;
    const uy = (head.y - tail.y) / len;
    const barb = Math.min(6, len * 0.3);
    ctx.save();
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    for (const s of [1, -1]) {
      ctx.moveTo(head.x, head.y);
      ctx.lineTo(head.x - ux * barb - uy * barb * 0.55 * s, head.y - uy * barb + ux * barb * 0.55 * s);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === "garage") {
    const w = opening.width;
    const panelT = GARAGE_PANEL_FT;
    // Hung behind the opening, against the wall's inside face, lapping the jambs a little.
    const lap = Math.min(GARAGE_LAP_FT, w * 0.02);
    drawLeafRect(
      ctx,
      [at(gapStart, -lap, half), at(gapStart, w + lap, half), at(gapStart, w + lap, half + panelT), at(gapStart, -lap, half + panelT)].map(toScreen),
      color,
      `${opening.id}:garage`
    );
    // Overhead, so dashed: the door rolled up to lie on its tracks, as deep as it's tall, and the
    // opener's rail on back to its motor.
    const from = half + panelT;
    const to = from + GARAGE_DOOR_HEIGHT_IN / 12;
    const rail = to + GARAGE_RAIL_FT;
    const motor = GARAGE_MOTOR_FT;
    const path = (points: Point[]) =>
      points.map(toScreen).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.save();
    ctx.setLineDash([5, 3.5]);
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    path([at(gapStart, 0, from), at(gapStart, 0, to), at(gapStart, w, to), at(gapStart, w, from)]);
    path([at(gapStart, w / 2, to), at(gapStart, w / 2, rail)]);
    path([
      at(gapStart, w / 2 - motor / 2, rail),
      at(gapStart, w / 2 + motor / 2, rail),
      at(gapStart, w / 2 + motor / 2, rail + motor * 0.7),
      at(gapStart, w / 2 - motor / 2, rail + motor * 0.7),
      at(gapStart, w / 2 - motor / 2, rail),
    ]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === "pocket") {
    // Pocket on the "hinge" side: the cavity runs into the wall beyond that jamb.
    const jamb = opening.hingeAtEnd ? gapEnd : gapStart;
    const into = opening.hingeAtEnd ? 1 : -1; // along the wall, away from the opening
    const w = opening.width;
    const pocket = [at(jamb, 0, -leafT), at(jamb, into * w, -leafT), at(jamb, into * w, leafT), at(jamb, 0, leafT)].map(toScreen);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    pocket.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    // The leaf, pulled a third of the way out across the opening.
    const out = -into * w * 0.35;
    drawLeafRect(ctx, [at(jamb, into * w * 0.15, -leafT / 2), at(jamb, out, -leafT / 2), at(jamb, out, leafT / 2), at(jamb, into * w * 0.15, leafT / 2)].map(toScreen), color, `${opening.id}:pocket`);
    return;
  }

  if (style === "bifold") {
    const leaves: { hinge: Point; toward: 1 | -1; length: number }[] = isPair(opening)
      ? [
          { hinge: gapStart, toward: 1, length: opening.width / 2 },
          { hinge: gapEnd, toward: -1, length: opening.width / 2 },
        ]
      : [{ hinge: opening.hingeAtEnd ? gapEnd : gapStart, toward: opening.hingeAtEnd ? -1 : 1, length: opening.width }];
    // Half folded: each panel at 55° to the wall, meeting at a crease out in the room, the far
    // panel's edge back on the track.
    const tilt = (55 * Math.PI) / 180;
    const panelRect = (p: Point, q: Point, key: string) => {
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const n = { x: (-(q.y - p.y) / len) * (leafT / 2), y: ((q.x - p.x) / len) * (leafT / 2) };
      drawLeafRect(
        ctx,
        [
          { x: p.x + n.x, y: p.y + n.y },
          { x: q.x + n.x, y: q.y + n.y },
          { x: q.x - n.x, y: q.y - n.y },
          { x: p.x - n.x, y: p.y - n.y },
        ].map(toScreen),
        color,
        `${opening.id}:${key}`
      );
    };
    leaves.forEach((leaf, i) => {
      const panel = leaf.length / 2;
      const crease = at(leaf.hinge, leaf.toward * panel * Math.cos(tilt), panel * Math.sin(tilt));
      const tip = at(leaf.hinge, leaf.toward * 2 * panel * Math.cos(tilt), 0);
      panelRect(leaf.hinge, crease, `bifold${i}a`);
      panelRect(crease, tip, `bifold${i}b`);
    });
    return;
  }

  const leaves: { hinge: Point; toward: 1 | -1; length: number }[] = isPairStyle(style)
    ? [
        { hinge: gapStart, toward: 1, length: opening.width / 2 },
        { hinge: gapEnd, toward: -1, length: opening.width / 2 },
      ]
    : [{ hinge: opening.hingeAtEnd ? gapEnd : gapStart, toward: opening.hingeAtEnd ? -1 : 1, length: opening.width }];

  leaves.forEach((leaf, i) => {
    // The leaf stands open at 90deg out of the wall from its hinge.
    const base = leaf.hinge;
    const corners = [
      base,
      at(base, 0, leaf.length),
      at(base, leaf.toward * leafT, leaf.length),
      at(base, leaf.toward * leafT, 0),
    ].map(toScreen);
    drawLeafRect(ctx, corners, color, `${opening.id}:leaf${i}`);
    if (style === "french") {
      // Glazing: a light line down the middle of each leaf.
      const g0 = toScreen(at(base, (leaf.toward * leafT) / 2, leaf.length * 0.08));
      const g1 = toScreen(at(base, (leaf.toward * leafT) / 2, leaf.length * 0.92));
      ctx.save();
      ctx.strokeStyle = lightColor;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(g0.x, g0.y);
      ctx.lineTo(g1.x, g1.y);
      ctx.stroke();
      ctx.restore();
    }

    // Swing arc from the open leaf's tip back to where it closes.
    const hingeS = toScreen(base);
    const radius = leaf.length * pxPerFoot;
    const closedAngle = Math.atan2(dir.y * leaf.toward, dir.x * leaf.toward);
    const openAngle = Math.atan2(swingDir.y, swingDir.x);
    const sweep = Math.atan2(Math.sin(openAngle - closedAngle), Math.cos(openAngle - closedAngle));
    ctx.save();
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(hingeS.x, hingeS.y, radius, closedAngle, openAngle, sweep < 0);
    ctx.stroke();
    ctx.restore();
  });
}

function drawLeafRect(ctx: CanvasRenderingContext2D, corners: Point[], color: string, seed: string) {
  fillPolygon(ctx, corners, PAPER);
  for (let i = 0; i < 4; i++) {
    drawInkLine(ctx, corners[i], corners[(i + 1) % 4], { seed: `${seed}:${i}`, color, width: 1.1, wobble: 0 });
  }
}

/**
 * A bay window in plan, drawn the way a drafter would. The bay is the outside wall bent out at
 * 45° (its walls are drawn with the wall, see bayWallPieces), so here:
 * - the floor of the bay, open to the room,
 * - the main wall carried across the opening as dashed lines along both faces: it continues
 *   overhead as a header, above the height the plan is cut at,
 * - a window set in each of the bay's three walls: the wall faces carried across as frame lines,
 *   and a single glass line down the middle.
 * `withWalls` draws the bay's walls too, for a placement preview that has no wall layer behind it.
 */
function drawBayWindow(
  ctx: CanvasRenderingContext2D,
  {
    opening,
    frame,
    half,
    toScreen,
    selected,
    seed,
    color,
    lightColor,
    withWalls = false,
  }: {
    opening: Opening;
    frame: OpeningFrame;
    half: number;
    toScreen: (p: Point) => Point;
    selected: boolean;
    seed: string;
    color: string;
    lightColor: string;
    withWalls?: boolean;
  }
) {
  const { dir, normal } = frame;
  const side = opening.swing ?? 1;
  const width = opening.width;
  // `u` from where the opening starts along the wall's centerline.
  const base = { x: frame.center.x - (dir.x * width) / 2, y: frame.center.y - (dir.y * width) / 2 };
  const screen = ({ u, v }: Local) =>
    toScreen({ x: base.x + dir.x * u + normal.x * side * v, y: base.y + dir.y * u + normal.y * side * v });
  const ink = (a: Local, b: Local, key: string, w = 0.9, c = color) =>
    drawInkLine(ctx, screen(a), screen(b), { seed: `${seed}:${key}`, color: c, width: w, wobble: 0 });
  const g = bayGeometry(width, half * 2);

  if (withWalls) {
    // Open the main wall where it bends out, then draw the bay's walls in its place.
    const cut = [g.outer[0], g.outer[3], g.inner[3], g.inner[0]];
    fillPolygon(ctx, cut.map(screen), PAPER);
    const parts = bayWallParts(g);
    for (const post of parts.posts) fillPolygon(ctx, post.map(screen), POCHE);
    parts.faces.forEach(([a, b], i) => ink(a, b, `wall${i}`, 1.35));
    parts.jambs.forEach(([a, b], i) => ink(a, b, `jamb${i}`, 1.35));
  }

  // The floor of the bay, open to the room.
  fillPolygon(ctx, g.inner.map(screen), selected ? BLUE_PENCIL_FILL : PAPER);

  // The wall overhead, dashed across the opening along both faces.
  ctx.save();
  ctx.setLineDash([5, 3.5]);
  ctx.strokeStyle = lightColor;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const [a, b] of [
    [g.outer[0], g.outer[3]],
    [g.inner[0], g.inner[3]],
  ]) {
    const p = screen(a);
    const q = screen(b);
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  ctx.restore();

  // A picked bay shows its whole outline in blue pencil, over the wall's ink.
  if (selected) {
    for (const [k, chain] of [g.outer, g.inner].entries()) {
      for (let i = 0; i < 3; i++) ink(chain[i], chain[i + 1], `pick${k}${i}`, 1.6);
    }
  }

  // The windows: frame lines along both faces, and the glass down the middle.
  g.windows.forEach(({ start, end }, i) => {
    fillPolygon(ctx, [start[0], end[0], end[1], start[1]].map(screen), selected ? BLUE_PENCIL_FILL : PAPER);
    ink(start[0], end[0], `frameOut${i}`);
    ink(start[1], end[1], `frameIn${i}`);
    const mid = (p: [Local, Local]) => ({ u: (p[0].u + p[1].u) / 2, v: (p[0].v + p[1].v) / 2 });
    ink(mid(start), mid(end), `glass${i}`, 1, lightColor);
    if (selected) {
      ink(start[0], start[1], `pickJamb${i}a`, 1.6);
      ink(end[0], end[1], `pickJamb${i}b`, 1.6);
    }
  });
}

/**
 * A plan-view window: the wall faces carried across the opening as thin frame lines, and the
 * sashes inside, per type:
 * - double-hung: a double glass line down the middle (the two sashes, one behind the other),
 * - sliding: two sashes side by side, offset across the wall and overlapping at the middle,
 * - casement: one glass line, with the sash drawn swung open outdoors and a dashed arc (pairs
 *   past 4' wide, hinged at each side),
 * - fixed: a single glass line: nothing moves,
 * - mulled (fixed or double-hung units joined side by side): each unit's glass, broken at the
 *   joints by a mullion drawn across the wall,
 * - bay: the wall bent out in three faces, a window in each, under a dashed header (see drawBayWindow).
 */
function drawWindow(
  ctx: CanvasRenderingContext2D,
  {
    opening,
    frame,
    half,
    toScreen,
    pxPerFoot,
    selected,
    seed,
    tint,
    bayWalls = false,
    inset,
  }: {
    opening: Opening;
    frame: OpeningFrame;
    half: number;
    toScreen: (p: Point) => Point;
    pxPerFoot: number;
    selected: boolean;
    seed: string;
    tint?: string;
    /** Draw a bay's walls along with its windows (a preview has no wall layer drawing them). */
    bayWalls?: boolean;
    /** Set the window into the wall's depth, as it's built in thick stone, on this side: outdoors. */
    inset?: 1 | -1;
  }
) {
  const { gapStart: start, gapEnd: end, normal, dir } = frame;
  const style = opening.windowStyle ?? "double-hung";
  const color = tint ?? (selected ? BLUE_PENCIL : INK);
  const lightColor = tint ?? (selected ? BLUE_PENCIL : GRAPHITE);
  const at = (p: Point, along: number, across: number) => ({
    x: p.x + dir.x * along + normal.x * across,
    y: p.y + dir.y * along + normal.y * across,
  });
  const offset = (p: Point, d: number) => toScreen(at(p, 0, d));
  const line = (a: Point, b: Point, key: string, width = 0.7, c = color) =>
    drawInkLine(ctx, toScreen(a), toScreen(b), { seed: `${seed}:${key}`, color: c, width, wobble: 0 });

  if (style === "bay") {
    drawBayWindow(ctx, { opening, frame, half, toScreen, selected, seed, color, lightColor, withWalls: bayWalls });
    return;
  }

  // Paper-white body, so the window reads as a light break in the wall's poché.
  fillPolygon(ctx, [offset(start, half), offset(end, half), offset(end, -half), offset(start, -half)], selected ? BLUE_PENCIL_FILL : PAPER);

  // In a thick stone wall the window's set in: the frame sits a little back from the outside
  // face, behind a rebate in the stone at each jamb that holds it, and the rest of the wall's
  // depth is a deep reveal inside: a sill you could set things on, toned light like a half wall's
  // top, with its edge along the inside face.
  const unitT = INSET_UNIT_IN / 12;
  const setback = INSET_SETBACK_IN / 12;
  if (inset && insetFits(2 * half)) {
    const out = inset;
    const w = opening.width;
    const rebate = Math.min(INSET_REBATE_IN / 12, w * 0.1);
    const sill = [at(start, 0, -out * half), at(start, w, -out * half), at(start, w, out * (half - setback - unitT)), at(start, 0, out * (half - setback - unitT))];
    ctx.save();
    ctx.globalAlpha *= SILL_ALPHA;
    fillPolygon(ctx, sill.map(toScreen), selected ? BLUE_PENCIL : FAINT_GRAPHITE);
    ctx.restore();
    line(sill[0], sill[1], "sill", 0.7, lightColor);
    // The outside sill, between the rebates.
    line(at(start, rebate, out * half), at(start, w - rebate, out * half), "sillOut", 0.6, lightColor);
    // The stone's rebate each side, outside the frame.
    for (const [i, [from, to]] of [
      [0, rebate],
      [w - rebate, w],
    ].entries()) {
      const pts = [at(start, from, out * half), at(start, to, out * half), at(start, to, out * (half - setback)), at(start, from, out * (half - setback))].map(toScreen);
      fillPolygon(ctx, pts, selected ? BLUE_PENCIL_FILL : POCHE);
      drawLeafRect(ctx, pts, color, `${seed}:rebate${i}`);
    }
    // The window itself, in its own depth.
    const mid = out * (half - setback - unitT / 2);
    const shift = (p: Point) => ({ x: p.x + normal.x * mid, y: p.y + normal.y * mid });
    drawWindow(ctx, {
      opening,
      frame: { ...frame, gapStart: shift(start), gapEnd: shift(end), center: shift(frame.center) },
      half: unitT / 2,
      toScreen,
      pxPerFoot,
      selected,
      seed,
      tint,
    });
    return;
  }

  for (const [i, d] of [half, -half].entries()) {
    drawInkLine(ctx, offset(start, d), offset(end, d), { seed: `${seed}:frame${i}`, color, width: 0.9, wobble: 0 });
  }

  const glass = Math.min(half * 0.18, 0.06);
  if (style === "double-hung" || style === "fixed") {
    // Mulled units share a mullion at each joint, about 2" wide, drawn across the wall; each
    // unit's glass stops at it.
    const units = windowUnits(opening);
    const unit = Math.hypot(end.x - start.x, end.y - start.y) / units;
    const mullion = units > 1 ? Math.min(2 / 12, unit * 0.15) : 0;
    for (let u = 0; u < units; u++) {
      const from = u * unit + (u > 0 ? mullion / 2 : 0);
      const to = (u + 1) * unit - (u < units - 1 ? mullion / 2 : 0);
      if (style === "fixed") line(at(start, from, 0), at(start, to, 0), `glass:${u}`, 1);
      else for (const [i, d] of [glass, -glass].entries()) line(at(start, from, d), at(start, to, d), `glass${i}:${u}`);
    }
    for (let u = 1; u < units; u++) {
      const c = u * unit;
      drawLeafRect(
        ctx,
        [at(start, c - mullion / 2, half), at(start, c + mullion / 2, half), at(start, c + mullion / 2, -half), at(start, c - mullion / 2, -half)].map(toScreen),
        color,
        `${seed}:mullion${u}`
      );
    }
    return;
  }
  // Sashes are drawn as slim frames, about 1 1/4" deep, so they read as parts and not stray lines.
  const sashT = Math.min(half * 0.3, 1.25 / 12);
  if (style === "sliding") {
    // Each sash a little over half the width, in its own track, overlapping at the middle.
    const track = Math.min(half * 0.32, 0.14);
    const w = opening.width;
    const rect = (from: number, to: number, center: number, key: string) =>
      drawLeafRect(
        ctx,
        [at(start, from, center - sashT / 2), at(start, to, center - sashT / 2), at(start, to, center + sashT / 2), at(start, from, center + sashT / 2)].map(toScreen),
        color,
        `${seed}:${key}`
      );
    rect(0, w * 0.56, track, "sashA");
    rect(w * 0.44, w, -track, "sashB");
    return;
  }

  // Casement: the glass line, and each sash swung 90° out from its hinge on the outdoor face.
  line(at(start, 0, 0), at(end, 0, 0), "glass", 0.7);
  const out = (opening.swing ?? 1) * half;
  const sign = opening.swing ?? 1;
  const sashes: { hinge: Point; toward: 1 | -1; length: number }[] = isPair(opening)
    ? [
        { hinge: start, toward: 1, length: opening.width / 2 },
        { hinge: end, toward: -1, length: opening.width / 2 },
      ]
    : [{ hinge: opening.hingeAtEnd ? end : start, toward: opening.hingeAtEnd ? -1 : 1, length: opening.width }];
  sashes.forEach((sash, i) => {
    const hinge = at(sash.hinge, 0, out);
    const t = sash.toward * sashT;
    drawLeafRect(
      ctx,
      [hinge, at(sash.hinge, 0, out + sign * sash.length), at(sash.hinge, t, out + sign * sash.length), at(sash.hinge, t, out)].map(toScreen),
      color,
      `${seed}:sash${i}`
    );
    // Dashed swing, from the open sash back to where it closes.
    const h = toScreen(hinge);
    const closedAngle = Math.atan2(dir.y * sash.toward, dir.x * sash.toward);
    const openAngle = Math.atan2(normal.y * sign, normal.x * sign);
    const sweep = Math.atan2(Math.sin(openAngle - closedAngle), Math.cos(openAngle - closedAngle));
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = lightColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(h.x, h.y, sash.length * pxPerFoot, closedAngle, openAngle, sweep < 0);
    ctx.stroke();
    ctx.restore();
  });
}
