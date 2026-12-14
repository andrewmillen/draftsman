import type { Floor, Note, NoteSize, Point } from "./types";
import { LETTER_SPACING_EM } from "./drafting";

/**
 * Free lettering on a plan. Notes are lettered to a size on the drawing, like any lettering on
 * a sheet, so they grow and shrink with the plan as you zoom.
 */

/** Lettering heights, in feet on the plan. */
export const NOTE_SIZES: Record<NoteSize, { label: string; heightFt: number }> = {
  small: { label: "Small", heightFt: 0.5 },
  medium: { label: "Medium", heightFt: 0.75 },
  large: { label: "Large", heightFt: 1.25 },
};
export const NOTE_SIZE_ORDER: NoteSize[] = ["small", "medium", "large"];
/** Line spacing, as a multiple of the lettering height. */
export const NOTE_LINE_HEIGHT = 1.25;

export function notes(floor: Floor, sketch: boolean): Note[] {
  return (floor.notes ?? []).filter((n) => Boolean(n.sketch) === sketch);
}

let measurer: CanvasRenderingContext2D | null = null;

/** How wide a line of lettering is, in multiples of its height (the font as it's drawn). */
export function letteringWidthEm(text: string, font: string): number {
  if (typeof document === "undefined") return text.length * 0.6;
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return text.length * 0.6;
  measurer.font = `100px ${font}`;
  return measurer.measureText(text).width / 100 + Math.max(0, text.length - 1) * LETTER_SPACING_EM;
}

/** The box a note's lettering takes up, in feet. */
export function noteBox(note: Note, font: string): { x0: number; y0: number; x1: number; y1: number } {
  const h = NOTE_SIZES[note.size].heightFt;
  const lines = note.text.split("\n");
  const width = Math.max(h * 0.5, ...lines.map((l) => letteringWidthEm(l, font) * h));
  return { x0: note.at.x, y0: note.at.y, x1: note.at.x + width, y1: note.at.y + lines.length * h * NOTE_LINE_HEIGHT };
}

/** The topmost note (of the plan's, or the sketch's) under a point, give or take `slop` feet. */
export function noteAt(floor: Floor, at: Point, font: string, sketch: boolean, slop: number): Note | null {
  const list = notes(floor, sketch);
  for (let i = list.length - 1; i >= 0; i--) {
    const b = noteBox(list[i], font);
    if (at.x >= b.x0 - slop && at.x <= b.x1 + slop && at.y >= b.y0 - slop && at.y <= b.y1 + slop) return list[i];
  }
  return null;
}
