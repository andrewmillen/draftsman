import type { Point } from "./types";

/** Base scale: how many screen pixels represent one foot at zoom = 1. */
export const PIXELS_PER_FOOT = 24;

export function feetToPixels(feet: number, zoom: number): number {
  return feet * PIXELS_PER_FOOT * zoom;
}

export function pixelsToFeet(pixels: number, zoom: number): number {
  return pixels / (PIXELS_PER_FOOT * zoom);
}

/**
 * Formats a length in feet the way it's written on construction drawings, to the nearest half
 * inch: 12.5 -> `12'-6"`, 3.375 -> `3'-4 1/2"`.
 */
export function formatFeetInches(feet: number): string {
  const halfInches = Math.round(feet * 24);
  const sign = halfInches < 0 ? "-" : "";
  const abs = Math.abs(halfInches);
  const ft = Math.floor(abs / 24);
  const remainder = abs % 24;
  const inches = Math.floor(remainder / 2);
  const half = remainder % 2 === 1 ? " 1/2" : "";
  return `${sign}${ft}'-${inches}${half}"`;
}

export function worldToScreen(point: Point, zoom: number, pan: Point): Point {
  return {
    x: feetToPixels(point.x, zoom) + pan.x,
    y: feetToPixels(point.y, zoom) + pan.y,
  };
}

export function screenToWorld(point: Point, zoom: number, pan: Point): Point {
  return {
    x: pixelsToFeet(point.x - pan.x, zoom),
    y: pixelsToFeet(point.y - pan.y, zoom),
  };
}

/**
 * Reads a length typed the way people write them: `12'6"`, `12'-6"`, `12' 6 1/2"`, `12 6`,
 * `12.5`, `150"`, `12ft 6in`. A bare number is feet. Returns feet, or null if it can't be read.
 */
export function parseFeetInches(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/feet|foot|ft/g, "'").replace(/inches|inch|in/g, '"').replace(/[″”]/g, '"').replace(/[′’]/g, "'");
  if (!s) return null;
  const fraction = (t: string) => {
    const parts = t.trim().split(/\s+/);
    let total = 0;
    for (const p of parts) {
      const frac = p.match(/^(\d+)\/(\d+)$/);
      if (frac) total += Number(frac[1]) / Number(frac[2]);
      else if (/^\d*\.?\d+$/.test(p)) total += Number(p);
      else return NaN;
    }
    return total;
  };

  // Feet and inches with marks: 12'6", 12'-6", 12' 6 1/2", 12'
  const marked = s.match(/^([\d.]+)\s*'\s*-?\s*([\d.\s/]*)"?$/);
  if (marked) {
    const ft = Number(marked[1]);
    const inches = marked[2].trim() ? fraction(marked[2]) : 0;
    return Number.isFinite(ft) && Number.isFinite(inches) ? ft + inches / 12 : null;
  }
  // Inches only: 150"
  const inchesOnly = s.match(/^([\d.\s/]+)"$/);
  if (inchesOnly) {
    const inches = fraction(inchesOnly[1]);
    return Number.isFinite(inches) ? inches / 12 : null;
  }
  // "12 6" reads as 12'-6"; "12" or "12.5" as feet.
  const pair = s.match(/^(\d+)\s+([\d.]+(?:\s+\d+\/\d+)?)$/);
  if (pair) return Number(pair[1]) + fraction(pair[2]) / 12;
  const n = fraction(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * ↑ / ↓ in a length field: an inch up or down, a foot with Shift. The step in inches, or null
 * for any other key.
 */
export function arrowStepIn(e: { key: string; shiftKey: boolean }): number | null {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return null;
  return (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 12 : 1);
}
