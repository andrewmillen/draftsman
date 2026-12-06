"use client";

import { Group, Rect, Shape, Text } from "react-konva";
import type { Floor, Point } from "@/lib/types";
import { polygonLabelPoint } from "@/lib/geometry";
import { measureRoom, roomPolygon } from "@/lib/rooms";
import { BLUE_PENCIL_FILL, GRAPHITE, INK, LETTER_SPACING_EM, PAPER, fillPolygon } from "@/lib/drafting";
import { PIXELS_PER_FOOT, formatFeetInches, worldToScreen } from "@/lib/units";

type RoomLayerProps = {
  floor: Floor;
  zoom: number;
  pan: Point;
  font: string;
  selectedRoomId?: string | null;
  /** Floor finishes are showing: clear a patch of paper behind the lettering so it reads. */
  floorsShown?: boolean;
};

const LABEL_WIDTH = 220;
/** Rough advance width of the hand font, as a fraction of its size, for fitting lettering. */
const CHAR_WIDTH_EM = 0.62;
const MIN_FONT_PX = 9;

/** Every wall's center line, for keeping room lettering off them. */
function wallLines(floor: Floor): [Point, Point][] {
  return floor.walls.flatMap((w) => {
    const a = floor.nodes[w.startNodeId]?.point;
    const b = floor.nodes[w.endNodeId]?.point;
    return a && b ? [[a, b] as [Point, Point]] : [];
  });
}

/** Where a room's lettering sits on screen: its middle, or the clearest spot in an odd shape. */
export function roomLabelAnchor(floor: Floor, roomId: string, zoom: number, pan: Point): Point | null {
  const room = floor.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const points = roomPolygon(room, floor);
  if (points.length < 3) return null;
  return worldToScreen(polygonLabelPoint(points, wallLines(floor)), zoom, pan);
}

/**
 * A light blue-pencil wash over the selected room. Drawn beneath the walls, which cover its
 * edges, so it reads as the floor area being picked out.
 */
export function RoomHighlight({ floor, zoom, pan, roomId }: { floor: Floor; zoom: number; pan: Point; roomId: string | null }) {
  const room = roomId ? floor.rooms.find((r) => r.id === roomId) : null;
  if (!room) return null;
  const points = roomPolygon(room, floor).map((p) => worldToScreen(p, zoom, pan));
  return (
    <Shape
      listening={false}
      sceneFunc={(context) => fillPolygon(context._context, points, BLUE_PENCIL_FILL, 0.6)}
    />
  );
}

/**
 * Letters each room the way a drafter would: its name in capitals, then clear dimensions and
 * area underneath.
 */
export default function RoomLayer({ floor, zoom, pan, font, selectedRoomId, floorsShown = false }: RoomLayerProps) {
  const walls = wallLines(floor);
  return (
    <Group listening={false}>
      {floor.rooms.map((room) => {
        const points = roomPolygon(room, floor);
        if (points.length < 3) return null;

        const { interior, area } = measureRoom(room, floor, points);
        const center = worldToScreen(polygonLabelPoint(points, walls), zoom, pan);

        // Don't letter rooms too small on screen to hold a label legibly (unless you're naming it).
        const minSidePx = interior ? Math.min(interior.width, interior.depth) * PIXELS_PER_FOOT * zoom : Infinity;
        if (minSidePx < 40 && room.id !== selectedRoomId) return null;

        // Letter smaller in tight rooms so the lettering stays between the walls.
        const xs = points.map((p) => p.x);
        const roomWidthPx =
          (interior ? interior.width : (Math.max(...xs) - Math.min(...xs)) * 0.7) * PIXELS_PER_FOOT * zoom;
        const fit = (text: string, size: number) =>
          Math.max(MIN_FONT_PX, Math.min(size, (roomWidthPx - 8) / (text.length * CHAR_WIDTH_EM)));

        const lines: { text: string; size: number; color: string; gap: number }[] = [];
        const push = (text: string, size: number, color: string, gap: number) =>
          lines.push({ text, size: fit(text, size), color, gap });
        if (room.name) push(room.name.toUpperCase(), 18, INK, 4);
        if (interior) {
          push(
            `${formatFeetInches(interior.width)} X ${formatFeetInches(interior.depth)}`,
            room.name ? 12 : 14,
            room.name ? GRAPHITE : INK,
            3
          );
        }
        push(`${Math.round(area).toLocaleString()} SQ FT`, 12, GRAPHITE, 0);

        // Center the block of lines on the room.
        const total = lines.reduce((sum, l) => sum + l.size + l.gap, 0);
        let y = center.y - total / 2;
        const knockoutWidth = Math.max(...lines.map((l) => l.text.length * l.size * CHAR_WIDTH_EM)) + 16;
        return (
          <Group key={room.id}>
            {floorsShown && room.floor && (
              <Rect
                x={center.x - knockoutWidth / 2}
                y={y - 5}
                width={knockoutWidth}
                height={total + 8}
                fill={PAPER}
                opacity={0.88}
                cornerRadius={4}
              />
            )}
            {lines.map((l) => {
              const node = (
                <Text
                  key={l.text}
                  x={center.x - LABEL_WIDTH / 2}
                  y={y}
                  width={LABEL_WIDTH}
                  align="center"
                  text={l.text}
                  fontSize={l.size}
                  fill={l.color}
                  fontFamily={font}
                  letterSpacing={l.size * LETTER_SPACING_EM}
                />
              );
              y += l.size + l.gap;
              return node;
            })}
          </Group>
        );
      })}
    </Group>
  );
}
