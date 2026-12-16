import type { Floor, Opening, Wall } from "./types";
import { outwardSide } from "./openingPlacement";
import { wallBuild } from "./wallTypes";

/** A window unit's depth (inches) when it's set into a thick wall: a typical frame. */
export const INSET_UNIT_IN = 5.5;
/** How far (inches) a set-in window's frame sits back from the outside face. */
export const INSET_SETBACK_IN = 4;
/** How far (inches) the stone steps in at each jamb, outside the frame, to hold it. */
export const INSET_REBATE_IN = 1.5;

/** Whether windows in this wall are set into its depth: stone, which is built thick. */
export function setsInWall(wall: Pick<Wall, "build">): boolean {
  return wallBuild(wall) === "stone";
}

/** Whether a wall this thick (feet) leaves room for a reveal inside a set-in window. */
export function insetFits(thickness: number): boolean {
  return thickness - INSET_UNIT_IN / 12 - INSET_SETBACK_IN / 12 > 2 / 12;
}

/** Which side of its wall is outdoors, for a window set into it; null if it isn't set in. */
export function insetSide(floor: Floor, opening: Opening, wall: Wall): 1 | -1 | null {
  if (opening.kind !== "window" || opening.windowStyle === "bay" || !setsInWall(wall)) return null;
  return outwardSide(floor, opening) ?? opening.swing ?? 1;
}
