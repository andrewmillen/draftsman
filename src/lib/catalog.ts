import type { DoorStyle, Opening, WindowStyle } from "./types";

/**
 * Standard residential door and window sizes, and how they're written on plans.
 *
 * Doors are named by a four-digit code, width then height, each as feet and inches: a "2868"
 * is 2'-8" wide by 6'-8" tall. That's how they're tagged on construction drawings and ordered
 * from a supplier.
 */

export const DOOR_STYLES: { id: DoorStyle; label: string; description: string }[] = [
  { id: "single", label: "Single", description: "One hinged leaf. The everyday interior door." },
  { id: "double", label: "Double", description: "Two leaves meeting in the middle, for wide openings and closets." },
  { id: "french", label: "French", description: "A glazed pair, usually opening onto a patio or between living spaces." },
  {
    id: "slider",
    label: "Sliding",
    description:
      "A sliding glass patio door: two glass panels in a frame, one sliding past the other. Lets in light like a window and takes no swing space. 5' and 6' are the usual sizes; 8' for a wide opening.",
  },
  { id: "pocket", label: "Pocket", description: "Slides into the wall. Saves swing space in tight rooms, but needs clear wall beside it." },
  {
    id: "bifold",
    label: "Bifold",
    description:
      "Panels hinged to each other that fold back against the jamb: the usual closet door. It folds out about half as far as a hinged door. From 4' wide it's a pair, folding to each side.",
  },
  {
    id: "garage",
    label: "Garage",
    description:
      "An overhead sectional door: panels that roll up on tracks to lie under the ceiling. 9' wide for one car, 16' for two, 24' for three, all 7' tall (8' fits a van or a lifted truck). The open door is dashed overhead, with the opener's rail running back from it.",
  },
  { id: "opening", label: "Opening", description: "No door: a cased opening or archway, to join rooms while keeping them distinct." },
];

export const WINDOW_STYLES: { id: WindowStyle; label: string; description: string }[] = [
  { id: "double-hung", label: "Double-hung", description: "Two sashes that slide up and down past each other. The classic house window." },
  { id: "sliding", label: "Sliding", description: "Sashes slide sideways past each other. Simple and affordable, and suits wide, low openings." },
  { id: "casement", label: "Casement", description: "Hinged at the side and cranked outward, like a small door. Opens fully and seals tight, so it makes a good egress window." },
  { id: "fixed", label: "Fixed", description: "Doesn't open: a picture window. The most glass and view for the money, but no fresh air." },
  { id: "bay", label: "Bay", description: "Three windows angled out from the wall, widening the room inside and adding a bench or sill seat." },
];

export function windowStyleLabel(style: WindowStyle | undefined): string {
  return WINDOW_STYLES.find((s) => s.id === (style ?? "double-hung"))?.label ?? "Double-hung";
}

/** The next type along, for tapping the tool's key again to cycle through them. */
/** The next one in the list after `current` (or before it, with `step` -1), wrapping round. */
function nextOf<T extends string>(list: { id: T }[], current: T | undefined, step: 1 | -1 = 1): T {
  const i = Math.max(0, list.findIndex((s) => s.id === current));
  return list[(i + step + list.length) % list.length].id;
}
/** The house's doors: all but the garage door, which the Garage tool places. */
export const HOUSE_DOOR_STYLES = DOOR_STYLES.filter((s) => s.id !== "garage");
export const nextDoorStyle = (style: DoorStyle | undefined, step: 1 | -1 = 1) =>
  nextOf(style === "garage" ? DOOR_STYLES : HOUSE_DOOR_STYLES, style ?? "single", step);
export const nextWindowStyle = (style: WindowStyle | undefined, step: 1 | -1 = 1) =>
  nextOf(WINDOW_STYLES, style ?? "double-hung", step);

/** Window types that can be mulled: several units joined side by side in one opening. */
export const MULLED_STYLES: WindowStyle[] = ["fixed", "double-hung"];
export const MAX_WINDOW_UNITS = 3;
/** Narrower than this (inches), a unit is mostly frame. */
export const MIN_UNIT_WIDTH_IN = 16;

/** How many units a window's opening is split into: 1 unless it's a type that can be mulled. */
export function windowUnits(opening: Pick<Opening, "kind" | "windowStyle" | "units">): number {
  if (opening.kind !== "window" || !MULLED_STYLES.includes(opening.windowStyle ?? "double-hung")) return 1;
  return Math.max(1, Math.min(MAX_WINDOW_UNITS, Math.round(opening.units ?? 1)));
}

/** Casement sashes top out around 3' wide; wider openings get a pair, hinged at each side. */
export const CASEMENT_PAIR_MIN_IN = 48;

/** Widths (inches) for single-leaf doors. 32" is the usual interior door; 36" for entries and accessibility. */
export const SINGLE_DOOR_WIDTHS_IN = [24, 28, 30, 32, 36];
/** Widths (inches) for pairs of doors. */
export const PAIR_DOOR_WIDTHS_IN = [48, 60, 72];
/** Widths (inches) for bifolds: one pair of panels up to 3', a double bifold from 4'. */
export const BIFOLD_WIDTHS_IN = [24, 30, 32, 36, 48, 60, 72];
export const BIFOLD_PAIR_MIN_IN = 48;
/** Widths (inches) for sliding patio doors: two panels, 5', 6' or 8' across. */
export const SLIDER_DOOR_WIDTHS_IN = [60, 72, 96];
/** Widths (inches) for garage doors: one car, two, three. */
export const GARAGE_DOOR_WIDTHS_IN = [108, 192, 288];
/** What each garage door width is called. */
export const GARAGE_DOOR_NAMES: Record<number, string> = { 108: "1 car", 192: "2 car", 288: "3 car" };
/** A garage door's height: 7'. */
export const GARAGE_DOOR_HEIGHT_IN = 84;
/** Widths (inches) for cased openings and archways, which run wider than doors. */
export const OPENING_WIDTHS_IN = [30, 36, 48, 60, 72, 96];
/** Standard residential door height: 6'-8". */
export const DOOR_HEIGHT_IN = 80;

export const WINDOW_WIDTHS_IN = [24, 30, 36, 48, 60, 72];
/** Bay windows read as cramped below this; standard widths run wider than a flat window's. */
export const BAY_WINDOW_WIDTHS_IN = [48, 60, 72, 96];

export const DEFAULT_DOOR_WIDTH_IN = 32;
export const DEFAULT_WINDOW_WIDTH_IN = 36;

/**
 * Whether a width typed in by hand carries over to another style: it wasn't one of the old
 * style's standard widths, and it's within the new style's range (a bay is never under 48").
 * A flat window has no top end: it's as wide as the wall allows.
 */
function keepsCustom(options: number[], currentIn: number, fromOptions: number[] | undefined): boolean {
  if (!fromOptions || fromOptions.includes(currentIn)) return false;
  const max = options === WINDOW_WIDTHS_IN ? Infinity : Math.max(...options);
  return currentIn >= Math.min(...options) && currentIn <= max;
}

export function windowWidthOptions(style: WindowStyle | undefined): number[] {
  return style === "bay" ? BAY_WINDOW_WIDTHS_IN : WINDOW_WIDTHS_IN;
}

/**
 * The closest standard width for a window style, e.g. when switching a 36" fixed window to a bay.
 * A width typed in by hand (not a standard one for `from`, the style it was) is kept, if the new
 * style comes that size.
 */
export function nearestStandardWindowWidth(style: WindowStyle | undefined, currentIn: number, from?: WindowStyle): number {
  const options = windowWidthOptions(style);
  if (keepsCustom(options, currentIn, from && windowWidthOptions(from))) return currentIn;
  return options.reduce((best, w) => (Math.abs(w - currentIn) < Math.abs(best - currentIn) ? w : best));
}

/** Each side wall's length (on its centerline), as a share of the bay's width along the wall. */
const BAY_SIDE_FRACTION = 0.35;
/** The side units splay from the wall at 45°, the usual angled bay. */
export const BAY_SPLAY = Math.PI / 4;

/** The length (feet) of each of a bay's side units, along its face. The center unit takes the rest. */
export function baySideLength(width: number): number {
  return width * BAY_SIDE_FRACTION;
}

/** How far (feet) a bay window's center unit projects beyond the wall's outward face. */
export function bayDepth(width: number): number {
  return baySideLength(width) * Math.sin(BAY_SPLAY);
}

export function isPairStyle(style: DoorStyle | undefined): boolean {
  return style === "double" || style === "french";
}

export function doorWidthOptions(style: DoorStyle | undefined): number[] {
  if (style === "opening") return OPENING_WIDTHS_IN;
  if (style === "bifold") return BIFOLD_WIDTHS_IN;
  if (style === "slider") return SLIDER_DOOR_WIDTHS_IN;
  if (style === "garage") return GARAGE_DOOR_WIDTHS_IN;
  return isPairStyle(style) ? PAIR_DOOR_WIDTHS_IN : SINGLE_DOOR_WIDTHS_IN;
}

/** Whether a door style has a leaf that swings out into the room. */
export function swings(style: DoorStyle | undefined): boolean {
  return style !== "pocket" && style !== "opening" && style !== "slider" && style !== "garage";
}

/** Whether a door or window has a casement-style pair of leaves, hinged at both jambs. */
export function isPair(opening: Pick<Opening, "kind" | "style" | "windowStyle" | "width">): boolean {
  if (opening.kind === "door") {
    if (opening.style === "bifold") return opening.width * 12 >= BIFOLD_PAIR_MIN_IN - 1e-6;
    return isPairStyle(opening.style);
  }
  return opening.windowStyle === "casement" && opening.width * 12 >= CASEMENT_PAIR_MIN_IN - 1e-6;
}

/**
 * How far (feet) a door's leaf, or a casement window's sash, sweeps out from the wall when it
 * opens, or a bay window's center lite projects. Zero for anything that doesn't swing or project.
 */
export function swingReach(opening: Pick<Opening, "kind" | "style" | "windowStyle" | "width">): number {
  if (opening.kind === "window" && opening.windowStyle === "bay") return bayDepth(opening.width);
  const swingsOpen = opening.kind === "door" ? swings(opening.style) : opening.windowStyle === "casement";
  if (!swingsOpen) return 0;
  const leaf = isPair(opening) ? opening.width / 2 : opening.width;
  // A bifold leaf folds in half, so it only sweeps out as far as one panel.
  return opening.kind === "door" && opening.style === "bifold" ? leaf / 2 : leaf;
}

/** The closest standard width for a style, e.g. when switching a 32" single door to a pair. */
export function nearestStandardWidth(style: DoorStyle | undefined, currentIn: number, from?: DoorStyle): number {
  const options = doorWidthOptions(style);
  if (keepsCustom(options, currentIn, from && doorWidthOptions(from))) return currentIn;
  if (isPairStyle(style) && currentIn < 48) return 60;
  // A cased opening narrower than a 36" door reads as a missing door, not a passage.
  if (style === "opening" && currentIn < 36) return 36;
  return options.reduce((best, w) => (Math.abs(w - currentIn) < Math.abs(best - currentIn) ? w : best));
}

/** Two-digit feet+inches, as used in trade codes: 32" -> "28", 80" -> "68", 120" -> "100". */
function tradeDigits(inches: number): string {
  const rounded = Math.round(inches);
  return `${Math.floor(rounded / 12)}${rounded % 12}`;
}

/**
 * A door's size as it's ordered: a trade code ("2868") for house doors, width by height for a
 * garage door ("16' × 7'").
 */
export function doorSizeName(style: DoorStyle | undefined, widthIn: number): string {
  if (style !== "garage") return doorCode(widthIn);
  const feet = (inches: number) => (inches % 12 === 0 ? `${inches / 12}'` : `${Math.floor(inches / 12)}'-${Math.round(inches % 12)}"`);
  return `${feet(Math.round(widthIn))} × ${feet(GARAGE_DOOR_HEIGHT_IN)}`;
}

/** The trade code for a door, e.g. 32" x 80" -> "2868". */
export function doorCode(widthIn: number, heightIn = DOOR_HEIGHT_IN): string {
  return `${tradeDigits(widthIn)}${tradeDigits(heightIn)}`;
}

export function openingWidthInches(opening: Opening): number {
  return Math.round(opening.width * 12);
}
