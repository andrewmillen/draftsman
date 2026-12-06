"use client";

import { Layer, Line } from "react-konva";
import { feetToPixels } from "@/lib/units";
import { GRID_MAJOR, GRID_MINOR } from "@/lib/drafting";
import type { Point } from "@/lib/types";

type GridLayerProps = {
  width: number;
  height: number;
  zoom: number;
  pan: Point;
  /** Spacing of the fine sub-grid, in feet. Defaults to 1" (1/12 ft). */
  minorSpacingFt?: number;
  /** Spacing of the bold reference lines, in feet. Defaults to 1'. */
  majorSpacingFt?: number;
};

const MIN_VISIBLE_STEP_PX = 2;

function gridPositions(stepPx: number, length: number, pan: number, keyPrefix: string) {
  const positions = [];
  const start = Math.floor(-pan / stepPx);
  const end = Math.ceil((length - pan) / stepPx);
  for (let i = start; i <= end; i++) {
    positions.push({ key: `${keyPrefix}${i}`, pos: i * stepPx + pan });
  }
  return positions;
}

/**
 * Renders a two-tier real-world-scale grid: bold lines every foot, fine lines
 * every inch (12 per foot), each fading out independently once zoomed out
 * past the point where they'd just be visual noise.
 */
export default function GridLayer({
  width,
  height,
  zoom,
  pan,
  minorSpacingFt = 1 / 12,
  majorSpacingFt = 1,
}: GridLayerProps) {
  const minorStepPx = feetToPixels(minorSpacingFt, zoom);
  const majorStepPx = feetToPixels(majorSpacingFt, zoom);

  const showMinor = minorStepPx >= MIN_VISIBLE_STEP_PX;
  const showMajor = majorStepPx >= MIN_VISIBLE_STEP_PX;
  if (!showMinor && !showMajor) return null;

  const elements = [];

  if (showMinor) {
    for (const { key, pos } of gridPositions(minorStepPx, width, pan.x, "v-minor")) {
      elements.push(<Line key={key} points={[pos, 0, pos, height]} stroke={GRID_MINOR} strokeWidth={1} listening={false} />);
    }
    for (const { key, pos } of gridPositions(minorStepPx, height, pan.y, "h-minor")) {
      elements.push(<Line key={key} points={[0, pos, width, pos]} stroke={GRID_MINOR} strokeWidth={1} listening={false} />);
    }
  }

  if (showMajor) {
    for (const { key, pos } of gridPositions(majorStepPx, width, pan.x, "v-major")) {
      elements.push(<Line key={key} points={[pos, 0, pos, height]} stroke={GRID_MAJOR} strokeWidth={1} listening={false} />);
    }
    for (const { key, pos } of gridPositions(majorStepPx, height, pan.y, "h-major")) {
      elements.push(<Line key={key} points={[0, pos, width, pos]} stroke={GRID_MAJOR} strokeWidth={1} listening={false} />);
    }
  }

  return <Layer listening={false}>{elements}</Layer>;
}
