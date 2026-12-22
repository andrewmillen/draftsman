import type { Fixture, FixtureKind, Floor, Point, Wall } from "./types";
import { convexOverlap, wallPolygon } from "./geometry";
import { roomAt } from "./rooms";
import { angledCorners, counterPieces, isCabinet, standsOnFloor } from "./counters";
import { wallEnds } from "./wallAxis";
import {
  LANDING_FT as STAIR_LANDING_FT,
  SPIRAL_DIAMETERS_IN,
  STAIR_WIDTHS_IN,
  isStair,
  reverseStair,
  spanAs,
  stairPlan,
  defaultRisers,
  stairRisers,
  stairSizeIn,
  stairSpanIn,
  stairTurn,
  stairWidth,
  turnsCorner,
  type StairKind,
} from "./stairs";
import { isRoomLine, wallBuild } from "./wallTypes";

/**
 * Fixtures, appliances and furniture: what they are, the sizes they're sold in, and how one finds
 * its place against a wall. Sizes are nominal, in inches, across the back by back to front, the
 * way a catalog lists them ("a 60 by 30 tub").
 */

export type FixtureSize = { widthIn: number; depthIn: number };

/**
 * Which set one belongs to, and so which tool places it: Bath (B), Appliances (A), Fireplaces
 * (E), Furniture (F), Stairs (T), Landscape (L) or Garage (G). Islands are casework, placed with
 * the Counter tool (C); columns are structure, placed with the Wall tool (W).
 */
export type FixtureCategory =
  | "bath"
  | "appliance"
  | "fireplace"
  | "casework"
  | "furniture"
  | "structure"
  | "stair"
  | "landscape"
  | "garage";
/** The categories with a tool of their own, each remembering what it places next. */
export type PlacingCategory = "bath" | "appliance" | "fireplace" | "furniture" | "stair" | "landscape" | "garage";
export const PLACING_CATEGORIES: PlacingCategory[] = ["bath", "appliance", "fireplace", "furniture", "stair", "landscape", "garage"];

/** The layers fixtures are drawn on. */
export type FixtureLayerId = "fixtures" | "furniture" | "walls" | "cars" | "outdoors";

/**
 * Which layer a kind is drawn on: furniture and cars have their own, to hide for a clean plan;
 * columns and stairs go with the walls, as part of the building; trees and shrubs with the rest
 * outside. A car charger is wired in, so it's a fixture.
 */
export function fixtureLayer(kind: FixtureKind): FixtureLayerId {
  if (kind === "car") return "cars";
  const category = fixtureType(kind).category;
  if (category === "landscape") return "outdoors";
  return category === "furniture" ? "furniture" : category === "structure" || category === "stair" ? "walls" : "fixtures";
}

/** A tree or a shrub: round, drawn from above, and standing wherever it's put. */
export function isPlant(kind: FixtureKind): boolean {
  return kind === "tree" || kind === "shrub";
}

type FixtureType = {
  id: FixtureKind;
  category: FixtureCategory;
  label: string;
  /** What one's called in a sentence or a menu's title, if not its label. */
  name?: string;
  description: string;
  sizes: FixtureSize[];
  /** How far it stands off the wall at its back and any beside it (inches). */
  wallGapIn?: number;
  /** Set into a counter run (a sink, a range, a dishwasher): counters don't push it aside. */
  inCounter?: boolean;
  /** Stands out in the room (an island, a dining table): it doesn't back onto walls. */
  freeStanding?: boolean;
  /**
   * Another shape of that kind, offered among its sizes rather than as a type of its own: a
   * round table is a dining table's "Round 4".
   */
  variantOf?: FixtureKind;
  /** Built into a corner, its face across it (a corner fireplace): a triangle, not a box. */
  corner?: boolean;
  /**
   * An L (a desk with a return): two legs this deep (inches), meeting at its back left (back
   * right when mirrored). It backs onto a wall like a box; put down new in a corner, it's
   * mirrored to put its return along the other wall. Flipping it moves the return over.
   */
  lLegIn?: number;
  /** An L with its landing at one end of its back (an L stair): that end goes into a corner it's beside. */
  landingCorner?: boolean;
  /** Size chips' names, matched by width, where the size alone isn't what people call it. */
  sizeNames?: Record<number, string>;
};

/** Code minimum from a toilet's centerline to a wall or anything beside it (IRC R307.1). */
export const TOILET_SIDE_CLEARANCE_IN = 15;
/** Code minimum clear floor in front of a toilet (IRC R307.1); 24" or more is comfortable. */
export const TOILET_FRONT_CLEARANCE_IN = 21;
/** How far a freestanding tub is set off the walls around it. */
const FREESTANDING_GAP_IN = 6;
/** A vanity this wide or wider gets two sinks. */
const DOUBLE_VANITY_IN = 60;
/** A kitchen sink this wide or wider has two bowls. */
const DOUBLE_SINK_IN = 36;
/** A countertop's depth: 24" cabinets with a 1" overhang. */
export const COUNTER_DEPTH_IN = 25;
/** Wall cabinets' depth. */
export const UPPER_DEPTH_IN = 12;
/** Clear floor beside a bed, to make it and get in and out. */
export const BED_SIDE_CLEARANCE_IN = 24;
/**
 * A masonry fireplace's hearth extension: noncombustible floor 20" out in front of the opening
 * and 12" past each side (IRC R1001.10, for an opening of 6 sq ft or more, as most are).
 */
export const HEARTH_FRONT_IN = 20;
export const HEARTH_SIDE_IN = 12;
/** A mid-size sedan's width, mirrors and all (inches). Wider is an SUV. */
export const CAR_SEDAN_WIDTH_IN = 80;
/** An inglenook's depth from its face to the back of its masonry (inches). */
export const INGLENOOK_DEPTH_IN = 42;
/** A wood stove's hearth pad: 18" out in front of its door, 8" to the sides and behind. */
export const STOVE_PAD_FRONT_IN = 18;
export const STOVE_PAD_SIDE_IN = 8;
/** A typical listed wood stove's clearance from the wall behind it. */
const STOVE_WALL_GAP_IN = 12;

export const FIXTURE_TYPES: FixtureType[] = [
  {
    id: "toilet",
    category: "bath",
    label: "Toilet",
    description: `Tank to the wall. Keep ${TOILET_SIDE_CLEARANCE_IN}" from its center to anything beside it and ${TOILET_FRONT_CLEARANCE_IN}" clear in front (24" feels better).`,
    // Round bowl, then elongated: the same tank, a longer bowl.
    sizes: [
      { widthIn: 20, depthIn: 28 },
      { widthIn: 20, depthIn: 30 },
    ],
  },
  {
    id: "vanity",
    category: "bath",
    label: "Vanity",
    description: `From ${DOUBLE_VANITY_IN}" wide it's a double, with two sinks.`,
    sizes: [24, 30, 36, 48, 60, 72].map((widthIn) => ({ widthIn, depthIn: 21 })),
  },
  {
    id: "pedestal-sink",
    category: "bath",
    label: "Pedestal",
    name: "Pedestal sink",
    description:
      'Saves room in a powder room or a tight bath. There\'s no storage under it, so leave wall for a shelf or a medicine cabinet, and 21" clear in front.',
    sizes: [
      { widthIn: 18, depthIn: 16 },
      { widthIn: 24, depthIn: 19 },
      { widthIn: 30, depthIn: 22 },
    ],
  },
  {
    id: "tub",
    category: "bath",
    label: "Tub",
    description: "Walled in on three sides. Use it for a tub-shower too.",
    sizes: [
      { widthIn: 60, depthIn: 30 },
      { widthIn: 60, depthIn: 32 },
      { widthIn: 66, depthIn: 32 },
      { widthIn: 72, depthIn: 36 },
    ],
  },
  {
    id: "freestanding",
    category: "bath",
    label: "Freestanding",
    name: "Freestanding tub",
    description: `Set it ${FREESTANDING_GAP_IN}" off the walls (to fit its filler and to clean behind) or out in the room.`,
    sizes: [
      { widthIn: 59, depthIn: 28 },
      { widthIn: 59, depthIn: 30 },
      { widthIn: 67, depthIn: 30 },
      { widthIn: 71, depthIn: 32 },
    ],
    wallGapIn: FREESTANDING_GAP_IN,
  },
  {
    id: "shower",
    category: "bath",
    label: "Shower",
    description: '30" square is the legal minimum; 36" is comfortable.',
    sizes: [
      { widthIn: 32, depthIn: 32 },
      { widthIn: 36, depthIn: 36 },
      { widthIn: 48, depthIn: 36 },
      { widthIn: 60, depthIn: 36 },
    ],
  },
  {
    id: "sink",
    category: "appliance",
    label: "Sink",
    name: "Kitchen sink",
    description: `Sized by the cabinet under it. From ${DOUBLE_SINK_IN}" it's a double bowl. Set it in a counter run, ideally under a window and beside the dishwasher.`,
    sizes: [30, 33, 36].map((widthIn) => ({ widthIn, depthIn: COUNTER_DEPTH_IN })),
    inCounter: true,
  },
  {
    id: "farmhouse-sink",
    category: "appliance",
    label: "Sink",
    name: "Farmhouse sink",
    description:
      "Also called a Belfast or apron-front sink. It stands a little proud of the cabinets. Set it under a window.",
    sizes: [30, 33, 36].map((widthIn) => ({ widthIn, depthIn: COUNTER_DEPTH_IN })),
    sizeNames: { 30: 'Farmhouse 30"', 33: 'Farmhouse 33"', 36: 'Farmhouse 36"' },
    inCounter: true,
    variantOf: "sink",
  },
  {
    id: "range",
    label: "Range",
    category: "appliance",
    description: "Leave counter either side of it to set pots down: 12\" on one side and 15\" on the other is the rule of thumb.",
    sizes: [30, 36].map((widthIn) => ({ widthIn, depthIn: 26 })),
    inCounter: true,
  },
  {
    id: "range-cooker",
    label: "Range",
    name: "Range cooker",
    category: "appliance",
    description:
      "A cast-iron cooker that stays warm all day (AGA-style). It wants a chimney or flue behind it, often set in an old fireplace or a recess in the wall.",
    sizes: [
      { widthIn: 39, depthIn: 27 },
      { widthIn: 59, depthIn: 27 },
    ],
    sizeNames: { 39: "2-oven cooker", 59: "3-oven cooker" },
    inCounter: true,
    variantOf: "range",
  },
  {
    id: "fridge",
    label: "Fridge",
    name: "Refrigerator",
    category: "appliance",
    description: "Stands at the end of a counter run, a little deeper than the counter. Keep its door clear of corners and leave counter beside it for unloading. Dropped on a run, it cuts the run there to make room.",
    sizes: [30, 33, 36].map((widthIn) => ({ widthIn, depthIn: 30 })),
  },
  {
    id: "dishwasher",
    label: "Dishwasher",
    category: "appliance",
    description: "Keep it within 36\" of the sink, so dishes go straight from one to the other.",
    sizes: [18, 24].map((widthIn) => ({ widthIn, depthIn: 24 })),
    inCounter: true,
  },
  {
    id: "bar-fridge",
    label: "Bar fridge",
    name: "Under-counter fridge",
    category: "appliance",
    description:
      "15\" fits a gap, 24\" a full cabinet's width. Handy at a bar or the end of an island, out of the cook's way.",
    sizes: [15, 18, 24].map((widthIn) => ({ widthIn, depthIn: 24 })),
    inCounter: true,
  },
  {
    id: "washer",
    label: "Washer",
    category: "appliance",
    description: "27\" wide is standard, 24\" compact. Put it beside the dryer, with 36\" clear in front to load it.",
    sizes: [
      { widthIn: 24, depthIn: 25 },
      { widthIn: 27, depthIn: 30 },
    ],
  },
  {
    id: "dryer",
    label: "Dryer",
    category: "appliance",
    description: "Put it beside the washer. It needs an outside wall nearby for its vent (or a 240V outlet if it's a heat-pump dryer).",
    sizes: [
      { widthIn: 24, depthIn: 25 },
      { widthIn: 27, depthIn: 30 },
    ],
  },
  {
    id: "island",
    label: "Island",
    name: "Kitchen island",
    category: "casework",
    description: "Leave a 42\" aisle around it (48\" if two people cook) so doors and drawers can open with someone behind them.",
    sizes: [
      { widthIn: 48, depthIn: 24 },
      { widthIn: 72, depthIn: 36 },
      { widthIn: 84, depthIn: 42 },
      { widthIn: 96, depthIn: 48 },
    ],
    freeStanding: true,
  },
  {
    id: "bed",
    label: "Bed",
    category: "furniture",
    description: `Headboard to the wall. Leave ${BED_SIDE_CLEARANCE_IN}" beside it on the sides you get in from, and 36" at the foot to walk past.`,
    sizes: [
      { widthIn: 38, depthIn: 75 },
      { widthIn: 54, depthIn: 75 },
      { widthIn: 60, depthIn: 80 },
      { widthIn: 76, depthIn: 80 },
    ],
    sizeNames: { 38: "Twin", 54: "Full", 60: "Queen", 76: "King" },
  },
  {
    id: "nightstand",
    label: "Nightstand",
    category: "furniture",
    description: "Beside the bed, at mattress height. It snaps in against the bed's side.",
    sizes: [
      { widthIn: 18, depthIn: 16 },
      { widthIn: 24, depthIn: 18 },
    ],
  },
  {
    id: "dresser",
    label: "Dresser",
    category: "furniture",
    description: "Against a wall. Leave 36\" in front of it to open the drawers and stand there.",
    sizes: [
      { widthIn: 36, depthIn: 18 },
      { widthIn: 48, depthIn: 20 },
      { widthIn: 60, depthIn: 20 },
    ],
  },
  {
    id: "sofa",
    label: "Sofa",
    category: "furniture",
    description: "Back to the wall, or out in the room facing the fireplace or TV. A loveseat is 5', a sofa 7', a long one 8'.",
    sizes: [
      { widthIn: 60, depthIn: 36 },
      { widthIn: 84, depthIn: 38 },
      { widthIn: 96, depthIn: 38 },
    ],
    sizeNames: { 60: "Loveseat" },
  },
  {
    id: "armchair",
    label: "Armchair",
    category: "furniture",
    description: "Set a pair across from a sofa, or angle one into a corner.",
    sizes: [
      { widthIn: 30, depthIn: 32 },
      { widthIn: 36, depthIn: 36 },
    ],
  },
  {
    id: "coffee-table",
    label: "Coffee",
    name: "Coffee table",
    category: "furniture",
    description: "In front of the sofa, 16\" to 18\" from it: close enough to reach, far enough for knees. About two thirds the sofa's length.",
    sizes: [
      { widthIn: 36, depthIn: 20 },
      { widthIn: 48, depthIn: 24 },
      { widthIn: 54, depthIn: 28 },
    ],
    freeStanding: true,
  },
  {
    id: "round-table",
    label: "Dining",
    name: "Round dining table",
    category: "furniture",
    description:
      "With no corners, it fits a small room or a bay. Leave 36\" from its edge to a wall so chairs can pull out.",
    sizes: [{ widthIn: 42, depthIn: 42 }],
    sizeNames: { 42: "Round 4" },
    freeStanding: true,
    variantOf: "dining-table",
  },
  {
    id: "dining-table",
    label: "Dining",
    name: "Dining table",
    category: "furniture",
    description: "Leave 36\" from the table's edge to a wall so chairs can pull out, 44\" if people walk behind them.",
    sizes: [
      { widthIn: 42, depthIn: 42 },
      { widthIn: 72, depthIn: 40 },
      { widthIn: 84, depthIn: 42 },
    ],
    sizeNames: { 42: "Square 4", 72: "Square 6", 84: "Square 8" },
    freeStanding: true,
  },
  {
    id: "desk",
    label: "Desk",
    category: "furniture",
    description: "Against a wall, with its chair. Leave 36\" behind it to pull the chair out.",
    sizes: [
      { widthIn: 48, depthIn: 24 },
      { widthIn: 60, depthIn: 30 },
    ],
  },
  {
    id: "desk-l",
    label: "L desk",
    name: "L-shaped desk",
    category: "furniture",
    description: "Leave 36\" behind the chair.",
    sizes: [
      { widthIn: 60, depthIn: 60 },
      { widthIn: 72, depthIn: 60 },
      { widthIn: 72, depthIn: 72 },
    ],
    sizeNames: { 60: "5' × 5'" },
    lLegIn: 24,
  },
  {
    id: "bookshelf",
    label: "Bookshelf",
    category: "furniture",
    description: "Two or three side by side make a library wall.",
    sizes: [24, 36, 48].map((widthIn) => ({ widthIn, depthIn: 12 })),
  },
  {
    id: "grand-piano",
    label: "Piano",
    name: "Grand piano",
    category: "furniture",
    description:
      "Stands free, its straight side toward a wall and the curved side, where the lid opens, toward the room. Leave 36\" behind the keys for the bench.",
    sizes: [
      { widthIn: 58, depthIn: 61 },
      { widthIn: 62, depthIn: 108 },
    ],
    sizeNames: { 58: "Baby grand", 62: "Full grand" },
    freeStanding: true,
  },
  {
    id: "upright-piano",
    label: "Piano",
    name: "Upright piano",
    category: "furniture",
    description:
      "Back to an inside wall, away from windows, radiators and sun. Leave 36\" in front for the bench and the player.",
    sizes: [{ widthIn: 58, depthIn: 25 }],
    sizeNames: { 58: "Upright" },
    variantOf: "grand-piano",
  },
  {
    id: "tree",
    label: "Tree",
    category: "landscape",
    description: "Size controls the spread of branches when the tree is mature. Keep big trees 10' or more from the house.",
    sizes: [10, 15, 20, 30].map((ft) => ({ widthIn: ft * 12, depthIn: ft * 12 })),
    sizeNames: { 120: "10'", 180: "15'", 240: "20'", 360: "30'" },
    freeStanding: true,
  },
  {
    id: "shrub",
    label: "Shrub",
    category: "landscape",
    description: "Size controls how wide it grows. A row of them makes a hedge.",
    sizes: [2, 3, 4, 6].map((ft) => ({ widthIn: ft * 12, depthIn: ft * 12 })),
    sizeNames: { 24: "2'", 36: "3'", 48: "4'", 72: "6'" },
    freeStanding: true,
  },
  {
    id: "car",
    label: "Car",
    category: "garage",
    description:
      "Its width takes in the mirrors. Leave about 3' beside it to open the doors and get out, and room to walk round the front.",
    // Wide as the body and both mirrors, long as bumper to bumper.
    sizes: [
      { widthIn: CAR_SEDAN_WIDTH_IN, depthIn: 192 },
      { widthIn: 92, depthIn: 211 },
    ],
    sizeNames: { [CAR_SEDAN_WIDTH_IN]: "Mid-size sedan", 92: "Full-size SUV" },
    freeStanding: true,
  },
  {
    id: "ev-charger",
    label: "EV charger",
    category: "garage",
    description:
      "Needs its own 240V circuit. Put it near where the car's charging port will be: its cable reaches about 18'.",
    sizes: [{ widthIn: 14, depthIn: 6 }],
  },
  {
    id: "fireplace",
    label: "Masonry",
    name: "Masonry fireplace",
    category: "fireplace",
    description: `On an outside wall, its chimney stands outside. Code wants a hearth of brick or stone ${HEARTH_FRONT_IN}" out in front and ${HEARTH_SIDE_IN}" past each side of the opening: keep furniture and rugs off it.`,
    // A 36", 42" or 48" opening in its surround of masonry.
    sizes: [
      { widthIn: 60, depthIn: 24 },
      { widthIn: 72, depthIn: 26 },
      { widthIn: 84, depthIn: 28 },
    ],
    sizeNames: { 60: '36" opening', 72: '42" opening', 84: '48" opening' },
  },
  {
    id: "corner-fireplace",
    label: "Corner",
    name: "Corner fireplace",
    category: "fireplace",
    description: `Faces the room on the diagonal, so it warms two seating areas and takes no wall. Code wants a hearth ${HEARTH_FRONT_IN}" out in front of the opening.`,
    // A 30", 36" or 42" opening across the corner; the size is how far it runs down each wall.
    sizes: [48, 54, 60].map((leg) => ({ widthIn: leg, depthIn: leg })),
    sizeNames: { 48: '30" opening', 54: '36" opening', 60: '42" opening' },
    corner: true,
  },
  {
    id: "inglenook",
    label: "Inglenook",
    name: "Inglenook fireplace",
    category: "fireplace",
    description:
      "A fireplace you can step into, with a seat built in each side of the fire. In a stone wall it's set back into the wall's depth.",
    sizes: [84, 96, 120].map((widthIn) => ({ widthIn, depthIn: INGLENOOK_DEPTH_IN })),
    sizeNames: { 84: "7' wide", 96: "8' wide", 120: "10' wide" },
  },
  {
    id: "wood-stove",
    label: "Wood stove",
    category: "fireplace",
    description: `It stands ${STOVE_WALL_GAP_IN}" off the wall, as most need (check the stove's label), and its hearth pad runs ${STOVE_PAD_FRONT_IN}" out in front.`,
    sizes: [
      { widthIn: 20, depthIn: 24 },
      { widthIn: 24, depthIn: 28 },
      { widthIn: 28, depthIn: 30 },
    ],
    sizeNames: { 20: "Small", 24: "Medium", 28: "Large" },
    wallGapIn: STOVE_WALL_GAP_IN,
  },
  {
    id: "gas-fireplace",
    label: "Gas",
    name: "Gas fireplace",
    category: "fireplace",
    description: "Vents straight out through the wall, so it needs no chimney. The long, low ones are linear fireplaces.",
    sizes: [36, 48, 60, 72].map((w) => ({ widthIn: w, depthIn: 20 })),
  },
  {
    id: "post",
    label: "Wood",
    name: "Wood post",
    category: "structure",
    description: "6x6 holds up a beam or a porch roof; 4x4 a deck or a pergola.",
    sizes: [3.5, 5.5, 7.5].map((s) => ({ widthIn: s, depthIn: s })),
    sizeNames: { 3.5: "4x4", 5.5: "6x6", 7.5: "8x8" },
  },
  {
    id: "steel-column",
    label: "Steel",
    name: "Steel column",
    category: "structure",
    description: "Goes under a beam: the usual post in a basement.",
    sizes: [3.5, 4, 5].map((s) => ({ widthIn: s, depthIn: s })),
    sizeNames: { 3.5: '3 1/2"', 4: '4"', 5: '5"' },
  },
  {
    id: "concrete-column",
    label: "Concrete",
    name: "Concrete column",
    category: "structure",
    description: "",
    sizes: [12, 16, 24].map((s) => ({ widthIn: s, depthIn: s })),
    sizeNames: { 12: '12"', 16: '16"', 24: '24"' },
  },
  {
    id: "round-column",
    label: "Round",
    name: "Round column",
    category: "structure",
    description: "Goes under a deck, or stands free in a room.",
    sizes: [10, 12, 16].map((s) => ({ widthIn: s, depthIn: s })),
    sizeNames: { 10: '10"', 12: '12"', 16: '16"' },
  },
  {
    id: "stair",
    label: "Straight",
    name: "Straight stair",
    category: "stair",
    description: "One flight, floor to floor: the simplest to build and the easiest to get a sofa up. Thirteen 10\" treads run 10'-10\", and it wants 3' of clear floor at its foot and its head.",
    sizes: STAIR_WIDTHS_IN.map((w) => stairSizeIn("stair", w)),
  },
  {
    id: "stair-l",
    label: "L",
    name: "L stair",
    category: "stair",
    description: "Two flights at a right angle, with a landing between. It tucks into a corner, and the landing is somewhere to stop: a fall ends there, not at the bottom.",
    sizes: STAIR_WIDTHS_IN.map((w) => stairSizeIn("stair-l", w)),
    landingCorner: true,
  },
  {
    id: "stair-u",
    label: "U",
    name: "U stair",
    category: "stair",
    description: "Two flights side by side, doubling back at a landing halfway up. The most compact of the lot, about 6' by 8', and it comes up above where it started, which stacks well floor on floor.",
    sizes: STAIR_WIDTHS_IN.map((w) => stairSizeIn("stair-u", w)),
  },
  {
    id: "stair-winder",
    label: "Winder",
    name: "Winder stair",
    category: "stair",
    description: "An L that turns on three wedge-shaped steps instead of a landing, saving most of a foot each way. The narrow ends are easy to miss, so code wants 6\" of tread there and 10\" where you walk.",
    sizes: STAIR_WIDTHS_IN.map((w) => stairSizeIn("stair-winder", w)),
    landingCorner: true,
  },
  {
    id: "stair-spiral",
    label: "Spiral",
    name: "Spiral stair",
    category: "stair",
    description:
      "Steps wound round a pole: the smallest footprint of all, but hard to carry furniture up. Code wants 26\" clear from the pole to the rail, which takes a 5' circle, and allows steps up to 9½\" high, so it needs fewer of them.",
    sizes: SPIRAL_DIAMETERS_IN.map((d) => stairSizeIn("stair-spiral", d)),
  },
];

/**
 * What stands on the floor full height where a counter run could be, so dropping one on a run
 * cuts the run there, making room for it: a fridge.
 */
export function cutsCounters(kind: FixtureKind): boolean {
  return kind === "fridge";
}

export const DEFAULT_FIXTURE_SIZES: Record<FixtureKind, FixtureSize> = {
  fireplace: { widthIn: 60, depthIn: 24 },
  "corner-fireplace": { widthIn: 54, depthIn: 54 },
  "wood-stove": { widthIn: 24, depthIn: 28 },
  "gas-fireplace": { widthIn: 48, depthIn: 20 },
  toilet: { widthIn: 20, depthIn: 30 },
  vanity: { widthIn: 36, depthIn: 21 },
  "pedestal-sink": { widthIn: 24, depthIn: 19 },
  tub: { widthIn: 60, depthIn: 30 },
  freestanding: { widthIn: 59, depthIn: 30 },
  shower: { widthIn: 36, depthIn: 36 },
  sink: { widthIn: 33, depthIn: COUNTER_DEPTH_IN },
  range: { widthIn: 30, depthIn: 26 },
  fridge: { widthIn: 36, depthIn: 30 },
  dishwasher: { widthIn: 24, depthIn: 24 },
  "bar-fridge": { widthIn: 24, depthIn: 24 },
  island: { widthIn: 72, depthIn: 36 },
  washer: { widthIn: 27, depthIn: 30 },
  dryer: { widthIn: 27, depthIn: 30 },
  bed: { widthIn: 60, depthIn: 80 },
  nightstand: { widthIn: 24, depthIn: 18 },
  dresser: { widthIn: 48, depthIn: 20 },
  sofa: { widthIn: 84, depthIn: 38 },
  armchair: { widthIn: 30, depthIn: 32 },
  "coffee-table": { widthIn: 48, depthIn: 24 },
  "dining-table": { widthIn: 72, depthIn: 40 },
  "farmhouse-sink": { widthIn: 33, depthIn: COUNTER_DEPTH_IN },
  "range-cooker": { widthIn: 39, depthIn: 27 },
  inglenook: { widthIn: 96, depthIn: INGLENOOK_DEPTH_IN },
  "round-table": { widthIn: 42, depthIn: 42 },
  desk: { widthIn: 48, depthIn: 24 },
  "desk-l": { widthIn: 60, depthIn: 60 },
  bookshelf: { widthIn: 36, depthIn: 12 },
  "grand-piano": { widthIn: 58, depthIn: 61 },
  "upright-piano": { widthIn: 58, depthIn: 25 },
  car: { widthIn: CAR_SEDAN_WIDTH_IN, depthIn: 192 },
  "ev-charger": { widthIn: 14, depthIn: 6 },
  tree: { widthIn: 180, depthIn: 180 },
  shrub: { widthIn: 36, depthIn: 36 },
  post: { widthIn: 5.5, depthIn: 5.5 },
  "steel-column": { widthIn: 3.5, depthIn: 3.5 },
  "concrete-column": { widthIn: 12, depthIn: 12 },
  "round-column": { widthIn: 12, depthIn: 12 },
  stair: stairSizeIn("stair", STAIR_WIDTHS_IN[0]),
  "stair-l": stairSizeIn("stair-l", STAIR_WIDTHS_IN[0]),
  "stair-u": stairSizeIn("stair-u", STAIR_WIDTHS_IN[0]),
  "stair-winder": stairSizeIn("stair-winder", STAIR_WIDTHS_IN[0]),
  "stair-spiral": stairSizeIn("stair-spiral", SPIRAL_DIAMETERS_IN[0]),
};

/** What each placing tool starts on. */
export const DEFAULT_PLACING_KINDS: Record<PlacingCategory, FixtureKind> = {
  bath: "toilet",
  appliance: "range",
  fireplace: "fireplace",
  furniture: "bed",
  stair: "stair",
  landscape: "tree",
  garage: "car",
};

export function fixtureType(kind: FixtureKind): FixtureType {
  return FIXTURE_TYPES.find((t) => t.id === kind) ?? FIXTURE_TYPES[0];
}

/** The kinds in a category, in the order its tool's key steps through them (not variants: see sizeChoices). */
export function kindsIn(category: FixtureCategory): FixtureType[] {
  return FIXTURE_TYPES.filter((t) => t.category === category && !t.variantOf);
}

/** The type a kind is shown as: a round table is a dining table. */
export function familyOf(kind: FixtureKind): FixtureKind {
  return fixtureType(kind).variantOf ?? kind;
}

/** A size chip: the size, and the kind it makes (a dining table's round sizes make a round one). */
export type SizeChoice = { kind: FixtureKind; size: FixtureSize };

/** The sizes offered for a kind and its variants, in the order the types are listed: Round 4, then Square 4, 6 and 8. */
export function sizeChoices(kind: FixtureKind): SizeChoice[] {
  const family = familyOf(kind);
  return FIXTURE_TYPES.filter((t) => t.id === family || t.variantOf === family).flatMap((t) =>
    t.sizes.map((size) => ({ kind: t.id, size }))
  );
}

/** Tab through a kind's size choices (its variants' too), wrapping round; from one not on offer, its nearest. */
export function stepSizeChoice(kind: FixtureKind, from: FixtureSize, step: 1 | -1): SizeChoice {
  const choices = sizeChoices(kind);
  const i = choices.findIndex((c) => c.kind === kind && c.size.widthIn === from.widthIn && c.size.depthIn === from.depthIn);
  if (i === -1) return { kind, size: stepFixtureSize(kind, from, step) };
  return choices[(i + step + choices.length) % choices.length];
}

/** The next fixture in the same category, wrapping around. */
/** The next type in a fixture's set (the one before it, with `step` -1), wrapping round. */
export function nextFixtureKind(kind: FixtureKind, step: 1 | -1 = 1): FixtureKind {
  const kinds = kindsIn(fixtureType(kind).category);
  const i = kinds.findIndex((t) => t.id === familyOf(kind));
  return kinds[(i + step + kinds.length) % kinds.length].id;
}

/**
 * What a size chip says: a toilet's bowl shape; the width alone for things that come in one
 * depth (vanities, sinks, appliances); an island in feet; otherwise width × depth.
 */
export function fixtureSizeLabel(kind: FixtureKind, size: FixtureSize): string {
  if (kind === "toilet") return size.depthIn <= 28 ? "Round" : "Elongated";
  // A stair is known by how wide it is, whatever box that makes; a spiral, by how far across.
  if (isStair(kind)) return formatStairWidth(stairSpanIn({ kind, width: size.widthIn / 12, depth: size.depthIn / 12 }));
  const named = fixtureType(kind).sizeNames?.[size.widthIn];
  if (named) return named;
  if (kind === "sofa") return `${size.widthIn / 12}'`;
  if (kind === "island") return `${size.widthIn / 12}'×${size.depthIn / 12}'`;
  if (fixtureType(kind).sizes.every((s) => s.depthIn === size.depthIn)) return `${size.widthIn}"`;
  return `${size.widthIn}×${size.depthIn}`;
}

function formatStairWidth(inches: number): string {
  return inches % 12 === 0 ? `${inches / 12}'` : `${Math.floor(inches / 12)}'-${inches % 12}"`;
}

/**
 * The size to give a fixture changed to another kind: a stair keeps its width from one kind of
 * stair to the next (as its steps are given it); anything else takes `fallback` (the size last
 * used for that kind).
 */
export function sizeAs(
  from: Pick<Fixture, "kind" | "width" | "depth"> & Partial<Pick<Fixture, "well" | "risers">>,
  kind: FixtureKind,
  fallback: FixtureSize
): FixtureSize {
  if (isStair(from.kind) && isStair(kind)) return stairSizeIn(kind, spanAs(from, kind));
  return fallback;
}

export function fixtureInches(f: Pick<Fixture, "width" | "depth">): FixtureSize {
  return { widthIn: Math.round(f.width * 12), depthIn: Math.round(f.depth * 12) };
}

/** How many sinks a vanity has, or bowls a kitchen sink has. */
export function sinkCount(widthIn: number, kind: FixtureKind = "vanity"): 1 | 2 {
  return widthIn >= (kind === "sink" ? DOUBLE_SINK_IN : DOUBLE_VANITY_IN) ? 2 : 1;
}

/** "Toilet", "Double vanity", and so on. */
export function fixtureName(f: Pick<Fixture, "kind" | "width">): string {
  if (f.kind === "vanity" && sinkCount(Math.round(f.width * 12)) === 2) return "Double vanity";
  const type = fixtureType(f.kind);
  return type.name ?? type.label;
}

/** Its name mid-sentence: "toilet", "double vanity", but still "L stair". */
export function fixtureNoun(f: Pick<Fixture, "kind" | "width">): string {
  const name = fixtureName(f);
  return /^[A-Z] /.test(name) ? name : name.toLowerCase();
}

/** The size a fixture of `kind` should be, coming from another: the same if it's offered, or its usual size. */
export function nearestFixtureSize(kind: FixtureKind, from: FixtureSize): FixtureSize {
  const sizes = fixtureType(kind).sizes;
  const exact = sizes.find((s) => s.widthIn === from.widthIn && s.depthIn === from.depthIn);
  if (exact) return exact;
  return DEFAULT_FIXTURE_SIZES[kind];
}

/** Steps through the sizes on offer, wrapping around. From one not on the list, starts at the nearest. */
export function stepFixtureSize(kind: FixtureKind, from: FixtureSize, step: 1 | -1): FixtureSize {
  const sizes = fixtureType(kind).sizes;
  const i = sizes.findIndex((s) => s.widthIn === from.widthIn && s.depthIn === from.depthIn);
  if (i === -1) {
    const area = from.widthIn * from.depthIn;
    const above = sizes.findIndex((s) => s.widthIn * s.depthIn > area);
    const j = step === 1 ? (above === -1 ? 0 : above) : (above === -1 ? sizes.length : above) - 1;
    return sizes[(j + sizes.length) % sizes.length];
  }
  return sizes[(i + step + sizes.length) % sizes.length];
}

// ---------------------------------------------------------------------------------------------
// Geometry. A fixture's own coordinates: `u` across it (left to right as you face its back, so
// right is +u at 0°), `v` from its center toward its front.

/** Unit vectors for a rotation: `across` (+u) and `facing` (+v, out of its front). */
export function fixtureAxes(rotation: number): { across: Point; facing: Point } {
  const r = (rotation * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { across: { x: c, y: s }, facing: { x: -s, y: c } };
}

export function fixturePoint(f: Pick<Fixture, "center" | "rotation">, u: number, v: number): Point {
  const { across, facing } = fixtureAxes(f.rotation);
  return { x: f.center.x + across.x * u + facing.x * v, y: f.center.y + across.y * u + facing.y * v };
}

/** Its bounding box: back left, back right, front right, front left. */
export function fixtureCorners(f: Pick<Fixture, "center" | "rotation" | "width" | "depth">): Point[] {
  const w = f.width / 2;
  const d = f.depth / 2;
  return [fixturePoint(f, -w, -d), fixturePoint(f, w, -d), fixturePoint(f, w, d), fixturePoint(f, -w, d)];
}

/**
 * Its outline as built. A box, but for what's built into a corner: a triangle, its square corner
 * at the back left (back right when mirrored) and its face running across from wall to wall.
 */
export function fixtureOutline(f: Pick<Fixture, "kind" | "center" | "rotation" | "width" | "depth" | "mirrored">): Point[] {
  if (isStair(f.kind)) return stairPlan(f).outline.map(([u, v]) => fixturePoint(f, f.mirrored ? -u : u, v));
  if (isPlant(f.kind) || f.kind === "round-table") {
    return Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * Math.PI * 2;
      return { x: f.center.x + (Math.cos(t) * f.width) / 2, y: f.center.y + (Math.sin(t) * f.depth) / 2 };
    });
  }
  if (f.kind === "grand-piano") {
    const m = f.mirrored ? -1 : 1;
    return grandPianoShape(f.width, f.depth).map(([u, v]) => fixturePoint(f, u * m, v));
  }
  const leg = lLeg(f);
  if (leg !== null) {
    const m = f.mirrored ? -1 : 1;
    const [w, d] = [f.width / 2, f.depth / 2];
    const local: [number, number][] = [[-w, -d], [w, -d], [w, -d + leg], [-w + leg, -d + leg], [-w + leg, d], [-w, d]];
    return local.map(([u, v]) => fixturePoint(f, u * m, v));
  }
  if (!fixtureType(f.kind).corner) return fixtureCorners(f);
  const w = (f.width / 2) * (f.mirrored ? -1 : 1);
  const d = f.depth / 2;
  return [fixturePoint(f, -w, -d), fixturePoint(f, w, -d), fixturePoint(f, -w, d)];
}

/**
 * A grand piano's case from above, in its own frame (u across, v from its back toward the keys
 * at depth/2): straight down the bass side, the treble side running straight from the keys a
 * way, then bending in to a rounded tail.
 */
export function grandPianoShape(width: number, depth: number): [number, number][] {
  const W = width / 2;
  const D = depth / 2;
  const at = (a: number, t: number): [number, number] => [-W + a * width, D - t * depth];
  const bez = (p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], n: number) =>
    Array.from({ length: n }, (_, k): [number, number] => {
      const t = (k + 1) / n;
      const s = 1 - t;
      return [
        s * s * s * p0[0] + 3 * s * s * t * p1[0] + 3 * s * t * t * p2[0] + t * t * t * p3[0],
        s * s * s * p0[1] + 3 * s * s * t * p1[1] + 3 * s * t * t * p2[1] + t * t * t * p3[1],
      ];
    });
  const bend = at(1, 0.3);
  const tail = at(0.4, 0.88);
  return [
    at(0, 0),
    at(1, 0),
    bend,
    ...bez(bend, at(1, 0.58), at(0.48, 0.6), tail, 16),
    ...bez(tail, at(0.36, 0.96), at(0.24, 1), at(0.14, 1), 8),
    ...bez(at(0.14, 1), at(0.05, 1), at(0, 0.98), at(0, 0.94), 6),
  ];
}

/**
 * A grand piano's case as convex pieces, each pulled in by `inset`: thin slices across it, so
 * what's tucked into the curve of its side isn't taken to be on it.
 */
function grandPianoPieces(width: number, depth: number, inset: number): [number, number][][] {
  const shape = grandPianoShape(width, depth);
  const D = depth / 2;
  /** Where the case crosses the line at `v`: its left and right. */
  const across = (v: number): [number, number] | null => {
    const us: number[] = [];
    shape.forEach(([u0, v0], i) => {
      const [u1, v1] = shape[(i + 1) % shape.length];
      if ((v0 - v) * (v1 - v) > 0 || v0 === v1) return;
      us.push(u0 + ((v - v0) / (v1 - v0)) * (u1 - u0));
    });
    return us.length < 2 ? null : [Math.min(...us) + inset, Math.max(...us) - inset];
  };
  const slices = 14;
  const vs = Array.from({ length: slices + 1 }, (_, i) => -D + inset + ((2 * (D - inset)) * i) / slices);
  const pieces: [number, number][][] = [];
  for (let i = 0; i < slices; i++) {
    const a = across(vs[i]);
    const b = across(vs[i + 1]);
    if (!a || !b || a[0] >= a[1] || b[0] >= b[1]) continue;
    pieces.push([[a[0], vs[i]], [a[1], vs[i]], [b[1], vs[i + 1]], [b[0], vs[i + 1]]]);
  }
  return pieces;
}

/** How deep an L's legs are (feet), for one that's an L (a corner desk); else null. */
export function lLeg(f: Pick<Fixture, "kind" | "width" | "depth">): number | null {
  const legIn = fixtureType(f.kind).lLegIn;
  return legIn ? Math.min(legIn / 12, f.width * 0.8, f.depth * 0.8) : null;
}

/**
 * Its footprint as convex pieces, each pulled in by `inset`: one box for most things, two for an
 * L stair, so what stands in the crook of the L isn't taken to be on it.
 */
export function fixturePieces(f: Pick<Fixture, "kind" | "center" | "rotation" | "width" | "depth" | "mirrored">, inset = 0): Point[][] {
  if (f.kind === "grand-piano") {
    const m = f.mirrored ? -1 : 1;
    return grandPianoPieces(f.width, f.depth, inset).map((piece) => piece.map(([u, v]) => fixturePoint(f, u * m, v)));
  }
  const leg = lLeg(f);
  if (leg !== null) {
    // The leg along its back, and the return down its left (right when mirrored).
    const m = f.mirrored ? -1 : 1;
    const [w, d] = [f.width / 2, f.depth / 2];
    const rect = (u0: number, v0: number, u1: number, v1: number) =>
      [
        [u0 + inset, v0 + inset],
        [u1 - inset, v0 + inset],
        [u1 - inset, v1 - inset],
        [u0 + inset, v1 - inset],
      ].map(([u, v]) => fixturePoint(f, u * m, v));
    return [rect(-w, -d, w, -d + leg), rect(-w, -d + leg, -w + leg, d)];
  }
  if (!isStair(f.kind)) {
    return [fixtureCorners({ ...f, width: Math.max(0.01, f.width - 2 * inset), depth: Math.max(0.01, f.depth - 2 * inset) })];
  }
  const flip = f.mirrored ? -1 : 1;
  return stairPlan(f).pieces.map((piece) => {
    const us = piece.map(([u]) => u);
    const vs = piece.map(([, v]) => v);
    const [u0, u1, v0, v1] = [Math.min(...us) + inset, Math.max(...us) - inset, Math.min(...vs) + inset, Math.max(...vs) - inset];
    return [fixturePoint(f, u0 * flip, v0), fixturePoint(f, u1 * flip, v0), fixturePoint(f, u1 * flip, v1), fixturePoint(f, u0 * flip, v1)];
  });
}

/**
 * A stair as it lies on the plan: its footprint in convex pieces, the part of it below where a
 * plan is cut (solid underfoot: beyond it there's headroom, for a closet or a powder room), and
 * the floor wanted clear at its foot and its head, each as wide as the stair and 3' deep.
 */
export function stairOnPlan(f: Fixture): {
  pieces: Point[][];
  below: Point[];
  foot: { at: Point; out: Point; landing: Point[] };
  head: { at: Point; out: Point; landing: Point[] };
} {
  const plan = stairPlan(f);
  const flip = f.mirrored ? -1 : 1;
  const { across, facing } = fixtureAxes(f.rotation);
  const at = ([u, v]: [number, number]) => fixturePoint(f, u * flip, v);
  const way = ([u, v]: [number, number]) => ({ x: across.x * u * flip + facing.x * v, y: across.y * u * flip + facing.y * v });
  const half = stairWidth(f) / 2;
  const end = (e: { at: [number, number]; out: [number, number] }) => {
    const p = at(e.at);
    const out = way(e.out);
    const side = { x: -out.y, y: out.x };
    const corner = (k: number, d: number) => ({ x: p.x + side.x * half * k + out.x * d, y: p.y + side.y * half * k + out.y * d });
    return { at: p, out, landing: [corner(-1, 0), corner(1, 0), corner(1, STAIR_LANDING_FT), corner(-1, STAIR_LANDING_FT)] };
  };
  return {
    pieces: plan.pieces.map((piece) => piece.map(at)),
    below: plan.below.map(at),
    foot: end(plan.foot),
    head: end(plan.head),
  };
}

/**
 * Which sides a stair's bottom steps flare out to (left of its foot, then right, unmirrored):
 * those with no wall in the way; if `flare`, as if it had them.
 */
export function stairFlareSides(floor: Floor, f: Fixture, flare = f.flare): [boolean, boolean] {
  if (!flare || !isStair(f.kind) || f.kind === "stair-spiral") return [false, false];
  const flip = f.mirrored ? -1 : 1;
  const walls = floor.walls.flatMap((w) => {
    if (isRoomLine(w)) return [];
    const [a, b] = wallEnds(floor, w);
    return a && b ? [wallPolygon(a, b, w.thickness)] : [];
  });
  const open = (i: number) => {
    const { fills } = stairPlan({ ...f, flare }, [i === 0, i === 1]).flares;
    const shapes = fills.map((poly) => poly.map(([u, v]) => fixturePoint(f, u * flip, v)));
    return shapes.length > 0 && !shapes.some((s) => walls.some((w) => convexOverlap(s, w)));
  };
  return [open(0), open(1)];
}

/**
 * A stair climbed the other way, on the same footprint. An L turns a quarter turn to do it, so
 * its box's width and depth trade places: what was its second flight is now its first.
 */
export function reverseStairFixture(
  f: Pick<Fixture, "kind" | "rotation" | "mirrored" | "width" | "depth">
): Pick<Fixture, "rotation" | "mirrored" | "width" | "depth"> {
  const next = reverseStair(f);
  const swap = turnsCorner(f.kind);
  return {
    rotation: normalizeDegrees(next.rotation),
    mirrored: next.mirrored,
    width: swap ? f.depth : f.width,
    depth: swap ? f.width : f.depth,
  };
}

/**
 * A stair given more or fewer steps, or (an L or a winder) turning after a different tread:
 * `upper` treads after the turn. Its box changes; its back corner stays put (an L's landing is
 * usually tucked into the corner of two walls, a straight stair's foot is where you come to it),
 * and so does how wide the stair is.
 */
export function stairPatch(
  f: Fixture,
  change: { upper?: number; risers?: number }
): Pick<Fixture, "width" | "depth" | "center" | "risers"> {
  const kind = f.kind as StairKind;
  const risers = stairRisers({ kind, risers: change.risers ?? f.risers });
  const upper = turnsCorner(kind) ? (change.upper ?? stairTurn(f).upper) : undefined;
  const size = stairSizeIn(kind, stairSpanIn(f), { upper, wellIn: Math.round((f.well ?? 0) * 12), risers });
  const [width, depth] = [size.widthIn / 12, size.depthIn / 12];
  const { across, facing } = fixtureAxes(f.rotation);
  const flip = f.mirrored ? -1 : 1;
  const du = ((width - f.width) / 2) * flip;
  const dv = (depth - f.depth) / 2;
  return {
    width,
    depth,
    center: { x: f.center.x + across.x * du + facing.x * dv, y: f.center.y + across.y * du + facing.y * dv },
    risers: risers === defaultRisers(kind) ? undefined : risers,
  };
}

/** A point in the fixture's own coordinates. */
export function toFixtureLocal(f: Pick<Fixture, "center" | "rotation">, p: Point): { u: number; v: number } {
  const { across, facing } = fixtureAxes(f.rotation);
  const dx = p.x - f.center.x;
  const dy = p.y - f.center.y;
  return { u: dx * across.x + dy * across.y, v: dx * facing.x + dy * facing.y };
}

export function pointInFixture(f: Fixture, p: Point, pad = 0): boolean {
  const { u, v } = toFixtureLocal(f, p);
  if (Math.abs(u) > f.width / 2 + pad || Math.abs(v) > f.depth / 2 + pad) return false;
  if (!isStair(f.kind)) return true;
  // Only its treads below the plan's cut: past the break line the flight is overhead, and there's
  // floor under it (and the crook of an L stair is floor too).
  return inLocalPolygon(f.mirrored ? -u : u, v, stairPlan(f).below, pad);
}

/** Whether (u, v) is inside a polygon, or within `pad` of its edges. */
function inLocalPolygon(u: number, v: number, poly: [number, number][], pad: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i];
    const [uj, vj] = poly[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
    if (pad > 0) {
      const du = uj - ui;
      const dv = vj - vi;
      const t = Math.max(0, Math.min(1, ((u - ui) * du + (v - vi) * dv) / (du * du + dv * dv || 1)));
      if (Math.hypot(u - ui - du * t, v - vi - dv * t) <= pad) return true;
    }
  }
  return inside;
}

/** The topmost fixture under a point. */
export function fixtureAt(floor: Floor, p: Point, pad = 0): Fixture | null {
  const stack = fixtureStack(floor.fixtures);
  for (let i = stack.length - 1; i >= 0; i--) {
    if (pointInFixture(stack[i], p, pad)) return stack[i];
  }
  return null;
}

/** Fixtures bottom to top, as drawn and clicked: stairs, then islands, then the rest. */
export function fixtureStack(fixtures: Fixture[]): Fixture[] {
  // Stairs first, then islands: what's under a flight, or set into an island, comes over it.
  const rank = (f: Fixture) => (isStair(f.kind) ? 0 : f.kind === "island" ? 1 : 2);
  if (!fixtures.some((f) => rank(f) < 2)) return fixtures;
  return [...fixtures].sort((a, b) => rank(a) - rank(b));
}

/** Whether `f` is set into `island`: a sink, range or dishwasher with its middle on the island's top. */
export function setInto(f: Fixture, island: Fixture): boolean {
  if (island.kind !== "island" || f.id === island.id || !fixtureType(f.kind).inCounter) return false;
  return pointInFixture(island, f.center, 0.01);
}

/** What's set into an island: it moves, turns and goes with it. */
export function islandContents(fixtures: Fixture[], island: Fixture): Fixture[] {
  return island.kind === "island" ? fixtures.filter((f) => setInto(f, island)) : [];
}

/** Where something set into an island ends up when the island moves from `from` to `to`. */
export function carriedWith(
  f: Pick<Fixture, "center" | "rotation">,
  from: Pick<Fixture, "center" | "rotation">,
  to: Pick<Fixture, "center" | "rotation">
): Pick<Fixture, "center" | "rotation"> {
  const { u, v } = toFixtureLocal(from, f.center);
  return { center: fixturePoint(to, u, v), rotation: rotateDegrees(f.rotation, to.rotation - from.rotation) };
}

function normalizeDegrees(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  // Snap away float dust, so a fixture against a square wall reads as exactly 90°.
  const r = Math.round(d * 1000) / 1000;
  return r === 360 ? 0 : r;
}

export function rotateDegrees(rotation: number, by: number): number {
  return normalizeDegrees(rotation + by);
}

/** The nearest right angle (0, 90, 180 or 270): new fixtures come in square, whatever the last was turned to. */
export function squareDegrees(rotation: number): number {
  return normalizeDegrees(Math.round(rotation / 90) * 90);
}

/** A masonry fireplace's opening (feet): its width less a foot of masonry each side. */
export function fireplaceOpening(width: number): number {
  return Math.max(width - 2, width * 0.5);
}

/** A corner fireplace's opening (feet), across its face: 18" less than it runs down each wall. */
export function cornerFireplaceOpening(leg: number): number {
  return Math.max(leg - 1.5, leg * 0.5);
}

/**
 * A corner fireplace's hearth, in its own coordinates (before any mirroring): a strip along its
 * diagonal face, as wide as the opening and its margins, reaching out into the room.
 */
export function cornerHearthLocal(f: Pick<Fixture, "width" | "depth">): [number, number][] {
  const IN = 1 / 12;
  const face = Math.hypot(f.width, f.depth);
  const half = Math.min(cornerFireplaceOpening(f.width) / 2 + HEARTH_SIDE_IN * IN, face / 2);
  // Along the face (from the back wall's end of it toward the side wall's), and out of it.
  const t = { u: -f.width / face, v: f.depth / face };
  const n = { u: f.depth / face, v: f.width / face };
  const out = HEARTH_FRONT_IN * IN;
  return [
    [-t.u * half, -t.v * half],
    [t.u * half, t.v * half],
    [t.u * half + n.u * out, t.v * half + n.v * out],
    [-t.u * half + n.u * out, -t.v * half + n.v * out],
  ];
}

/**
 * The floor in front of a fire that has to be kept clear: a masonry fireplace's hearth, or the
 * pad a wood stove stands on (from the wall behind it). Null for anything else.
 */
export function fixtureHearth(f: Fixture): Point[] | null {
  const D = f.depth / 2;
  const IN = 1 / 12;
  const rect = (u0: number, v0: number, u1: number, v1: number) =>
    [fixturePoint(f, u0, v0), fixturePoint(f, u1, v0), fixturePoint(f, u1, v1), fixturePoint(f, u0, v1)];
  if (f.kind === "fireplace") {
    const half = fireplaceOpening(f.width) / 2 + HEARTH_SIDE_IN * IN;
    return rect(-half, D, half, D + HEARTH_FRONT_IN * IN);
  }
  if (f.kind === "corner-fireplace") {
    const flip = f.mirrored ? -1 : 1;
    return cornerHearthLocal(f).map(([u, v]) => fixturePoint(f, u * flip, v));
  }
  if (f.kind === "wood-stove") {
    const half = f.width / 2 + STOVE_PAD_SIDE_IN * IN;
    return rect(-half, -D - wallGap(f.kind), half, D + STOVE_PAD_FRONT_IN * IN);
  }
  return null;
}

export type FlipAxis = "horizontal" | "vertical";

/**
 * A fixture mirrored across the screen's vertical (horizontal flip) or horizontal (vertical flip)
 * axis through its center: it turns to the mirror angle, and its drawing is mirrored too (a
 * tub's drain changes ends).
 */
export function flipFixture(f: Pick<Fixture, "rotation" | "mirrored">, axis: FlipAxis): Pick<Fixture, "rotation" | "mirrored"> {
  return {
    rotation: normalizeDegrees(axis === "horizontal" ? -f.rotation : 180 - f.rotation),
    mirrored: !f.mirrored,
  };
}

/** Whether a fixture's back is up against a wall's face (within an inch, past any standoff). */
export function backAgainstWall(floor: Floor, f: Fixture): boolean {
  return wallBehind(floor, f) !== null;
}

/**
 * The wall a fixture's back is up against (within an inch, past any standoff), and how far its
 * back is from the wall's centerline (feet). Null if it isn't against one.
 */
export function wallBehind(floor: Floor, f: Fixture): { wall: Wall; distance: number } | null {
  const back = fixturePoint(f, 0, -f.depth / 2);
  const reach = wallGap(f.kind) + 1 / 12;
  let best: { wall: Wall; distance: number } | null = null;
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue;
    const [a, b] = wallEnds(floor, wall);
    if (!a || !b) continue;
    const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (len2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((back.x - a.x) * (b.x - a.x) + (back.y - a.y) * (b.y - a.y)) / len2));
    const d = Math.hypot(back.x - (a.x + (b.x - a.x) * t), back.y - (a.y + (b.y - a.y) * t));
    if (d <= wall.thickness / 2 + reach && (!best || d < best.distance)) best = { wall, distance: d };
  }
  return best;
}

/** Fires built of masonry, with a chimney of their own: a masonry fireplace or an inglenook. */
export function isMasonryFire(kind: FixtureKind): boolean {
  return kind === "fireplace" || kind === "inglenook";
}

/**
 * How far (feet) a masonry fire is set back into the wall behind it: in thick stone, about half
 * the wall's depth (stopping an inch short of its middle), the firebox cut into the stone. None
 * in other walls.
 */
export function masonryRecess(kind: FixtureKind, wall: Pick<Wall, "build" | "thickness">): number {
  if (!isMasonryFire(kind) || wallBuild(wall) !== "stone") return 0;
  return Math.max(0, wall.thickness / 2 - 1 / 12);
}

/** The stone wall a masonry fire is set back into, if it is. */
export function stoneBehind(floor: Floor, f: Fixture): Wall | null {
  if (!isMasonryFire(f.kind)) return null;
  const behind = wallBehind(floor, f);
  return behind && masonryRecess(f.kind, behind.wall) > 0 ? behind.wall : null;
}

/** How far an outside chimney stands out past the wall's outside face (feet): 2'. */
export const CHIMNEY_OUT_FT = 2;

/**
 * A masonry fireplace's chimney standing outside the house: brick from the fireplace's back,
 * through the wall behind it, out past the wall's far face. In the fireplace's own coordinates
 * (v back from its middle, as fixturePoint takes them): masonry from v = -depth/2 back to
 * `far`, the stretch outside the wall from `outside` to `far`, and the flue liner (feet across
 * and deep) in the middle of that.
 */
export type OutsideChimney = { outside: number; far: number; flue: { width: number; depth: number } };

/**
 * Where a masonry fireplace's chimney stands outside: set so, or, by default, when the wall
 * behind it is an exterior wall (a fireplace on an outside wall is built with its chimney out
 * past it). Null when it rises inside, has no wall behind it, or shares one back to back.
 */
export function outsideChimney(floor: Floor, f: Fixture, shared?: boolean): OutsideChimney | null {
  if (!isMasonryFire(f.kind) || f.chimney === "inside" || shared) return null;
  const behind = wallBehind(floor, f);
  if (!behind) return null;
  if (f.chimney !== "outside" && behind.wall.type !== "exterior") return null;
  const D = f.depth / 2;
  const outside = -D - behind.distance - behind.wall.thickness / 2;
  // A 13x13 liner for a 36" opening, 13x18 for wider ones, its long side along the wall.
  const flue = fireplaceOpening(f.width) <= 3 + 1e-6 ? { width: 13 / 12, depth: 13 / 12 } : { width: 18 / 12, depth: 13 / 12 };
  return { outside, far: outside - CHIMNEY_OUT_FT, flue };
}

/**
 * Whether a flip makes sense: not for a column, and not one that would turn a fixture backed
 * onto a wall round to face it.
 */
export function canFlipFixture(floor: Floor, f: Fixture, axis: FlipAxis): boolean {
  // A corner fireplace fits its corner one way only.
  if (fixtureType(f.kind).category === "structure" || fixtureType(f.kind).corner || isPlant(f.kind)) return false;
  if (!backAgainstWall(floor, f)) return true;
  const { facing } = fixtureAxes(f.rotation);
  return Math.abs(axis === "horizontal" ? facing.x : facing.y) < 0.5;
}

/** Fires built against a wall, which line up with one behind it to share a chimney or a chase. */
export function sharesChimney(kind: FixtureKind): boolean {
  return kind === "fireplace" || kind === "gas-fireplace";
}

/**
 * A masonry fireplace back to back with another: the two are one mass of masonry, through the
 * wall between them, around a shared chimney.
 */
export type SharedChimney = {
  partner: Fixture;
  /** Where their backs overlap, across this one (feet from its middle, before any mirroring). */
  from: number;
  to: number;
  /** How far apart their backs are: the wall between them. */
  through: number;
  /** One of each pair leads: it draws the masonry between them, and both hatch from its middle. */
  leads: boolean;
};

/** The widest wall two fireplaces can share a chimney through (feet), with a little to spare. */
const CHIMNEY_WALL_MAX_FT = 13 / 12;

/** Each masonry fireplace that's back to back with another, by id. */
export function sharedChimneys(fixtures: Fixture[]): Map<string, SharedChimney> {
  const fires = fixtures.filter((f) => f.kind === "fireplace");
  const candidates: { a: Fixture; b: Fixture; overlap: number; through: number }[] = [];
  for (let i = 0; i < fires.length; i++) {
    for (let j = i + 1; j < fires.length; j++) {
      const a = fires[i];
      const b = fires[j];
      const mine = fixtureAxes(a.rotation);
      const theirs = fixtureAxes(b.rotation).facing;
      if (mine.facing.x * theirs.x + mine.facing.y * theirs.y > -0.999) continue;
      const { u, v } = toFixtureLocal(a, fixturePoint(b, 0, -b.depth / 2));
      const through = -a.depth / 2 - v;
      if (through < -0.01 || through > CHIMNEY_WALL_MAX_FT) continue;
      const overlap = Math.min(a.width / 2, u + b.width / 2) - Math.max(-a.width / 2, u - b.width / 2);
      if (overlap >= 1) candidates.push({ a, b, overlap, through: Math.max(0, through) });
    }
  }
  const shared = new Map<string, SharedChimney>();
  for (const { a, b, through } of candidates.sort((x, y) => y.overlap - x.overlap)) {
    if (shared.has(a.id) || shared.has(b.id)) continue;
    const span = (f: Fixture, other: Fixture) => {
      const u = toFixtureLocal(f, other.center).u;
      return { from: Math.max(-f.width / 2, u - other.width / 2), to: Math.min(f.width / 2, u + other.width / 2) };
    };
    shared.set(a.id, { partner: b, ...span(a, b), through, leads: true });
    shared.set(b.id, { partner: a, ...span(b, a), through, leads: false });
  }
  return shared;
}

// ---------------------------------------------------------------------------------------------
// Placement

/**
 * How near a fixture's end must come to a wall or fixture beside it to be pulled up against it,
 * at any zoom.
 */
const CORNER_PULL_FT = 9 / 12;

/**
 * Where a column goes: on a corner where walls meet, if it's near one; on a wall's centerline,
 * squared to it, if it's over one; otherwise where it's wanted.
 */
function placeColumn(floor: Floor, spec: Spec, desired: Point, tolerance: number): FixturePlacement {
  const reach = Math.max(tolerance * 1.5, spec.width / 2);
  const angleOf = (a: Point, b: Point) => normalizeDegrees((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 90;
  let best: { d: number; at: Point; wallId: string; rotation: number } | null = null;
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue; // nothing to stand against
    const a = floor.nodes[wall.startNodeId]?.point;
    const b = floor.nodes[wall.endNodeId]?.point;
    if (!a || !b) continue;
    for (const end of [a, b]) {
      const d = Math.hypot(desired.x - end.x, desired.y - end.y);
      if (d <= reach && (!best || d < best.d)) best = { d, at: end, wallId: wall.id, rotation: angleOf(a, b) };
    }
  }
  if (best) return { center: best.at, rotation: best.rotation, wallId: best.wallId };
  let onWall: { d: number; at: Point; wallId: string; rotation: number } | null = null;
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue; // nothing to stand against
    const [a, b] = wallEnds(floor, wall);
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) continue;
    const t = ((desired.x - a.x) * (b.x - a.x) + (desired.y - a.y) * (b.y - a.y)) / (len * len);
    if (t < 0 || t > 1) continue;
    const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const d = Math.hypot(desired.x - at.x, desired.y - at.y);
    if (d <= wall.thickness / 2 + tolerance && (!onWall || d < onWall.d)) onWall = { d, at, wallId: wall.id, rotation: angleOf(a, b) };
  }
  if (onWall) return { center: onWall.at, rotation: onWall.rotation, wallId: onWall.wallId };
  return { center: desired, rotation: spec.rotation, wallId: null };
}

export type FixturePlacement = {
  center: Point;
  rotation: number;
  /** The wall its back is against (or the island it's set into), if any. */
  wallId: string | null;
  /** Set when fitting it in mirrors it: an L stair, to put its landing in the corner it's beside. */
  mirrored?: boolean;
  /** Set when it has to shrink to fit: a sink in an angled corner. */
  size?: { width: number; depth: number };
};

type Spec = Pick<Fixture, "kind" | "width" | "depth" | "rotation"> & { mirrored?: boolean };

/**
 * How far a fixture keeps its center from things beside it: half its width, but a toilet needs
 * its code clearance either side.
 */
export function sideReach(kind: FixtureKind, width: number): number {
  if (kind === "toilet") return Math.max(width / 2, TOILET_SIDE_CLEARANCE_IN / 12);
  return width / 2 + wallGap(kind);
}

/** Feet a fixture stands off the wall behind it (and beside it): only a freestanding tub does. */
export function wallGap(kind: FixtureKind): number {
  return (fixtureType(kind).wallGapIn ?? 0) / 12;
}

/**
 * Where a fixture goes with its center wanted at `desired`. Near a wall, its back goes flat
 * against the wall's face (a freestanding tub keeps a little off it, and off walls beside it), facing into the room on the cursor's side (never out of the house); then it slides along the
 * wall to sit snug against a wall or fixture beside it, or centered in an alcove it just fits.
 * A toilet keeps its code clearance from whatever's beside it instead of touching it. Away from
 * walls (or with `free`), it stays where it's put, turned as it was.
 */
/**
 * A run's angled corner the cursor is in, if any: what's set into it (a corner sink) goes there
 * at 45°, its front on the cut, its back toward the corner.
 */
function angledCornerAt(floor: Floor, p: Point): ((spec: Spec) => FixturePlacement) | null {
  for (const counter of floor.counters) {
    if (counter.kind !== "base") continue;
    for (const k of angledCorners(counter)) {
      // In the cabinet behind the cut: within a counter's depth of it, back toward the corner.
      const back = (k.mid.x - p.x) * k.facing.x + (k.mid.y - p.y) * k.facing.y;
      const across = Math.abs((p.x - k.mid.x) * k.facing.y - (p.y - k.mid.y) * k.facing.x);
      const half = Math.hypot(k.b.x - k.a.x, k.b.y - k.a.y) / 2;
      if (back < -0.25 || back > counter.depth + 0.5 || across > half + 0.75) continue;
      return (spec) => {
        // Its facing out of the cut; rotation's facing is (−sin, cos).
        const rotation = (Math.atan2(-k.facing.x, k.facing.y) * 180) / Math.PI;
        // The biggest square that fits between the walls behind it and the run's front edges
        // either side of the cut: set back from the cut by `t`, it has the cut's width plus 2t
        // in front, and twice its distance from the corner behind.
        const corner = counter.points[k.index];
        const reach = (k.mid.x - corner.x) * k.facing.x + (k.mid.y - corner.y) * k.facing.y;
        const half = Math.hypot(k.b.x - k.a.x, k.b.y - k.a.y) / 2;
        const size = Math.min(spec.width, Math.max(1, (reach + half) / 2 - 1 / 12));
        const t = Math.max(1 / 12, size / 2 - half);
        const inset = t + size / 2;
        return {
          center: { x: k.mid.x - k.facing.x * inset, y: k.mid.y - k.facing.y * inset },
          rotation: (Math.round(rotation * 1000) / 1000 + 360) % 360,
          wallId: counter.id,
          size: { width: size, depth: size },
        };
      };
    }
  }
  return null;
}

export function placeFixture(
  floor: Floor,
  spec: Spec,
  desired: Point,
  opts: { tolerance: number; free?: boolean; excludeId?: string }
): FixturePlacement {
  const floating = { center: desired, rotation: spec.rotation, wallId: null };
  const type = fixtureType(spec.kind);
  if (type.category === "structure") return opts.free ? floating : placeColumn(floor, spec, desired, opts.tolerance);
  if (opts.free || type.freeStanding) return floating;
  if (type.inCounter) {
    const islands = floor.fixtures.filter((o) => o.kind === "island" && o.id !== opts.excludeId);
    const island = islands.reverse().find((o) => pointInFixture(o, desired, opts.tolerance / 2));
    if (island) return placeInIsland(floor, spec, island, desired, opts);
    // Only a sink goes in an angled corner: that's what the diagonal cabinet is for.
    const corner = spec.kind === "sink" ? angledCornerAt(floor, desired) : null;
    if (corner) return corner(spec);
  }
  const { width, depth } = spec;
  let gap = wallGap(spec.kind);

  // The wall it backs onto: the one nearest the cursor, which stands in for its center.
  type Candidate = { wallId: string; start: Point; dir: Point; facing: Point; len: number; half: number; along: number; score: number };
  let best: Candidate | null = null;
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue; // nothing to stand against
    const [start, end] = wallEnds(floor, wall);
    if (!start || !end) continue;
    const len = Math.hypot(end.x - start.x, end.y - start.y);
    if (len < 1e-6) continue;
    const dir = { x: (end.x - start.x) / len, y: (end.y - start.y) / len };
    const normal = { x: -dir.y, y: dir.x };
    const rel = { x: desired.x - start.x, y: desired.y - start.y };
    const along = rel.x * dir.x + rel.y * dir.y;
    const across = rel.x * normal.x + rel.y * normal.y;
    if (along < -opts.tolerance || along > len + opts.tolerance) continue;
    const half = wall.thickness / 2;
    const off = Math.abs(across) - half;
    // Built-in things belong against a wall, so they're taken to one from anywhere within their
    // depth of it. Furniture often stands out in the room (a sofa floating, an armchair angled),
    // so it backs onto a wall only once its back is brought within about 6" of it.
    const within =
      type.category === "furniture" ? gap + depth / 2 + Math.max(opts.tolerance * 1.5, 6 / 12) : gap + depth + opts.tolerance;
    if (off > within) continue;
    // The nearest wall. (Not the one whose distance best suits the fixture's depth: in a corner
    // that's as often the wall beside it, and it would swing round to face that one.)
    const score = off;
    if (!best || score < best.score) {
      const side = across < 0 ? -1 : 1;
      // Fixtures go indoors: not against the outside face of a wall that has a room within.
      const at = { x: start.x + dir.x * Math.min(Math.max(along, 0), len), y: start.y + dir.y * Math.min(Math.max(along, 0), len) };
      const probe = (sign: number) => ({ x: at.x + normal.x * sign * (half + 0.1), y: at.y + normal.y * sign * (half + 0.1) });
      if (!roomAt(floor, probe(side)) && roomAt(floor, probe(-side))) continue;
      best = { wallId: wall.id, start, dir, facing: { x: normal.x * side, y: normal.y * side }, len, half, along, score };
    }
  }
  if (!best) return floating;

  const { dir, facing, len, half } = best;
  // A fireplace in a thick stone wall is built back into it.
  const behindWall = floor.walls.find((w) => w.id === best.wallId);
  if (behindWall) gap -= masonryRecess(spec.kind, behindWall);
  const rotation = normalizeDegrees((Math.atan2(-facing.x, facing.y) * 180) / Math.PI);
  // The wall's face, where along = 0.
  const origin = { x: best.start.x + facing.x * half, y: best.start.y + facing.y * half };
  let c = Math.min(Math.max(best.along, 0), len);

  // Whatever stands beside it, as spans along the wall: walls running out from this one, and
  // other fixtures (a toilet's with its clearance), wherever they cut across the strip of floor
  // it stands on.
  const reach = sideReach(spec.kind, width);
  const spans: { lo: number; hi: number }[] = [];
  const wallSpans: { lo: number; hi: number }[] = [];
  const project = (pts: Point[]) => {
    const us = pts.map((p) => (p.x - origin.x) * dir.x + (p.y - origin.y) * dir.y);
    const vs = pts.map((p) => (p.x - origin.x) * facing.x + (p.y - origin.y) * facing.y);
    if (Math.max(...vs) <= gap + 0.01 || Math.min(...vs) >= gap + depth - 0.01) return null;
    return { lo: Math.min(...us), hi: Math.max(...us) };
  };
  for (const wall of floor.walls) {
    if (isRoomLine(wall)) continue; // nothing to stand against
    if (wall.id === best.wallId) continue;
    const [a, b] = wallEnds(floor, wall);
    if (!a || !b) continue;
    const span = project(wallPolygon(a, b, wall.thickness));
    if (span) spans.push(span);
    if (span) wallSpans.push(span);
  }
  // Counter runs, for what stands beside them (a fridge at the end of one). What's set into a
  // run (a sink, a range) goes right in, but still not into the corner of an L, where the other
  // leg's cabinets are: only runs along this wall let it in.
  for (const counter of floor.counters) {
    if (!standsOnFloor(counter.kind)) continue;
    for (const piece of counterPieces(counter)) {
      const run = { x: piece[1].x - piece[0].x, y: piece[1].y - piece[0].y };
      const along = Math.abs(run.x * dir.y - run.y * dir.x) < 0.1 * Math.hypot(run.x, run.y);
      // (A fridge goes in too: dropped on a run, the run's cut to make room for it.)
      if (along && ((type.inCounter && counter.kind === "base") || (cutsCounters(spec.kind) && isCabinet(counter.kind)))) continue;
      const span = project(piece);
      if (span) spans.push(span);
    }
  }
  for (const other of floor.fixtures) {
    if (other.id === opts.excludeId) continue;
    const span = project(fixtureCorners(other));
    if (!span) continue;
    if (other.kind === "toilet") {
      // Keep clear of a toilet's elbow room, measured from its centerline.
      const mid = ((other.center.x - origin.x) * dir.x + (other.center.y - origin.y) * dir.y);
      const r = TOILET_SIDE_CLEARANCE_IN / 12;
      spans.push({ lo: Math.min(span.lo, mid - r), hi: Math.max(span.hi, mid + r) });
    } else {
      spans.push(span);
    }
  }

  let lo = -Infinity;
  let hi = Infinity;
  for (const s of spans) {
    // Something it's standing right in (a wall it would straddle) is no guide to either side.
    if (s.lo < c && s.hi > c && s.hi - s.lo > 2 * reach) continue;
    if ((s.lo + s.hi) / 2 < c) lo = Math.max(lo, s.hi);
    else hi = Math.min(hi, s.lo);
  }
  // Fixtures belong snug in corners, so they're pulled in once their end comes within 9" (⌘
  // places one freely); a space it nearly fits, like a tub's alcove, takes it centered. Both by a
  // set distance, not the snap tolerance, which grows zoomed out: a fixture would jump a couple
  // of feet into a corner.
  const pull = CORNER_PULL_FT;
  let snug: "lo" | "hi" | null = null;
  if (Number.isFinite(lo) && Number.isFinite(hi) && hi - lo < 2 * reach + 2 * CORNER_PULL_FT) {
    c = (lo + hi) / 2;
  } else {
    // Toward whichever side it's nearer.
    const toLo = c - reach - lo;
    const toHi = hi - (c + reach);
    if (toLo < pull && toLo <= toHi) {
      c = lo + reach;
      snug = "lo";
    } else if (toHi < pull) {
      c = hi - reach;
      snug = "hi";
    }
  }
  // Not pulled into a corner, it settles centered on the wall when it's near the middle: the
  // stretch of face between the walls either side (a bed on a bedroom wall, a range or a sofa).
  if (!snug && !type.corner && !type.landingCorner) {
    let wallLo = 0;
    let wallHi = len;
    for (const s of wallSpans) {
      if (s.lo < c && s.hi > c && s.hi - s.lo > 2 * reach) continue;
      if ((s.lo + s.hi) / 2 < c) wallLo = Math.max(wallLo, s.hi);
      else wallHi = Math.min(wallHi, s.lo);
    }
    const middle = (wallLo + wallHi) / 2;
    const fits = middle - reach >= lo - 1e-6 && middle + reach <= hi + 1e-6;
    if (fits && Math.abs(c - middle) <= Math.max(Math.min(opts.tolerance * 1.5, CORNER_PULL_FT), 4 / 12)) c = middle;
  }

  // An L stair pulled into a corner puts its landing there: neither its foot nor its head can
  // be boxed in. Its landing is at its own left, which mirroring swaps.
  let mirrored: boolean | undefined;
  if (type.landingCorner && snug) {
    const leftIsLo = facing.y * dir.x - facing.x * dir.y > 0;
    const landingAtLo = leftIsLo !== Boolean(spec.mirrored);
    if (landingAtLo !== (snug === "lo")) mirrored = !spec.mirrored;
  }

  // An L put down new, snug in a corner, has its return there, along the other wall. (One being
  // moved keeps the way round it was flipped to.)
  if (type.lLegIn && snug && !opts.excludeId) {
    const leftIsLo = facing.y * dir.x - facing.x * dir.y > 0;
    mirrored = (snug === "lo") !== leftIsLo;
  }

  // A fireplace lines up with one backed onto the other side of the wall, to share its chimney,
  // when it's put down near enough opposite it and there's room for it there.
  if (sharesChimney(spec.kind)) {
    const wanted = Math.min(Math.max(best.along, 0), len);
    let nearest = pull;
    for (const other of floor.fixtures) {
      if (other.id === opts.excludeId || !sharesChimney(other.kind)) continue;
      const theirs = fixtureAxes(other.rotation).facing;
      if (theirs.x * facing.x + theirs.y * facing.y > -0.999) continue;
      const back = fixturePoint(other, 0, -other.depth / 2);
      const behind = (back.x - origin.x) * facing.x + (back.y - origin.y) * facing.y;
      if (Math.abs(behind + 2 * half) > 1.5 / 12) continue;
      const at = (back.x - origin.x) * dir.x + (back.y - origin.y) * dir.y;
      const off = Math.abs(at - wanted);
      if (off >= nearest || at < 0 || at > len || at - reach < lo - 1e-6 || at + reach > hi + 1e-6) continue;
      nearest = off;
      c = at;
    }
  }

  // What's built into a corner goes to the nearer one along this wall, however far, and turns
  // to put its square corner there (its own left: so a quarter turn on if the corner's to its
  // right).
  let turned = rotation;
  if (type.corner) {
    let wallLo = -Infinity;
    let wallHi = Infinity;
    for (const s of wallSpans) {
      if (s.lo < c && s.hi > c && s.hi - s.lo > 2 * reach) continue;
      if ((s.lo + s.hi) / 2 < c) wallLo = Math.max(wallLo, s.hi);
      else wallHi = Math.min(wallHi, s.lo);
    }
    const toLo = c - reach - wallLo;
    const toHi = wallHi - (c + reach);
    if (Number.isFinite(toLo) || Number.isFinite(toHi)) {
      const atLo = toLo <= toHi;
      c = atLo ? wallLo + reach : wallHi - reach;
      // Its own left runs with the wall when it faces the wall's +normal side, against it otherwise.
      const leftIsLo = facing.y * dir.x - facing.x * dir.y > 0;
      if (atLo !== leftIsLo) turned = rotateDegrees(rotation, 90);
    }
  }

  return {
    center: {
      x: origin.x + dir.x * c + facing.x * (gap + depth / 2),
      y: origin.y + dir.y * c + facing.y * (gap + depth / 2),
    },
    rotation: turned,
    wallId: best.wallId,
    ...(mirrored !== undefined && { mirrored }),
  };
}

/**
 * Where a sink, range or dishwasher goes in an island: square to it, with its front flush to the
 * long side the cursor is nearer, facing out of it (across the middle of an island too shallow
 * to give it a back). It slides along to where it's wanted, but settles snug beside anything
 * else set in, or in the middle when it's near there.
 */
function placeInIsland(
  floor: Floor,
  spec: Spec,
  island: Fixture,
  desired: Point,
  opts: { tolerance: number; excludeId?: string }
): FixturePlacement {
  const { u, v } = toFixtureLocal(island, desired);
  const side = v < 0 ? -1 : 1;
  const hw = island.width / 2;
  const half = spec.width / 2;
  const cv = island.depth - spec.depth < 2 / 12 ? 0 : side * (island.depth - spec.depth) / 2;
  const rotation = rotateDegrees(island.rotation, side > 0 ? 0 : 180);

  // Others set into it, where they'd stand in its way, as spans along it.
  let lo = -hw;
  let hi = hw;
  for (const other of floor.fixtures) {
    if (other.id === opts.excludeId || !setInto(other, island)) continue;
    const local = fixtureCorners(other).map((p) => toFixtureLocal(island, p));
    const vs = local.map((p) => p.v);
    if (Math.max(...vs) <= cv - spec.depth / 2 + 0.01 || Math.min(...vs) >= cv + spec.depth / 2 - 0.01) continue;
    const us = local.map((p) => p.u);
    const span = { lo: Math.min(...us), hi: Math.max(...us) };
    if ((span.lo + span.hi) / 2 < u) lo = Math.max(lo, span.hi);
    else hi = Math.min(hi, span.lo);
  }

  let c: number;
  if (hi - lo <= spec.width) {
    // No room beside the others: still on the island, in the gap as near as it'll go.
    c = Math.min(Math.max((lo + hi) / 2, -hw + half), hw - half);
  } else {
    c = Math.min(Math.max(u, lo + half), hi - half);
    const pull = CORNER_PULL_FT;
    const byLo = lo > -hw && c - half - lo < pull;
    const byHi = hi < hw && hi - (c + half) < pull;
    if (byLo && (!byHi || c - half - lo <= hi - (c + half))) c = lo + half;
    else if (byHi) c = hi - half;
    else if (Math.abs(c) < pull && lo <= -half && hi >= half) c = 0;
  }
  return { center: fixturePoint(island, c, cv), rotation, wallId: island.id };
}

/**
 * A fixture made another kind or size, keeping its back where it was. One that sat snapped in
 * place against a wall is fitted in again, so a longer tub still sits snug in its alcove.
 */
export function reshapeFixture(
  floor: Floor,
  f: Fixture,
  next: Pick<Fixture, "kind" | "width" | "depth">,
  tolerance: number
): Pick<Fixture, "kind" | "width" | "depth" | "center" | "rotation"> & { mirrored?: boolean } {
  const back = fixturePoint(f, 0, -f.depth / 2);
  const { facing } = fixtureAxes(f.rotation);
  const center = { x: back.x + (facing.x * next.depth) / 2, y: back.y + (facing.y * next.depth) / 2 };
  const was = placeFixture(floor, f, f.center, { tolerance, excludeId: f.id });
  const snapped =
    was.wallId !== null &&
    Math.hypot(was.center.x - f.center.x, was.center.y - f.center.y) < 0.02 &&
    Math.abs(was.rotation - f.rotation) < 0.01;
  if (!snapped) return { ...next, center, rotation: f.rotation };
  const placed = placeFixture(floor, { ...next, rotation: f.rotation, mirrored: f.mirrored }, center, { tolerance, excludeId: f.id });
  return { ...next, center: placed.center, rotation: placed.rotation, ...(placed.mirrored !== undefined && { mirrored: placed.mirrored }), ...placed.size };
}
