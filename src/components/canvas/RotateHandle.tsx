"use client";

import { useState } from "react";
import { Circle, Group, Line, Text } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { BLUE_PENCIL, LETTER_SPACING_EM, PAPER } from "@/lib/drafting";
import type { Fixture, Point } from "@/lib/types";
import { fixtureAxes } from "@/lib/fixtures";
import { PIXELS_PER_FOOT, worldToScreen } from "@/lib/units";

/** How far (screen px) past the fixture's back the handle stands. */
const REACH_PX = 22;
/** Within this many degrees of a 45° turn, the handle settles on it. */
const DETENT = 3;

/** An angle in whole degrees, settled onto 45° turns when close (or 15° steps with Shift). */
function settle(degrees: number, shift: boolean): number {
  const step = shift ? 15 : 45;
  const nearest = Math.round(degrees / step) * step;
  const out = shift || Math.abs(degrees - nearest) <= DETENT ? nearest : Math.round(degrees);
  return ((out % 360) + 360) % 360;
}

/**
 * A handle off the back of a selected fixture, on a short stem: drag it round to turn the
 * fixture. The angle shows beside it as it turns.
 */
export default function RotateHandle({
  fixture,
  zoom,
  pan,
  font,
  onStart,
  onRotate,
  onEnd,
}: {
  fixture: Fixture;
  zoom: number;
  pan: Point;
  font: string;
  onStart: () => void;
  onRotate: (degrees: number) => void;
  onEnd: () => void;
}) {
  const [turning, setTurning] = useState(false);
  const center = worldToScreen(fixture.center, zoom, pan);
  const { facing } = fixtureAxes(fixture.rotation);
  const back = { x: -facing.x, y: -facing.y };
  const halfDepthPx = (fixture.depth / 2) * PIXELS_PER_FOOT * zoom;
  const edge = { x: center.x + back.x * halfDepthPx, y: center.y + back.y * halfDepthPx };
  const knob = { x: edge.x + back.x * REACH_PX, y: edge.y + back.y * REACH_PX };

  const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };

  function begin(e: KonvaEventObject<MouseEvent>) {
    if (e.evt.button !== 0) return;
    // Keep the press from reaching the canvas (which would pan, deselect, or place).
    e.cancelBubble = true;
    const container = e.target.getStage()?.container();
    if (!container) return;
    setTurning(true);
    onStart();
    container.style.cursor = "grabbing";
    const move = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const dx = ev.clientX - rect.left - center.x;
      const dy = ev.clientY - rect.top - center.y;
      if (Math.hypot(dx, dy) < 4) return;
      // The handle points out of the back, so the back follows the pointer.
      onRotate(settle((Math.atan2(dx, -dy) * 180) / Math.PI, ev.shiftKey));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      container.style.cursor = "";
      setTurning(false);
      onEnd();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  const label = `${Math.round(fixture.rotation) % 360}°`;
  return (
    <Group>
      <Line points={[edge.x, edge.y, knob.x, knob.y]} stroke={BLUE_PENCIL} strokeWidth={1} listening={false} />
      <Circle x={knob.x} y={knob.y} radius={5.5} fill={PAPER} stroke={BLUE_PENCIL} strokeWidth={1.5} listening={false} />
      {/* A bigger, invisible target than the knob you see. */}
      <Circle
        name="rotate-handle"
        x={knob.x}
        y={knob.y}
        radius={11}
        fill="#000"
        opacity={0}
        onMouseDown={begin}
        onMouseEnter={(e) => !turning && setCursor(e, "grab")}
        onMouseLeave={(e) => !turning && setCursor(e, "")}
      />
      {turning && (
        <Text
          x={knob.x + 12}
          y={knob.y - 22}
          text={label}
          fontSize={15}
          fill={BLUE_PENCIL}
          fontFamily={font}
          letterSpacing={15 * LETTER_SPACING_EM}
          listening={false}
        />
      )}
    </Group>
  );
}
