"use client";

import { useRef } from "react";
import { Group, Line, Shape } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import {
  BLUE_PENCIL,
  BLUE_PENCIL_FILL,
  FAINT_GRAPHITE,
  GRAPHITE,
  INK,
  LETTER_SPACING_EM,
  PAPER,
  POCHE,
  drawInkLine,
  BRICK_HATCH_PX,
  hatchPolygons,
  seededRandom,
  stipplePolygons,
  rubblePolygons,
} from "@/lib/drafting";
import type { Fixture, Floor, Point, Wall } from "@/lib/types";
import { snapOff } from "@/lib/keys";
import {
  HEARTH_FRONT_IN,
  HEARTH_SIDE_IN,
  STOVE_PAD_FRONT_IN,
  STOVE_PAD_SIDE_IN,
  cornerFireplaceOpening,
  cornerHearthLocal,
  fireplaceOpening,
  fixtureOutline,
  fixtureCorners,
  fixturePoint,
  fixtureStack,
  fixtureType,
  sharedChimneys,
  outsideChimney,
  masonryRecess,
  CAR_SEDAN_WIDTH_IN,
  stoneBehind,
  sinkCount,
  type SharedChimney,
  type OutsideChimney,
  stairFlareSides,
  grandPianoShape,
} from "@/lib/fixtures";
import { isStair, stairPlan } from "@/lib/stairs";
import { drawStair, type StairView } from "./stairDrawing";
import { PIXELS_PER_FOOT, screenToWorld, worldToScreen } from "@/lib/units";

const IN = 1 / 12;

/**
 * Every fixture on the floor, drawn. This goes in with the rest of the drawing (under the room
 * names); clicking and dragging them is FixtureHits, which sits above the walls' hit areas.
 */
export function FixtureDrawings({
  floor,
  zoom,
  pan,
  selectedIds,
  font,
  part = "all",
  below,
}: {
  floor: Floor;
  zoom: number;
  pan: Point;
  /** Drawn in blue pencil. */
  selectedIds: Set<string>;
  /** The lettering's font, for appliance labels. */
  font: string;
  /** Just hearths (drawn under the furniture that stands on the floor), or all but them. */
  part?: DrawPart;
  /** The floor below, whose stairs come up through this one: where one lies under a stair here, it shows past the break line. */
  below?: Floor | null;
}) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        // Masonry fireplaces back to back are drawn as one mass, through the wall between them.
        const chimneys = part === "hearth" ? null : sharedChimneys(floor.fixtures);
        const arriving = below ? below.fixtures.filter((f) => isStair(f.kind)).map((f) => fixtureOutline(f)) : [];
        for (const fixture of fixtureStack(floor.fixtures)) {
          drawFixture(ctx, fixture, {
            toScreen: (p) => worldToScreen(p, zoom, pan),
            pxPerFoot: PIXELS_PER_FOOT * zoom,
            color: selectedIds.has(fixture.id) ? BLUE_PENCIL : undefined,
            font,
            part,
            chimney: chimneys?.get(fixture.id),
            outside: part === "hearth" ? null : outsideChimney(floor, fixture, chimneys?.has(fixture.id)),
            stone: part === "hearth" ? null : stoneBehind(floor, fixture),
            under: isStair(fixture.kind) ? arriving : undefined,
            flare: isStair(fixture.kind) ? stairFlareSides(floor, fixture) : undefined,
          });
        }
      }}
    />
  );
}

/**
 * The stairs that come up from the floor below, seen from this one: each drawn whole, as the
 * way down, in the opening it needs in this floor. They belong to the floor below, so they're
 * moved and changed there.
 */
export function StairsFromBelow({
  below,
  zoom,
  pan,
  font,
  part = "all",
}: {
  below: Floor;
  zoom: number;
  pan: Point;
  font: string;
  /** The stairs, or their DN lettering (drawn after this floor's own stairs, so it stays on top). */
  part?: "all" | "body" | "label";
}) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        for (const fixture of below.fixtures) {
          if (!isStair(fixture.kind)) continue;
          drawStair(context._context, fixture, {
            toScreen: (p) => worldToScreen(p, zoom, pan),
            pxPerFoot: PIXELS_PER_FOOT * zoom,
            font,
            view: "down",
            part,
          });
        }
      }}
    />
  );
}

/**
 * Chimneys that stand outside on the floors below, rising past this one: the stack, outside the
 * wall, with its flue. They belong to their fireplaces, so they're moved and changed there.
 */
export function ChimneysFromBelow({ floors, zoom, pan }: { floors: Floor[]; zoom: number; pan: Point }) {
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => {
        const ctx = context._context;
        const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
        const pxPerFoot = PIXELS_PER_FOOT * zoom;
        const heavy = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05));
        const fine = heavy * 0.75;
        for (const floor of floors) {
          const shared = sharedChimneys(floor.fixtures);
          for (const f of floor.fixtures) {
            const stack = outsideChimney(floor, f, shared.has(f.id));
            if (!stack) continue;
            const W = f.width / 2;
            const at = (u: number, v: number) => toScreen(fixturePoint(f, u, v));
            const poly = (pts: Point[], stroke: string, width: number, fill?: string) => {
              ctx.save();
              ctx.beginPath();
              pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
              ctx.closePath();
              if (fill) {
                ctx.fillStyle = fill;
                ctx.fill();
              }
              ctx.lineJoin = "round";
              ctx.strokeStyle = stroke;
              ctx.lineWidth = width;
              ctx.stroke();
              ctx.restore();
            };
            const body = [at(-W, stack.outside), at(W, stack.outside), at(W, stack.far), at(-W, stack.far)];
            // Of stone where it's built into a stone wall, as it's drawn on its own floor.
            if (stoneBehind(floor, f)) {
              const world = [[-W, stack.outside], [W, stack.outside], [W, stack.far], [-W, stack.far]].map(([u, v]) => fixturePoint(f, u, v));
              rubblePolygons(ctx, [world], toScreen, pxPerFoot, { line: INK, stone: PAPER, mortar: FAINT_GRAPHITE });
              poly(body, INK, heavy);
            } else {
              poly(body, INK, heavy, POCHE);
              hatchPolygons(ctx, [body], toScreen({ x: 0, y: 0 }), GRAPHITE, 1, BRICK_HATCH_PX);
            }
            const { width: fw, depth: fd } = stack.flue;
            const mid = (stack.outside + stack.far) / 2;
            poly([at(-fw / 2, mid - fd / 2), at(fw / 2, mid - fd / 2), at(fw / 2, mid + fd / 2), at(-fw / 2, mid + fd / 2)], GRAPHITE, fine, PAPER);
          }
        }
      }}
    />
  );
}

type FixtureHitsProps = {
  floor: Floor;
  zoom: number;
  pan: Point;
  onSelect: (id: string) => void;
  /** Where its center is being dragged to; `free` with ⌘ held, to skip snapping; `shift` to keep it in line. */
  onMove: (fixture: Fixture, center: Point, free: boolean, shift: boolean) => void;
  /** Bracket a drag, so it's one undo step. */
  onMoveStart: () => void;
  onMoveEnd: () => void;
};

/** What you click and drag fixtures by: each one's outline. */
export default function FixtureHits({ floor, zoom, pan, onSelect, onMove, onMoveStart, onMoveEnd }: FixtureHitsProps) {
  return (
    <Group>
      {fixtureStack(floor.fixtures).map((fixture) => (
        <FixtureHit
          key={fixture.id}
          fixture={fixture}
          zoom={zoom}
          pan={pan}
          onSelect={() => onSelect(fixture.id)}
          onMove={(center, free, shift) => onMove(fixture, center, free, shift)}
          onMoveStart={onMoveStart}
          onMoveEnd={onMoveEnd}
        />
      ))}
    </Group>
  );
}

function FixtureHit({
  fixture,
  zoom,
  pan,
  onSelect,
  onMove,
  onMoveStart,
  onMoveEnd,
}: {
  fixture: Fixture;
  zoom: number;
  pan: Point;
  onSelect: () => void;
  onMove: (center: Point, free: boolean, shift: boolean) => void;
  onMoveStart: () => void;
  onMoveEnd: () => void;
}) {
  // A stair is picked up by its treads below the cut: past its break line it's overhead, and a
  // click there is for what's on the floor under it.
  const flip = fixture.mirrored ? -1 : 1;
  const outline = (isStair(fixture.kind) ? stairPlan(fixture).below.map(([u, v]) => fixturePoint(fixture, u * flip, v)) : fixtureOutline(fixture))
    .map((p) => worldToScreen(p, zoom, pan))
    .flatMap((p) => [p.x, p.y]);
  // Between where it was grabbed and its center, so it doesn't jump to the cursor.
  const grabRef = useRef<Point>({ x: 0, y: 0 });

  function pointerWorld(e: KonvaEventObject<DragEvent>): Point | null {
    const pointer = e.target.getStage()?.getPointerPosition();
    return pointer ? screenToWorld(pointer, zoom, pan) : null;
  }

  function setCursor(e: KonvaEventObject<MouseEvent>, cursor: string) {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  }

  return (
    <Line
      name="fixture"
      points={outline}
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
        onMoveStart();
        const at = pointerWorld(e);
        grabRef.current = at ? { x: fixture.center.x - at.x, y: fixture.center.y - at.y } : { x: 0, y: 0 };
      }}
      onDragMove={(e) => {
        // The shape stays put; the fixture itself moves (snapping as it goes).
        e.target.position({ x: 0, y: 0 });
        const at = pointerWorld(e);
        if (!at) return;
        onMove({ x: at.x + grabRef.current.x, y: at.y + grabRef.current.y }, snapOff(e.evt), e.evt.shiftKey);
      }}
      onDragEnd={(e) => {
        e.target.position({ x: 0, y: 0 });
        onMoveEnd();
      }}
    />
  );
}

/** A see-through preview of the fixture about to be placed. Fainter while it isn't against a wall. */
export function FixtureGhost({
  fixture,
  zoom,
  pan,
  floating,
  font,
}: {
  fixture: Omit<Fixture, "id">;
  zoom: number;
  pan: Point;
  floating: boolean;
  font: string;
}) {
  return (
    <Group listening={false} opacity={floating ? 0.4 : 0.55}>
      <Shape
        sceneFunc={(context) => {
          drawFixture(context._context, { id: "ghost", ...fixture }, {
            toScreen: (p) => worldToScreen(p, zoom, pan),
            pxPerFoot: PIXELS_PER_FOOT * zoom,
            font,
          });
        }}
      />
    </Group>
  );
}

type Local = [number, number];

/** Points around an ellipse in the fixture's own coordinates. */
function ellipse(cu: number, cv: number, ru: number, rv: number, steps = 40): Local[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * Math.PI * 2;
    return [cu + Math.cos(t) * ru, cv + Math.sin(t) * rv] as Local;
  });
}

/** Points around a rectangle with rounded corners, in the fixture's own coordinates. */
function roundedRect(u0: number, v0: number, u1: number, v1: number, r: number): Local[] {
  const rr = Math.min(r, (u1 - u0) / 2, (v1 - v0) / 2);
  const corners: [number, number, number][] = [
    [u1 - rr, v0 + rr, -Math.PI / 2],
    [u1 - rr, v1 - rr, 0],
    [u0 + rr, v1 - rr, Math.PI / 2],
    [u0 + rr, v0 + rr, Math.PI],
  ];
  const pts: Local[] = [];
  for (const [cu, cv, a0] of corners) {
    for (let i = 0; i <= 6; i++) {
      const t = a0 + (i / 6) * (Math.PI / 2);
      pts.push([cu + Math.cos(t) * rr, cv + Math.sin(t) * rr]);
    }
  }
  return pts;
}

type DrawOptions = {
  toScreen: (p: Point) => Point;
  pxPerFoot: number;
  /** Overrides the ink (blue pencil when selected). */
  color?: string;
  /** The lettering's font, for labels like REF. */
  font: string;
  part?: DrawPart;
  /** A masonry fireplace's partner behind it, if it's back to back with one. */
  chimney?: SharedChimney;
  /** A masonry fireplace's chimney, where it stands outside past the wall behind. */
  outside?: OutsideChimney | null;
  /** The stone wall a masonry fire is set back into: it's built of that stone, part of the wall. */
  stone?: Wall | null;
  /** A stair: which floor it's seen from (the one it climbs from, unless said), and the outlines of stairs coming up under it. */
  view?: StairView;
  under?: Point[][];
  /** A stair: which sides its bottom steps flare out to. */
  flare?: [boolean, boolean];
};

/**
 * A fireplace's hearth is floor, so it goes under furniture; the rest of the fixture over it.
 * "all" draws both, as a preview does. A stair seen from below comes in two halves too: what's
 * under the plan's cut, drawn with the walls, then ("overhead") the dashes past its break line,
 * over everything on the floor.
 */
type DrawPart = "all" | "hearth" | "body" | "overhead";

/**
 * A fixture's plan symbol, the way they're drawn on construction documents: the fixture's
 * outline in ink, filled with paper so the floor's hatching stops at it, and its bowl or basin
 * and drain in a lighter line inside.
 */
export function drawFixture(
  ctx: CanvasRenderingContext2D,
  f: Fixture,
  { toScreen, pxPerFoot, color, font, part = "all", chimney, outside, stone, view = "up", under, flare }: DrawOptions
) {
  if (isStair(f.kind)) {
    if (part !== "hearth")
      drawStair(ctx, f, { toScreen, pxPerFoot, color, font, view, under, flare, part: part === "overhead" ? "overhead" : part === "body" ? "cut" : "all" });
    return;
  }
  if (part === "overhead") return;
  const hearthed = f.kind === "fireplace" || f.kind === "corner-fireplace" || f.kind === "wood-stove";
  if (part === "hearth" && !hearthed) return;
  // Furniture is drawn lighter still, in graphite: it's not built in.
  // Furniture, and a car, are drawn lighter: they stand in the house, not part of it.
  const furniture = fixtureType(f.kind).category === "furniture" || f.kind === "car";
  const ink = color ?? (furniture ? GRAPHITE : INK);
  const light = color ?? GRAPHITE;
  // Lighter than walls: fixtures are drawn in a medium line, their details in a fine one.
  const heavy = Math.max(0.9, Math.min(1.3, pxPerFoot * 0.05)) * (furniture ? 0.85 : 1);
  const fine = heavy * (furniture ? 0.8 : 0.75);
  const flip = f.mirrored ? -1 : 1;
  const at = (u: number, v: number) => toScreen(fixturePoint(f, u * flip, v));
  const W = f.width / 2;
  const D = f.depth / 2;
  const back = -D;

  const path = (pts: Local[], stroke: string, width: number, fill?: string) => {
    const screen = pts.map(([u, v]) => at(u, v));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(screen[0].x, screen[0].y);
    for (const p of screen.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };
  const line = (a: Local, b: Local, stroke: string, width: number, seed: string, alpha = 1) =>
    drawInkLine(ctx, at(...a), at(...b), { color: stroke, width, seed: `${f.id}-${seed}`, wobble: 0.2, alpha });
  /** The outline as four ruled lines, crossed a hair at the corners like the walls are. */
  /** Dashed, for what's below the cut, under a counter. */
  const dashedBox = (u0: number, v0: number, u1: number, v1: number) => {
    const corners = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    ctx.save();
    ctx.setLineDash([Math.max(3, pxPerFoot * 0.18), Math.max(2, pxPerFoot * 0.12)]);
    ctx.strokeStyle = light;
    ctx.lineWidth = fine;
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  };
  /** A lettered label, upright on the sheet whichever way the fixture faces. */
  const letter = (text: string, u: number, v: number) => {
    const size = Math.max(7, Math.min(14, pxPerFoot * 0.32));
    const p = at(u, v);
    ctx.save();
    ctx.fillStyle = light;
    ctx.font = `${size}px ${font}`;
    ctx.letterSpacing = `${size * LETTER_SPACING_EM}px`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, p.x, p.y);
    ctx.restore();
  };
  const box = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    seed: string,
    edges: { front?: number; width?: number; color?: string } = {}
  ) => {
    const corners = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    ctx.save();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const over = { overshootStart: 2, overshootEnd: 2 };
    const c = edges.color ?? ink;
    const w = edges.width ?? heavy;
    drawInkLine(ctx, corners[0], corners[1], { color: c, width: w, seed: `${f.id}-${seed}0`, wobble: 0.2, ...over });
    drawInkLine(ctx, corners[1], corners[2], { color: c, width: w, seed: `${f.id}-${seed}1`, wobble: 0.2, ...over });
    drawInkLine(ctx, corners[2], corners[3], { color: c, width: edges.front ?? w, seed: `${f.id}-${seed}2`, wobble: 0.2, ...over });
    drawInkLine(ctx, corners[3], corners[0], { color: c, width: w, seed: `${f.id}-${seed}3`, wobble: 0.2, ...over });
  };

  /** Masonry of the stone wall it's built into: rubble, as the wall is drawn, in its mortar. */
  const stonework = (pieces: Local[][]) =>
    rubblePolygons(
      ctx,
      pieces.map((piece) => piece.map(([u, v]) => fixturePoint(f, u * flip, v))),
      toScreen,
      pxPerFoot,
      color
        ? { line: BLUE_PENCIL, stone: BLUE_PENCIL_FILL, mortar: BLUE_PENCIL }
        : { line: INK, stone: PAPER, mortar: FAINT_GRAPHITE }
    );
  /** An open line through these points (round-cornered), not closed back to the first. */
  const polyline = (pts: Local[], stroke: string, width: number) => {
    const screen = pts.map(([u, v]) => at(u, v));
    ctx.save();
    ctx.beginPath();
    screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };
  /** Masonry in brick: filled, hatched as brick is in section, tied to the drawing. */
  const brickwork = (pieces: Local[][]) => {
    const screen = pieces.map((piece) => piece.map(([u, v]) => at(u, v)));
    ctx.save();
    ctx.fillStyle = POCHE;
    for (const piece of screen) {
      if (color) break;
      ctx.beginPath();
      piece.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    hatchPolygons(ctx, screen, toScreen({ x: 0, y: 0 }), light, 1, BRICK_HATCH_PX);
  };
  // Set back into a stone wall: where the wall's room face crosses it (v from its middle).
  const face = stone ? -D + masonryRecess(f.kind, stone) : -D;

  switch (f.kind) {
    case "toilet": {
      // The bowl, then the tank over the back of it.
      const tankDepth = Math.min(9 * IN, f.depth * 0.3);
      const bowlStart = back + tankDepth - 1 * IN;
      const bowlLen = D - bowlStart;
      const bowlHalf = Math.min(7.25 * IN, W * 0.75);
      const bowlCenter = bowlStart + bowlLen / 2;
      path(ellipse(0, bowlCenter, bowlHalf, bowlLen / 2), ink, heavy, PAPER);
      // The seat's opening, set toward the front.
      path(ellipse(0, bowlCenter + 1.25 * IN, bowlHalf * 0.62, bowlLen / 2 - 3.25 * IN), light, fine);
      path(roundedRect(-W, back, W, back + tankDepth, 1.5 * IN), ink, heavy, PAPER);
      break;
    }
    case "vanity": {
      box(-W, -D, W, D, "v");
      const sinks = sinkCount(Math.round(f.width * 12));
      const bay = f.width / sinks;
      const ru = Math.min(9 * IN, bay / 2 - 3 * IN);
      const rv = Math.min(6.5 * IN, D - 3 * IN);
      for (let i = 0; i < sinks; i++) {
        const cu = -W + bay * (i + 0.5);
        const cv = 1 * IN;
        path(ellipse(cu, cv, ru, rv), light, fine);
        // The faucet behind the basin, and the drain in it.
        line([cu, back + 1.5 * IN], [cu, cv - rv + 0.5 * IN], light, fine, `faucet${i}`);
        path(ellipse(cu, cv, 0.85 * IN, 0.85 * IN, 16), light, fine);
      }
      break;
    }
    case "pedestal-sink": {
      // Flat to the wall, rounded at the front; the basin, its faucet on the ledge behind, and the drain.
      const r = Math.min(W * 0.8, f.depth * 0.6);
      const front: Local[] = Array.from({ length: 17 }, (_, i) => {
        const t = (i / 16) * Math.PI;
        // Rounder at the corners than an ellipse, as a basin's rim is.
        const c = Math.cos(t);
        const s = Math.sin(t);
        const k = Math.pow(Math.pow(Math.abs(c), 2.6) + Math.pow(Math.abs(s), 2.6), -1 / 2.6);
        return [W * c * k, D - r + r * s * k];
      });
      path([[-W, back], [W, back], ...front], ink, heavy, PAPER);
      const ledge = 4.5 * IN;
      const rv = (f.depth - ledge - 1.75 * IN) / 2;
      const cv = back + ledge + rv;
      path(ellipse(0, cv, W - 2.25 * IN, rv), light, fine);
      line([0, back + 1.5 * IN], [0, cv - rv + 1.5 * IN], light, fine, "faucet");
      for (const s of [1, -1]) line([s * 3 * IN, back + 1.75 * IN], [s * 3 * IN, back + 3.25 * IN], light, fine, `tap${s}`);
      path(ellipse(0, cv, 0.85 * IN, 0.85 * IN, 16), light, fine);
      break;
    }
    case "tub": {
      box(-W, -D, W, D, "t");
      // The basin inside the rim: rounder at the head end, the drain at the foot (left unless mirrored).
      const rim = 2.75 * IN;
      const foot = 4 * IN;
      path(roundedRect(-W + foot, -D + rim, W - rim, D - rim, 7 * IN), light, fine);
      path(ellipse(-W + foot + 4 * IN, 0, 1 * IN, 1 * IN, 16), light, fine);
      break;
    }
    case "freestanding": {
      // Finished all round: a rounded shell, the basin inside it, the drain in the middle (it's
      // double-ended, so there's no end to flip).
      path(roundedRect(-W, -D, W, D, D * 0.9), ink, heavy, PAPER);
      const wall = 2.5 * IN;
      path(roundedRect(-W + wall, -D + wall, W - wall, D - wall, D - wall), light, fine);
      path(ellipse(0, 0, 1 * IN, 1 * IN, 16), light, fine);
      break;
    }
    case "sink": {
      // Set in the counter: its edge in a fine line, then the bowls, their drains, and the faucet.
      box(-W, -D, W, D, "k", { width: fine, color: light });
      const bowls = sinkCount(Math.round(f.width * 12), "sink");
      const side = 2.5 * IN;
      const divider = 2 * IN;
      const v0 = back + 4 * IN;
      const v1 = D - 2.5 * IN;
      const bowl = (f.width - 2 * side - (bowls - 1) * divider) / bowls;
      for (let i = 0; i < bowls; i++) {
        const u0 = -W + side + i * (bowl + divider);
        path(roundedRect(u0, v0, u0 + bowl, v1, 2 * IN), ink, fine);
        path(ellipse(u0 + bowl / 2, (v0 + v1) / 2 + 2 * IN, 1 * IN, 1 * IN, 16), light, fine);
      }
      line([0, back + 1 * IN], [0, v0 + 2.5 * IN], light, fine, "faucet");
      break;
    }
    case "farmhouse-sink": {
      // A deep fireclay bowl standing a little proud of the cabinets, its thick front showing.
      const proud = 1 * IN;
      const v0 = back + 2.5 * IN;
      const u0 = -W + 1 * IN;
      const u1 = W - 1 * IN;
      path([[u0, v0], [u1, v0], [u1, D + proud], [u0, D + proud]], ink, heavy, PAPER);
      // The front, a couple of inches thick, then the bowl inside its rim.
      line([u0, D + proud - 2 * IN], [u1, D + proud - 2 * IN], light, fine, "apron");
      path(roundedRect(u0 + 1.5 * IN, v0 + 1.5 * IN, u1 - 1.5 * IN, D + proud - 3 * IN, 2 * IN), light, fine);
      path(ellipse(0, (v0 + D) / 2 + 1 * IN, 1.25 * IN, 1.25 * IN, 16), light, fine);
      // A bridge faucet on the counter behind.
      line([-3 * IN, back + 1 * IN], [3 * IN, back + 1 * IN], light, fine, "bridge");
      line([0, back + 1 * IN], [0, v0 + 4 * IN], light, fine, "spout");
      break;
    }
    case "range-cooker": {
      // Cast iron: the body, a towel rail across the front, two hotplates under round domed
      // lids at the left, and (on a three-oven one) a flat warming plate to the right.
      box(-W, -D, W, D, "r");
      const rail = D + 2 * IN;
      line([-W + 3 * IN, rail], [W - 3 * IN, rail], ink, fine, "rail");
      for (const u of [-W + 3 * IN, W - 3 * IN]) line([u, D], [u, rail], ink, fine, `bracket${u > 0 ? 1 : 0}`);
      // The insulated top plate's back edge, then the lids on it.
      line([-W, back + 3 * IN], [W, back + 3 * IN], light, fine, "plate");
      const two = Math.min(f.width, 39 * IN);
      const lidR = Math.min(7 * IN, two * 0.2, (f.depth - 5 * IN) * 0.38);
      const lidV = back + 3 * IN + (D - (back + 3 * IN)) * 0.47;
      for (const k of [0.27, 0.73]) {
        const cu = -W + two * k;
        path(ellipse(cu, lidV, lidR, lidR, 32), ink, fine, PAPER);
        path(ellipse(cu, lidV, lidR * 0.3, lidR * 0.22, 16), light, fine);
      }
      if (f.width > two + 6 * IN) {
        path(roundedRect(-W + two + 2 * IN, lidV - lidR, W - 3 * IN, lidV + lidR, 1.5 * IN), light, fine);
      }
      // The flue, rising from the back.
      path(ellipse(W - 4.5 * IN, back + 1.5 * IN + 2.5 * IN, 2.5 * IN, 2.5 * IN, 20), light, fine);
      break;
    }
    case "range": {
      box(-W, -D, W, D, "r");
      // The backguard with its controls, then the burners.
      line([-W, back + 3 * IN], [W, back + 3 * IN], light, fine, "guard");
      const cols = f.width >= 36 / 12 ? 3 : 2;
      const colW = f.width / cols;
      const rowV = [back + 3 * IN + (f.depth - 3 * IN) * 0.28, back + 3 * IN + (f.depth - 3 * IN) * 0.72];
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 2; r++) {
          const big = (c + r) % 2 === 0;
          const rad = Math.min(colW * 0.32, (big ? 4.5 : 3.5) * IN);
          path(ellipse(-W + colW * (c + 0.5), rowV[r], rad, rad, 24), light, fine);
        }
      }
      break;
    }
    case "fridge": {
      box(-W, -D, W, D, "f");
      // The doors across its front.
      line([-W, D - 2.5 * IN], [W, D - 2.5 * IN], light, fine, "door");
      letter("REF", 0, -1 * IN);
      break;
    }
    case "dishwasher": {
      // Under the counter, so dashed.
      dashedBox(-W, -D, W, D);
      letter("DW", 0, 0);
      break;
    }
    case "bar-fridge": {
      // Under the counter too: dashed (that's what tells it from a full-height one), lettered
      // as a fridge is.
      dashedBox(-W, -D, W, D);
      letter("REF", 0, 0);
      break;
    }
    case "ev-charger": {
      // A box on the wall, lettered as it's marked on an electrical plan.
      box(-W, -D, W, D, "ev");
      letter("EV", 0, 0);
      break;
    }
    case "island": {
      box(-W, -D, W, D, "i");
      // The cabinets under the top's overhang, dashed.
      dashedBox(-W + 1.5 * IN, -D + 1.5 * IN, W - 1.5 * IN, D - 1.5 * IN);
      break;
    }
    case "washer":
    case "dryer": {
      box(-W, -D, W, D, f.kind);
      // The control panel along the back, and the door.
      line([-W, back + 3.5 * IN], [W, back + 3.5 * IN], light, fine, "panel");
      if (f.kind === "washer") path(ellipse(0, 1.75 * IN, Math.min(W, D) * 0.62, Math.min(W, D) * 0.62, 28), light, fine);
      letter(f.kind === "washer" ? "W" : "D", 0, 1.75 * IN);
      break;
    }
    case "bed": {
      box(-W, -D, W, D, "b");
      // Pillows at the head, then the covers turned down, one corner folded back.
      const pillows = f.width >= 54 / 12 ? 2 : 1;
      const gap = 2 * IN;
      const pw = (f.width - gap * (pillows + 1)) / pillows;
      for (let i = 0; i < pillows; i++) {
        const u0 = -W + gap + i * (pw + gap);
        path(roundedRect(u0, back + 2 * IN, u0 + pw, back + 9.5 * IN, 2.5 * IN), light, fine);
      }
      const turn = back + 15 * IN;
      line([-W, turn], [W, turn], light, fine, "turn");
      line([W - 14 * IN, turn], [W, turn + 10 * IN], light, fine, "fold");
      break;
    }
    case "nightstand": {
      box(-W, -D, W, D, "n");
      // A lamp on it.
      const r = Math.min(W, D) * 0.55;
      path(ellipse(0, 0, r, r, 24), light, fine);
      break;
    }
    case "dresser": {
      box(-W, -D, W, D, "d");
      // The drawer fronts.
      line([-W, D - 2 * IN], [W, D - 2 * IN], light, fine, "drawers");
      break;
    }
    case "sofa":
    case "armchair": {
      // The frame, its back cushion and arms, then the seat cushions.
      const arm = Math.min(7 * IN, W * 0.25);
      const backRest = Math.min(9 * IN, f.depth * 0.3);
      path(roundedRect(-W, -D, W, D, 2.5 * IN), ink, heavy, PAPER);
      line([-W + arm, back + backRest], [W - arm, back + backRest], light, fine, "back");
      line([-W + arm, back + 1.5 * IN], [-W + arm, D - 1 * IN], light, fine, "armL");
      line([W - arm, back + 1.5 * IN], [W - arm, D - 1 * IN], light, fine, "armR");
      const seats = f.kind === "armchair" ? 1 : f.width >= 84 / 12 ? 3 : 2;
      const seatW = (f.width - 2 * arm) / seats;
      for (let i = 1; i < seats; i++) {
        const u = -W + arm + seatW * i;
        line([u, back + backRest], [u, D - 1 * IN], light, fine, `seat${i}`);
      }
      break;
    }
    case "coffee-table": {
      box(-W, -D, W, D, "c");
      break;
    }
    case "dining-table": {
      // Chairs pulled in round it, half under the top: drawn first so the table covers them.
      const seat = 18 * IN;
      const tuck = 6 * IN;
      const perSide = f.width >= 84 / 12 ? 3 : f.width >= 60 / 12 ? 2 : 1;
      const ends = f.width >= 72 / 12 || f.width === f.depth;
      const chair = (cu: number, cv: number, out: [number, number], i: string) => {
        // A seat, with its back rail on the side away from the table.
        const [ou, ov] = out;
        box(cu - seat / 2, cv - seat / 2, cu + seat / 2, cv + seat / 2, `ch${i}`, { width: fine, color: light });
        const ru = cu + ou * (seat / 2 - 2 * IN);
        const rv = cv + ov * (seat / 2 - 2 * IN);
        if (ou === 0) line([cu - seat / 2 + 1.5 * IN, rv], [cu + seat / 2 - 1.5 * IN, rv], light, fine, `rail${i}`);
        else line([ru, cv - seat / 2 + 1.5 * IN], [ru, cv + seat / 2 - 1.5 * IN], light, fine, `rail${i}`);
      };
      const off = seat / 2 - tuck;
      for (let i = 0; i < perSide; i++) {
        const cu = -W + (f.width / perSide) * (i + 0.5);
        chair(cu, D + off, [0, 1], `f${i}`);
        chair(cu, -D - off, [0, -1], `b${i}`);
      }
      if (ends) {
        chair(W + off, 0, [1, 0], "r");
        chair(-W - off, 0, [-1, 0], "l");
      }
      box(-W, -D, W, D, "t");
      break;
    }
    case "round-table": {
      // Chairs spaced evenly round it, each turned to face the middle and pulled half under the
      // top, drawn first so the table covers them: four at 42" (six from 54", eight from 60", if
      // it's typed bigger).
      const seat = 17 * IN;
      const tuck = 6 * IN;
      const count = f.width >= 60 / 12 - 1e-6 ? 8 : f.width >= 54 / 12 - 1e-6 ? 6 : 4;
      const reach = W + seat / 2 - tuck;
      for (let i = 0; i < count; i++) {
        // Starting square to the room, a chair each side and at each end (offset half a step
        // for six, so two sit at each long side's ends).
        const t = (i / count) * Math.PI * 2 + (count === 6 ? Math.PI / 6 : 0);
        const out: Local = [Math.cos(t), Math.sin(t)];
        const across: Local = [-out[1], out[0]];
        const c: Local = [out[0] * reach, out[1] * reach];
        const pt = (a: number, b: number): Local => [c[0] + out[0] * a + across[0] * b, c[1] + out[1] * a + across[1] * b];
        const h = seat / 2;
        path([pt(-h, -h), pt(h, -h), pt(h, h), pt(-h, h)], light, fine, PAPER);
        // Its back rail, on the side away from the table.
        line(pt(h - 2 * IN, -h + 1.5 * IN), pt(h - 2 * IN, h - 1.5 * IN), light, fine, `rail${i}`);
      }
      path(ellipse(0, 0, W, D, 48), ink, heavy, PAPER);
      break;
    }
    case "desk": {
      // Its chair, tucked in at the front, then the desk over it.
      const seat = 19 * IN;
      box(-seat / 2, D - 7 * IN, seat / 2, D - 7 * IN + seat, "chair", { width: fine, color: light });
      line([-seat / 2 + 1.5 * IN, D - 7 * IN + seat - 2 * IN], [seat / 2 - 1.5 * IN, D - 7 * IN + seat - 2 * IN], light, fine, "rail");
      box(-W, -D, W, D, "k");
      break;
    }
    case "grand-piano":
    case "upright-piano": {
      // Its bench, at the keys, then the piano over it: an upright's case against the wall with
      // the keys standing out from it; a grand's wing, straight down the bass side, the treble
      // side bending in to a rounded tail.
      const benchW = Math.min(30 * IN, f.width * 0.55);
      const bench = [D + 5 * IN, D + 19 * IN];
      box(-benchW / 2, bench[0], benchW / 2, bench[1], "bench", { width: fine, color: light });
      const keys = 6 * IN;
      const outline: Local[] = f.kind === "grand-piano" ? grandPianoShape(f.width, f.depth) : [[-W, -D], [W, -D], [W, D], [-W, D]];
      path(outline, ink, heavy, PAPER);
      // The keys, with a tick at each octave; an upright's case stands behind them.
      const front = D - keys;
      line([-W, front], [W, front], light, fine, "keys");
      const octave = 6.5 * IN;
      const span = f.width - 4 * IN;
      for (let k = 1; k * octave < span; k++) {
        const u = -span / 2 + k * octave;
        line([u, front], [u, D], light, fine * 0.8, `oct${k}`);
      }
      break;
    }
    case "desk-l": {
      // Its chair, tucked in at the long leg beside the return, then the L over it.
      const leg = Math.min(24 * IN, f.width * 0.8, f.depth * 0.8);
      const seat = 19 * IN;
      const front = -D + leg;
      const cu = (-W + leg + W) / 2 - (W - (-W + leg)) * 0.15;
      box(cu - seat / 2, front - 7 * IN, cu + seat / 2, front - 7 * IN + seat, "chair", { width: fine, color: light });
      line([cu - seat / 2 + 1.5 * IN, front - 7 * IN + seat - 2 * IN], [cu + seat / 2 - 1.5 * IN, front - 7 * IN + seat - 2 * IN], light, fine, "rail");
      path([[-W, -D], [W, -D], [W, front], [-W + leg, front], [-W + leg, D], [-W, D]], ink, heavy, PAPER);
      break;
    }
    case "tree":
    case "shrub": {
      // From above: the canopy's scalloped edge, as a landscape drawing shows it.
      const tree = f.kind === "tree";
      const R = Math.min(W, D);
      const around = Math.PI * 2 * R;
      const lobes = Math.round(Math.max(tree ? 9 : 8, Math.min(tree ? 18 : 16, around / (tree ? 2.6 : 0.9))));
      const rand = seededRandom(f.id);
      const bumps = Array.from({ length: lobes }, () => 0.85 + rand() * 0.3);
      const scallop = (radius: number, depth: number, lobesN = lobes): Local[] =>
        Array.from({ length: lobesN * 8 }, (_, i) => {
          const t = (i / (lobesN * 8)) * Math.PI * 2;
          const lobe = Math.floor(i / 8);
          const k = Math.abs(Math.sin(((i % 8) / 8) * Math.PI));
          const r = radius * (1 - depth + depth * k * (bumps[lobe % bumps.length] ?? 1));
          return [Math.cos(t) * r, Math.sin(t) * r];
        });
      ctx.save();
      ctx.globalAlpha *= tree ? 0.55 : 0.8;
      path(scallop(R, tree ? 0.1 : 0.14), "rgba(0,0,0,0)", 1, PAPER);
      ctx.restore();
      path(scallop(R, tree ? 0.1 : 0.14), light, heavy * 0.9);
      if (tree) {
        // The trunk, and its main limbs reaching out under the leaves.
        const trunk = Math.max(3 * IN, R * 0.06);
        path(ellipse(0, 0, trunk, trunk, 18), light, fine, PAPER);
        const limbs = 5 + Math.floor(rand() * 3);
        for (let i = 0; i < limbs; i++) {
          const t = (i / limbs) * Math.PI * 2 + rand() * 0.6;
          const reach = R * (0.45 + rand() * 0.2);
          line([Math.cos(t) * trunk, Math.sin(t) * trunk], [Math.cos(t) * reach, Math.sin(t) * reach], light, fine * 0.8, `limb${i}`, 0.7);
        }
      } else {
        ctx.save();
        ctx.globalAlpha *= 0.55;
        path(scallop(R * 0.55, 0.18, Math.max(5, Math.round(lobes * 0.6))), light, fine * 0.8);
        ctx.restore();
      }
      break;
    }
    case "car": {
      // From above, nose at the front: the body, its glass and roof, and the mirrors out each side.
      const suv = f.width * 12 > CAR_SEDAN_WIDTH_IN + 1;
      const mirror = (suv ? 5.5 : 3.5) * IN;
      const B = W - mirror;
      /** Along the car, a share of its length back from the nose. */
      const fromNose = (t: number) => D - t * f.depth;
      const rearR = (suv ? 6 : 9) * IN;
      const noseR = (suv ? 9 : 15) * IN;
      // A sedan's nose narrows a little; an SUV's is square.
      const N = B * (suv ? 0.97 : 0.93);
      const corner = (cu: number, cv: number, r: number, a0: number, a1: number, out: Local[]) => {
        for (let k = 0; k <= 6; k++) {
          const a = a0 + ((a1 - a0) * k) / 6;
          out.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]);
        }
      };
      const body: Local[] = [];
      corner(-B + rearR, -D + rearR, rearR, Math.PI, 1.5 * Math.PI, body);
      corner(B - rearR, -D + rearR, rearR, 1.5 * Math.PI, 2 * Math.PI, body);
      body.push([B, fromNose(0.3)]);
      corner(N - noseR, D - noseR, noseR, 0, 0.5 * Math.PI, body);
      corner(-N + noseR, D - noseR, noseR, 0.5 * Math.PI, Math.PI, body);
      body.push([-B, fromNose(0.3)]);

      // The mirrors, at the foot of the windshield, drawn first so the body laps them.
      const ws = suv ? 0.25 : 0.29;
      for (const s of [1, -1]) {
        path(
          [
            [s * (B - 2 * IN), fromNose(ws - 0.005)],
            [s * (B + mirror), fromNose(ws + 0.01)],
            [s * (B + mirror), fromNose(ws + 0.035)],
            [s * (B - 2 * IN), fromNose(ws + 0.045)],
          ],
          ink,
          fine,
          PAPER
        );
      }
      path(body, ink, heavy, PAPER);

      // The glass: windshield up to the roof, side windows, and the back window down to the trunk
      // (a sedan) or the tailgate (an SUV, whose roof runs nearly to the back).
      const roofFront = suv ? 0.36 : 0.43;
      const roofBack = suv ? 0.9 : 0.71;
      const rearGlass = suv ? 0.955 : 0.81;
      const glassW = B * 0.88;
      const roofW = B * 0.76;
      path(
        [
          [-glassW, fromNose(ws)],
          [glassW, fromNose(ws)],
          [roofW, fromNose(roofFront)],
          [roofW, fromNose(roofBack)],
          [glassW * 0.97, fromNose(rearGlass)],
          [-glassW * 0.97, fromNose(rearGlass)],
          [-roofW, fromNose(roofBack)],
          [-roofW, fromNose(roofFront)],
        ],
        light,
        fine
      );
      line([-roofW, fromNose(roofFront)], [roofW, fromNose(roofFront)], light, fine, "roofF");
      line([-roofW, fromNose(roofBack)], [roofW, fromNose(roofBack)], light, fine, "roofB");
      if (suv) {
        // Roof rails.
        for (const s of [1, -1]) line([s * roofW * 0.8, fromNose(roofFront + 0.04)], [s * roofW * 0.8, fromNose(roofBack - 0.03)], light, fine, `rail${s}`);
      }
      // Headlamps at the nose's corners, tail lamps at the back.
      for (const s of [1, -1]) {
        polyline([[s * N * 0.88, D - noseR * 0.75], [s * N * 0.55, D - 1.5 * IN]], light, fine);
        polyline([[s * B * 0.95, -D + rearR * 0.9], [s * B * 0.62, -D + 1.5 * IN]], light, fine);
      }
      break;
    }
    case "bookshelf": {
      // The case's top, and its uprights between bays of no more than 3'.
      box(-W, -D, W, D, "b");
      const bays = Math.max(1, Math.ceil(f.width / 3 - 1e-6));
      for (let i = 1; i < bays; i++) {
        const u = -W + (f.width / bays) * i;
        line([u, -D], [u, D], light, fine, `bay${i}`);
      }
      // The shelves' front edge, set back from the face of the case.
      line([-W + 0.75 * IN, D - 1 * IN], [W - 0.75 * IN, D - 1 * IN], light, fine, "lip");
      break;
    }
    case "post": {
      // Wood in section: the post's outline with a cross through it.
      box(-W, -D, W, D, "p");
      line([-W, -D], [W, D], ink, fine, "x1");
      line([W, -D], [-W, D], ink, fine, "x2");
      break;
    }
    case "steel-column": {
      // Steel in section: solid.
      path(ellipse(0, 0, W, D, 28), ink, fine, color ?? INK);
      break;
    }
    case "concrete-column":
    case "round-column": {
      // Concrete in section: toned and stippled, then outlined.
      const outline: Local[] =
        f.kind === "round-column" ? ellipse(0, 0, W, D, 40) : [[-W, -D], [W, -D], [W, D], [-W, D]];
      const screen = outline.map(([u, v]) => at(u, v));
      ctx.save();
      ctx.fillStyle = POCHE;
      ctx.beginPath();
      screen.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      stipplePolygons(ctx, [screen], at(0, 0), light, 5);
      path(outline, ink, heavy);
      break;
    }
    case "fireplace": {
      // The hearth out in front first: stone at floor level, so a fine solid line.
      const opening = fireplaceOpening(f.width);
      const hearthHalf = opening / 2 + HEARTH_SIDE_IN * IN;
      if (part !== "body") path(roundedRect(-hearthHalf, D - 1 * IN, hearthHalf, D + HEARTH_FRONT_IN * IN, 0), light, fine, PAPER);
      if (part === "hearth") break;
      const fireDepthIn = Math.min(f.depth - 8 * IN, 20 * IN);
      const fireboxOf = (): Local[] => [
        [-opening / 2, D],
        [-opening * 0.3, D - fireDepthIn],
        [opening * 0.3, D - fireDepthIn],
        [opening / 2, D],
      ];
      if (stone) {
        // Built into a stone wall, of its stone: one mass with the wall, the firebox cut back
        // into it, and only its face into the room (and its stack outside) outlined.
        const pieces: Local[][] = [[[-W, -D], [W, -D], [W, D], [-W, D]]];
        if (outside) pieces.push([[-W, -D], [W, -D], [W, outside.far], [-W, outside.far]]);
        stonework(pieces);
        path(fireboxOf(), ink, heavy, PAPER);
        if (outside) {
          const { width: fw, depth: fd } = outside.flue;
          const mid = (outside.outside + outside.far) / 2;
          path([[-fw / 2, mid - fd / 2], [fw / 2, mid - fd / 2], [fw / 2, mid + fd / 2], [-fw / 2, mid + fd / 2]], light, fine, PAPER);
          polyline([[-W, outside.outside], [-W, outside.far], [W, outside.far], [W, outside.outside]], ink, heavy);
        }
        polyline([[-W, face], [-W, D], [W, D], [W, face]], ink, heavy);
        break;
      }
      // The masonry, hatched as brick is in section, with the firebox cut into it: wide at
      // the opening, its sides splayed in to throw heat out into the room.
      const mass: Local[] = [[-W, -D], [W, -D], [W, D], [-W, D]];
      // Back to back with another, the two are one mass: its back is open where they overlap,
      // the wall between them is masonry too, and the hatching runs through all three.
      const raw = (u: number, v: number) => toScreen(fixturePoint(f, u, v));
      const outline = () => {
        // With its chimney outside, it's one mass of brick from its face out past the wall.
        if (outside) return path([[-W, outside.far], [W, outside.far], [W, D], [-W, D]], ink, heavy);
        if (!chimney) return path(mass, ink, heavy);
        const pts = [raw(chimney.to, -D), raw(W, -D), raw(W, D), raw(-W, D), raw(-W, -D), raw(chimney.from, -D)];
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.strokeStyle = ink;
        ctx.lineWidth = heavy;
        ctx.stroke();
        ctx.restore();
      };
      const massScreen = mass.map(([u, v]) => at(u, v));
      const pieces = [massScreen];
      const sides: [Point, Point][] = [];
      // The chimney outside: the masonry runs on through the wall (filling over it) and out.
      if (outside) pieces.push([at(-W, -D), at(W, -D), at(W, outside.far), at(-W, outside.far)]);
      if (chimney?.leads) {
        const far = -D - chimney.through;
        pieces.push([raw(chimney.from, -D), raw(chimney.to, -D), raw(chimney.to, far), raw(chimney.from, far)]);
        sides.push([raw(chimney.from, -D), raw(chimney.from, far)], [raw(chimney.to, -D), raw(chimney.to, far)]);
      }
      ctx.save();
      ctx.fillStyle = POCHE;
      pieces.forEach((piece, i) => {
        // Selected, its own mass is left clear for the blue pencil; the wall between still fills.
        if (i === 0 && color) return;
        ctx.beginPath();
        ctx.moveTo(piece[0].x, piece[0].y);
        for (const p of piece.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
      // Tied to the drawing, as a brick wall's hatching is: it runs on through a back-to-back
      // pair, and lines up with brick walls it meets.
      const anchor = toScreen({ x: 0, y: 0 });
      hatchPolygons(ctx, pieces, anchor, light, 1, BRICK_HATCH_PX);
      for (const [a, b] of sides) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineCap = "round";
        ctx.strokeStyle = ink;
        ctx.lineWidth = heavy;
        ctx.stroke();
        ctx.restore();
      }
      const fireDepth = Math.min(f.depth - 8 * IN, 20 * IN);
      const firebox: Local[] = [
        [-opening / 2, D],
        [-opening * 0.3, D - fireDepth],
        [opening * 0.3, D - fireDepth],
        [opening / 2, D],
      ];
      path(firebox, ink, heavy, PAPER);
      // The flue rises in the chimney outside: its clay liner, seen from above.
      if (outside) {
        const { width: fw, depth: fd } = outside.flue;
        const mid = (outside.outside + outside.far) / 2;
        path([[-fw / 2, mid - fd / 2], [fw / 2, mid - fd / 2], [fw / 2, mid + fd / 2], [-fw / 2, mid + fd / 2]], light, fine, PAPER);
      }
      outline();
      break;
    }
    case "inglenook": {
      // A wide recess in the chimney's masonry: a jamb each side, the back behind the fire,
      // and the stack out past the wall when it's on an outside one.
      const jamb = 14 * IN;
      const backT = 9 * IN;
      const nookBack = -D + backT;
      const nook = { u0: -W + jamb, u1: W - jamb };
      const pieces: Local[][] = [
        [[-W, -D], [nook.u0, -D], [nook.u0, D], [-W, D]],
        [[nook.u1, -D], [W, -D], [W, D], [nook.u1, D]],
        [[nook.u0, -D], [nook.u1, -D], [nook.u1, nookBack], [nook.u0, nookBack]],
      ];
      if (outside) pieces.push([[-W, -D], [W, -D], [W, outside.far], [-W, outside.far]]);
      // The nook's floor is its hearth: stone, open to the room.
      path([[nook.u0, nookBack], [nook.u1, nookBack], [nook.u1, D], [nook.u0, D]], light, fine, PAPER);
      if (stone) stonework(pieces);
      else brickwork(pieces);
      // A settle built in along each side, its back to the jamb.
      const nookW = nook.u1 - nook.u0;
      const seat = Math.min(15 * IN, nookW * 0.25);
      for (const [side, u0, u1] of [
        [-1, nook.u0, nook.u0 + seat],
        [1, nook.u1 - seat, nook.u1],
      ] as const) {
        box(u0, nookBack + 2 * IN, u1, D - 3 * IN, `seat${side}`, { width: fine, color: light });
        const rail = side < 0 ? u0 + 2.5 * IN : u1 - 2.5 * IN;
        line([rail, nookBack + 3.5 * IN], [rail, D - 4.5 * IN], light, fine, `rail${side}`);
      }
      // The fire on the hearth between them, in its basket against the back.
      const gap = nookW - 2 * seat;
      const basketW = Math.min(26 * IN, gap - 8 * IN);
      const basket: Local[] = [
        [-basketW / 2, nookBack + 4 * IN],
        [basketW / 2, nookBack + 4 * IN],
        [basketW / 2, nookBack + 16 * IN],
        [-basketW / 2, nookBack + 16 * IN],
      ];
      path(basket, ink, heavy, PAPER);
      for (let i = 1; i < 4; i++) {
        const u = -basketW / 2 + (basketW * i) / 4;
        line([u, nookBack + 4 * IN], [u, nookBack + 16 * IN], light, fine, `bar${i}`);
      }
      // The flue liner, in the stack outside.
      if (outside) {
        const { width: fw, depth: fd } = outside.flue;
        const mid = (outside.outside + outside.far) / 2;
        path([[-fw / 2, mid - fd / 2], [fw / 2, mid - fd / 2], [fw / 2, mid + fd / 2], [-fw / 2, mid + fd / 2]], light, fine, PAPER);
      }
      // The great beam over the front, above the cut, so dashed (where it bears on the jambs,
      // the masonry hides it).
      dashedBox(nook.u0, D - 10 * IN, nook.u1, D);
      // The masonry's outline: round the jambs and the back of the nook. In a stone wall, only
      // what stands out of it (and its stack outside).
      const u: Local[] = [[-W, D], [nook.u0, D], [nook.u0, nookBack], [nook.u1, nookBack], [nook.u1, D], [W, D]];
      if (stone) {
        polyline([[-W, face], ...u, [W, face]], ink, heavy);
        if (outside) polyline([[-W, outside.outside], [-W, outside.far], [W, outside.far], [W, outside.outside]], ink, heavy);
      } else {
        const far = outside ? outside.far : -D;
        path([[-W, far], ...u, [W, far]], ink, heavy);
      }
      break;
    }
    case "corner-fireplace": {
      // Built across a corner: its hearth out in front of the diagonal face first.
      if (part !== "body") path(cornerHearthLocal(f), light, fine, PAPER);
      if (part === "hearth") break;
      // The masonry fills the corner, hatched as brick, with the firebox cut into its face.
      const mass: Local[] = [[-W, -D], [W, -D], [-W, D]];
      path(mass, ink, heavy, color ? undefined : POCHE);
      const massScreen = mass.map(([u, v]) => at(u, v));
      // Tied to the drawing, as a brick wall's hatching is, so the two line up where they meet.
      const anchor = toScreen({ x: 0, y: 0 });
      hatchPolygons(ctx, [massScreen], anchor, light, 1, BRICK_HATCH_PX);
      // Along the face (t) and back into the corner (-n), from the middle of the face.
      const face = Math.hypot(f.width, f.depth);
      const t = [-f.width / face, f.depth / face];
      const n = [f.depth / face, f.width / face];
      const opening = cornerFireplaceOpening(f.width);
      // Shallow and well splayed, to leave a good thickness of masonry between it and the walls.
      const fireDepth = 14 * IN;
      const backHalf = opening / 2 - 8 * IN;
      const firebox: Local[] = [
        [-t[0] * (opening / 2), -t[1] * (opening / 2)],
        [-t[0] * backHalf - n[0] * fireDepth, -t[1] * backHalf - n[1] * fireDepth],
        [t[0] * backHalf - n[0] * fireDepth, t[1] * backHalf - n[1] * fireDepth],
        [t[0] * (opening / 2), t[1] * (opening / 2)],
      ];
      path(firebox, ink, heavy, PAPER);
      path(mass, ink, heavy);
      break;
    }
    case "wood-stove": {
      // The hearth pad under it, to the wall behind and out in front of the door.
      const gap = (fixtureType(f.kind).wallGapIn ?? 0) * IN;
      const side = STOVE_PAD_SIDE_IN * IN;
      if (part !== "body") path(roundedRect(-W - side, -D - gap, W + side, D + STOVE_PAD_FRONT_IN * IN, 0), light, fine, PAPER);
      if (part === "hearth") break;
      // The stove, its top plate, the flue collar at the back, and the door across the front.
      path(roundedRect(-W, -D, W, D, 2 * IN), ink, heavy, PAPER);
      path(roundedRect(-W + 2 * IN, -D + 2 * IN, W - 2 * IN, D - 4 * IN, 1 * IN), light, fine);
      path(ellipse(0, -D + 5 * IN, 3 * IN, 3 * IN, 24), ink, fine, PAPER);
      line([-W + 3 * IN, D - 1.5 * IN], [W - 3 * IN, D - 1.5 * IN], light, fine, "door");
      break;
    }
    case "gas-fireplace": {
      // A sealed box: its firebox inside, and the glass across the front.
      box(-W, -D, W, D, "g");
      const glass = D - 2.5 * IN;
      line([-W + 1.5 * IN, glass], [W - 1.5 * IN, glass], ink, fine, "glass");
      path(roundedRect(-W + 2.5 * IN, -D + 3 * IN, W - 2.5 * IN, glass, 0), light, fine);
      if (pxPerFoot >= 18) letter("GAS", 0, (-D + 3 * IN + glass) / 2);
      break;
    }
    case "shower": {
      // The open side (the door or curtain) in a finer line than the walled sides.
      box(-W, -D, W, D, "s", { front: fine });
      const inset = 1.5 * IN;
      line([-W + inset, -D + inset], [W - inset, D - inset], light, fine, "x1", 0.6);
      line([W - inset, -D + inset], [-W + inset, D - inset], light, fine, "x2", 0.6);
      path(ellipse(0, 0, 1.75 * IN, 1.75 * IN, 20), light, fine, PAPER);
      break;
    }
  }
}
