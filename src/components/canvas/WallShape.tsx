"use client";

import { useRef } from "react";
import { Circle, Group, Line, Text } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import type { Point } from "@/lib/types";
import { wallPolygon } from "@/lib/geometry";
import { BLUE_PENCIL, LETTER_SPACING_EM, PAPER } from "@/lib/drafting";
import { PIXELS_PER_FOOT, formatFeetInches, worldToScreen, screenToWorld } from "@/lib/units";
import { snapOff } from "@/lib/keys";

type WallShapeProps = {
  start: Point;
  end: Point;
  thickness: number;
  zoom: number;
  pan: Point;
  selected: boolean;
  /** Whether pressing on the wall and dragging moves it (in one gesture, selected or not). */
  canDrag?: boolean;
  /** Letter the wall's length beside it (while it's being dragged; at rest the toolbar shows it). */
  showLength?: boolean;
  font: string;
  onWallClick?: (e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
  /**
   * Whole-wall drag: called at the start (`extrude` with ⌘ held as it begins), then with the
   * total offset (feet) on every move.
   */
  /** ⌃ pulls a stretch out of its run (extrude); ⌥ drags a copy away and leaves the wall. */
  onWallDragStart?: (mods: { extrude: boolean; duplicate: boolean }) => void;
  /** `shift` locks the move to one axis; `free` with ⌘ or ⌥ held (`alt` for ⌥ alone): no grid, no lining up. */
  onWallDragMove?: (delta: Point, shift: boolean, free: boolean) => void;
  onWallDragEnd?: () => void;
  /** `shift` keeps the wall square (horizontal or vertical). */
  onMoveStartNode?: (point: Point, shift: boolean, free: boolean) => void;
  onMoveEndNode?: (point: Point, shift: boolean, free: boolean) => void;
  /** Bracket an endpoint drag, so the whole gesture becomes one undo step. */
  onNodeDragStart?: () => void;
  onNodeDragEnd?: () => void;
};

/**
 * The interactive side of a wall: an invisible hit area for clicking and dragging, plus endpoint
 * handles and a length callout while selected. The wall itself is drawn by WallLayer.
 */
export default function WallShape({
  start,
  end,
  thickness,
  zoom,
  pan,
  selected,
  canDrag = false,
  showLength = false,
  font,
  onWallClick,
  onWallDragStart,
  onWallDragMove,
  onWallDragEnd,
  onMoveStartNode,
  onMoveEndNode,
  onNodeDragStart,
  onNodeDragEnd,
}: WallShapeProps) {
  // A little wider than the wall itself so thin walls are still easy to grab.
  const hitPoints = wallPolygon(start, end, Math.max(thickness, 8 / (PIXELS_PER_FOOT * zoom)))
    .map((p) => worldToScreen(p, zoom, pan))
    .flatMap((p) => [p.x, p.y]);

  const screenStart = worldToScreen(start, zoom, pan);
  const screenEnd = worldToScreen(end, zoom, pan);
  const length = Math.hypot(end.x - start.x, end.y - start.y);

  // The hit shape is what Konva drags, but the wall should move live: on each move we read how
  // far the pointer has travelled since the drag began, hand that to the store, and put the hit
  // shape back (it re-renders along with the wall's new position).
  const dragOriginRef = useRef<Point | null>(null);

  function handleWallDragStart(e: KonvaEventObject<DragEvent>) {
    dragOriginRef.current = e.target.getStage()?.getPointerPosition() ?? null;
    onWallDragStart?.({ extrude: e.evt.ctrlKey, duplicate: e.evt.altKey });
  }

  function handleWallDragMove(e: KonvaEventObject<DragEvent>) {
    e.target.position({ x: 0, y: 0 });
    const origin = dragOriginRef.current;
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!origin || !pointer) return;
    onWallDragMove?.(
      {
        x: (pointer.x - origin.x) / (zoom * PIXELS_PER_FOOT),
        y: (pointer.y - origin.y) / (zoom * PIXELS_PER_FOOT),
      },
      e.evt.shiftKey,
      snapOff(e.evt)
    );
  }

  function handleWallDragEnd(e: KonvaEventObject<DragEvent>) {
    e.target.position({ x: 0, y: 0 });
    dragOriginRef.current = null;
    onWallDragEnd?.();
  }

  const midX = (screenStart.x + screenEnd.x) / 2;
  const midY = (screenStart.y + screenEnd.y) / 2;
  const dx = screenEnd.x - screenStart.x;
  const dy = screenEnd.y - screenStart.y;
  const segLen = Math.hypot(dx, dy) || 1;
  // Sit the callout off to one side of the wall, clear of its thickness.
  const labelOffset = (thickness * PIXELS_PER_FOOT * zoom) / 2 + 14;
  const offsetX = (-dy / segLen) * labelOffset;
  const offsetY = (dx / segLen) * labelOffset;

  const handleProps = {
    radius: 5,
    fill: PAPER,
    stroke: BLUE_PENCIL,
    strokeWidth: 1.5,
    draggable: true,
    onDragStart: onNodeDragStart,
    onDragEnd: onNodeDragEnd,
  };

  return (
    <Group>
      <Line
        name="wall"
        points={hitPoints}
        closed
        fill="#000"
        opacity={0}
        draggable={canDrag}
        onClick={onWallClick}
        onMouseEnter={(e) => {
          const container = e.target.getStage()?.container();
          if (canDrag && container) container.style.cursor = "move";
        }}
        onMouseLeave={(e) => {
          const container = e.target.getStage()?.container();
          if (container) container.style.cursor = "";
        }}
        onTap={onWallClick}
        onDragStart={handleWallDragStart}
        onDragMove={handleWallDragMove}
        onDragEnd={handleWallDragEnd}
      />
      {selected && (
        <>
          <Circle
            {...handleProps}
            x={screenStart.x}
            y={screenStart.y}
            onDragMove={(e) =>
              onMoveStartNode?.(screenToWorld({ x: e.target.x(), y: e.target.y() }, zoom, pan), e.evt.shiftKey, snapOff(e.evt))
            }
          />
          <Circle
            {...handleProps}
            x={screenEnd.x}
            y={screenEnd.y}
            onDragMove={(e) =>
              onMoveEndNode?.(screenToWorld({ x: e.target.x(), y: e.target.y() }, zoom, pan), e.evt.shiftKey, snapOff(e.evt))
            }
          />
          {showLength && (
          <Text
            x={midX + offsetX - 40}
            y={midY + offsetY - 7}
            width={80}
            align="center"
            text={formatFeetInches(length)}
            fontSize={14}
            fill={BLUE_PENCIL}
            fontFamily={font}
            letterSpacing={14 * LETTER_SPACING_EM}
            listening={false}
          />
          )}
        </>
      )}
    </Group>
  );
}
