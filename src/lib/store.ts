import { nanoid } from "nanoid";
import { create, type StateCreator, type StoreApi } from "zustand";
import type {
  Counter,
  CounterKind,
  DoorStyle,
  Fixture,
  FixtureKind,
  Floor,
  FloorFinish,
  Opening,
  Outdoor,
  OutdoorKind,
  OutdoorMaterial,
  Note,
  NoteSize,
  Point,
  SketchStroke,
  Tool,
  WallBuild,
  WallType,
  WindowStyle,
} from "./types";
import { growOutward } from "./wallGrow";
import { DEFAULT_PATH_WIDTH_IN, OUTDOOR_KINDS, PATH_WIDTHS_IN, SURFACE_KINDS, type SurfaceKind } from "./outdoors";
import { DEFAULT_LAYERS, type LayerId, type LayerState } from "./layers";
import type { SnapTarget } from "./geometry";
import {
  deleteWall as deleteWallOp,
  joinSeries,
  deleteWalls as deleteWallsOp,
  detectRooms,
  joinCorner as joinCornerOp,
  moveNodes as moveNodesOp,
  extrudeWall as extrudeWallOp,
  type ExtrudeIds,
  placeWall as placeWallOp,
  stretchPlan as stretchPlanOp,
  weldFloor,
} from "./planOps";
import {
  LEGACY_BUILDS,
  WALL_BUILDS,
  WALL_KINDS,
  WALL_MATERIALS,
  classifyWalls,
  defaultThicknessIn,
  restyleWall,
  thicknessOptionsIn,
  wallBuild,
  type WallKind,
  type WallMaterial,
  type WallPick,
} from "./wallTypes";
import { reseatOnMovedWalls } from "./reseat";
import { copyItems, pasteItems, pasteOffset, type Clip } from "./clipboard";
import { DEFAULT_DOOR_WIDTH_IN, DEFAULT_WINDOW_WIDTH_IN, GARAGE_DOOR_WIDTHS_IN } from "./catalog";
import { outwardSide } from "./openingPlacement";
import { guessSite, readSite, today, type Site } from "./sun";
import {
  DEFAULT_FIXTURE_SIZES,
  DEFAULT_PLACING_KINDS,
  FIXTURE_TYPES,
  PLACING_CATEGORIES,
  carriedWith,
  cutsCounters,
  fixtureCorners,
  fixtureType,
  islandContents,
  squareDegrees,
  type FixtureSize,
  type PlacingCategory,
} from "./fixtures";
import { cutRun, isCabinet } from "./counters";

export const DEFAULT_WALL_THICKNESS = 0.5; // feet (6")
const DEFAULT_GRID_SIZE = 1 / 12; // feet (1"), matches the grid's inch subdivisions
export const DEFAULT_DOOR_WIDTH = DEFAULT_DOOR_WIDTH_IN / 12; // feet: a standard 2'-8" interior door
export const DEFAULT_WINDOW_WIDTH = DEFAULT_WINDOW_WIDTH_IN / 12; // feet

const HISTORY_LIMIT = 200;

/**
 * Joins up walls left touching but unconnected (see weldFloor), then re-types them, since newly
 * found rooms can turn an outside wall into an inside one. Same floor back if nothing changed.
 */
function settleFloor(floor: Floor): Floor {
  const welded = weldFloor(floor);
  return welded === floor ? floor : classifyWalls(welded);
}

/** What a new floor is called: "Floor 2" and up above the ground floor, "Basement" below it. */
function floorName(level: number): string {
  if (level === 0) return "Ground Floor";
  if (level > 0) return `Floor ${level + 1}`;
  return level === -1 ? "Basement" : `Basement ${-level}`;
}

function createFloor(name: string, level: number): Floor {
  return { id: nanoid(), name, level, nodes: {}, walls: [], rooms: [], openings: [], fixtures: [], counters: [] };
}

function mapActiveFloor(floors: Floor[], activeFloorId: string, fn: (floor: Floor) => Floor): Floor[] {
  return floors.map((f) => (f.id === activeFloorId ? fn(f) : f));
}

/**
 * A point in undo history: the whole plan, plus which floor the change was made on, so
 * undoing an edit on another floor takes you to that floor and you can see what changed.
 */
type Snapshot = { floors: Floor[]; activeFloorId: string; northAngle: number };

function snapshot(state: Pick<PlanState, "floors" | "activeFloorId" | "northAngle">, activeFloorId = state.activeFloorId): Snapshot {
  return { floors: state.floors, activeFloorId, northAngle: state.northAngle };
}

/** Degrees in [0, 360). */
function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export type PlanState = {
  floors: Floor[];
  activeFloorId: string;
  /**
   * Which way north points on the page, in degrees clockwise from straight up. One value for
   * the whole house: every floor shares the same site.
   */
  northAngle: number;
  /** The save format the open plan was brought up to when it was loaded (see FORMAT_VERSION). */
  format: number;

  past: Snapshot[];
  future: Snapshot[];

  tool: Tool;
  showGrid: boolean;
  gridSize: number; // feet
  showFloorBelow: boolean;
  /** Which parts of the drawing are shown, and which are locked against edits. */
  layers: Record<LayerId, LayerState>;
  showNorthArrow: boolean;
  /** Where the house is, for the sun study. Null until the study is first opened. */
  site: Site | null;
  /** The sun study's day of the year (1 to 365) and time (minutes past midnight). */
  sunStudy: { day: number; minutes: number };
  /** Whether the sun study is showing. Not saved: a plan opens as a plain drawing. */
  sunOn: boolean;
  /** What the Garage and Landscape tools were last on, to come back to. Not saved. */
  lastGarage: GaragePick;
  lastLandscape: LandscapePick;
  /** Plan issues the user has said are fine as they are (see checks.ts), by issue id. */
  ignoredIssues: string[];
  /** Whether problems are marked on the drawing with revision clouds. */
  showIssueMarkers: boolean;

  zoom: number;
  pan: Point;

  selectedWallId: string | null;
  selectedOpeningId: string | null;
  selectedRoomId: string | null;
  selectedFixtureId: string | null;
  selectedCounterId: string | null;
  /** A patio, deck, porch or path. */
  selectedOutdoorId: string | null;
  /** A note lettered on the plan. */
  selectedNoteId: string | null;
  /** What's picked with the Multi-select tool. */
  multiSelection: MultiSelection;
  /** What was last copied or cut, ready to paste: on any floor, or into another plan. */
  clipboard: Clip | null;
  /** The kind of door and window the Door and Window tools place next. */
  openingPresets: OpeningPresets;
  /** What the Bath, Appliance and Furniture tools each place next, and the size last used for each kind. */
  fixturePreset: FixturePreset;
  /** What the Counter tool lays next: a run of base or upper cabinets, or an island. */
  counterPreset: CounterPreset;
  /** What the Wall tool draws next: a wall of some build, or a column. */
  wallPreset: WallPreset;
  /** What the Patio tool draws next, what each kind is made of, and how wide a path is. */
  outdoorPreset: OutdoorPreset;
  /** A plan was just opened without a saved view: frame it once the canvas knows its size. */
  fitPending: boolean;
  /** What the Sketch tool does: draw with the pencil, rub out, or letter notes. */
  sketchMode: SketchMode;
  /** How big the Text tool (and the sketch's lettering) letters next. */
  noteSize: NoteSize;
  /**
   * How the sketch is seen against the plan: under it as usual, over a dimmed plan
   * ("see-through", for tracing it with any tool), or on its own (only while sketching).
   */
  sketchView: SketchView;

  /** Swaps in another plan: a fresh start, with no undo history or selection carried over. */
  loadPlan: (plan: PersistedPlan, options?: { fit?: boolean }) => void;
  clearFitPending: () => void;

  // History
  undo: () => void;
  redo: () => void;
  /**
   * Groups every plan change until the matching endBatch() into one undo step. Use it for
   * continuous gestures (dragging a corner fires dozens of moves) and for compound edits
   * (placing a wall can create two nodes, a wall and a room).
   */
  beginBatch: () => void;
  endBatch: () => void;
  /** Runs fn as a single undo step. */
  transact: (fn: () => void) => void;

  // Floor actions
  addFloor: () => void;
  /** Adds a floor under the lowest one: a basement. */
  addFloorBelow: () => void;
  /** Deletes a floor and everything on it; the floors past it close the gap. Not the last one. */
  deleteFloor: (id: string) => void;
  setActiveFloor: (id: string) => void;
  /**
   * Moves a fixture (a stair, say) to the next floor down or up, in the same spot, making that
   * floor if there isn't one. Going down you stay where you are (a stair moved down shows here as
   * the way down); going up you follow it, or it would vanish from view.
   */
  moveFixtureToFloor: (id: string, direction: "below" | "above") => void;

  // Node graph actions
  moveNode: (nodeId: string, point: Point) => void;
  /** Moves several corners at once (e.g. both ends of a dragged wall). Openings stay put. */
  moveNodes: (moves: Record<string, Point>) => void;
  /**
   * Pushes one stretch of a run of walls out sideways, with new walls joining it to the rest
   * (see planOps). `base` is the floor as it was when the drag began; call it again as it goes.
   */
  extrudeWall: (base: Floor, wallId: string, offset: Point, ids: ExtrudeIds) => void;

  // Wall actions
  /**
   * Draws a wall between two snapped points, joining existing corners, splitting walls it meets
   * partway (T-junctions), and creating or dividing rooms. Returns null if nothing was drawn.
   */
  placeWall: (start: SnapTarget, end: SnapTarget) => { endNodeId: string; closedRoom: boolean } | null;
  deleteWall: (id: string) => void;
  /** Takes out the joints where other walls carry straight on from this one, making them one wall. */
  joinWalls: (id: string) => void;
  /**
   * Makes walls another kind (wall, interior wall, half wall...), or builds them of another
   * material or thickness. A wall with a room on one side only grows or shrinks on its outside.
   */
  restyleWalls: (ids: string[], pick: WallPick) => void;
  /**
   * Joins a corner onto another corner or onto a wall (making a T). Rooms are worked out again.
   * Returns false if it can't join there.
   */
  joinCorner: (nodeId: string, target: { nodeId: string } | { wallId: string; point: Point }) => boolean;
  /** Moves every corner past `cut` (feet, on `axis`) by `delta`: how editing a dimension stretches the plan. */
  stretchPlan: (axis: "x" | "y", cut: number, delta: number) => void;

  // Opening actions
  addOpening: (input: Omit<Opening, "id">) => Opening;
  moveOpening: (id: string, offset: number) => void;
  /** Changes an opening's size or style. `offset` keeps it centered where it fits on the wall. */
  updateOpening: (id: string, patch: OpeningPatch) => void;
  /** Doors and casement windows: flip which side it swings into, or which jamb it hinges on. */
  flipDoor: (id: string, what: "swing" | "hinge") => void;
  deleteOpening: (id: string) => void;

  // Fixture actions
  addFixture: (input: Omit<Fixture, "id">) => Fixture;
  /**
   * Cuts the base runs a fridge stands on, making room for it: what's left either side stays
   * (the first piece keeps the run's id). Does nothing for anything else, or if it's clear.
   */
  cutCountersUnder: (fixtureId: string) => void;
  /**
   * An island moved or turned takes what's set into it along: what sits in its outline, or, when
   * given, just `carry` (as when a copy sits right on top of it, sink on sink).
   */
  updateFixture: (id: string, patch: FixturePatch, carry?: string[]) => void;
  deleteFixture: (id: string) => void;

  // Counter actions
  addCounter: (input: Omit<Counter, "id">) => Counter;
  updateCounter: (id: string, patch: Partial<Omit<Counter, "id">>) => void;
  deleteCounter: (id: string) => void;
  addOutdoor: (input: Omit<Outdoor, "id">) => Outdoor;
  updateOutdoor: (id: string, patch: Partial<Omit<Outdoor, "id">>) => void;
  deleteOutdoor: (id: string) => void;

  // Sketch (each floor's own)
  addSketchStroke: (points: Point[]) => void;
  /** Rubs out strokes and the sketch's notes, as one undo step. */
  deleteSketchStrokes: (ids: string[]) => void;
  /** Rubs out the whole sketch on this floor, lettering and all. Undoable. */
  clearSketch: () => void;
  setSketchMode: (mode: SketchMode) => void;

  // Notes
  addNote: (input: Omit<Note, "id">) => Note;
  updateNote: (id: string, patch: Partial<Omit<Note, "id">>) => void;
  deleteNote: (id: string) => void;
  selectNote: (id: string | null) => void;
  setNoteSize: (size: NoteSize) => void;
  /** Sets how the sketch is seen. "only" switches to the Sketch tool; anything but "plan" shows the sketch. */
  setSketchView: (view: SketchView) => void;
  /** ⇧Q: the next view. Sketching, plan → see-through → sketch only; with another tool, plan ↔ see-through. */
  cycleSketchView: () => void;

  // Site
  /** Turns the north arrow (degrees clockwise from up). An undoable plan change. */
  setNorthAngle: (degrees: number) => void;

  // Room actions
  /** Names a room ("Kitchen"). An empty name clears it. */
  renameRoom: (id: string, name: string) => void;
  /** Sets (or, with null, clears) a room's floor finish. */
  setRoomFloor: (id: string, finish: FloorFinish | null) => void;

  // Selection
  selectWall: (id: string | null) => void;
  selectOpening: (id: string | null) => void;
  selectRoom: (id: string | null) => void;
  selectFixture: (id: string | null) => void;
  selectCounter: (id: string | null) => void;
  selectOutdoor: (id: string | null) => void;
  setMultiSelection: (selection: MultiSelection) => void;
  /** Deletes everything in the multi-selection, as one undo step. */
  deleteSelection: () => void;
  /**
   * Copies what's picked (the multi-selection, or else the one wall, fixture or counter
   * selected) to the clipboard. False if there was nothing to copy.
   */
  copySelection: () => boolean;
  /** Copies what's picked, then takes it off the floor, as one undo step. */
  cutSelection: () => boolean;
  /**
   * Pastes the clipboard onto this floor, in the spot it came from unless that's taken (see
   * pasteOffset), and picks it with Multi-select, ready to drag or nudge into place.
   */
  paste: () => boolean;
  /**
   * Puts a copy of what's given right on top of it, changing nothing else (not the selection,
   * not the clipboard): the start of an ⌥-drag, which then carries one of the two away. Returns
   * what was made, and each copy's id by its original's.
   */
  cloneInPlace: (picks: MultiSelection) => { pasted: MultiSelection; ids: Map<string, string> } | null;
  /**
   * ⌘D: what's picked, copied and pasted in one go (stepping over, as a paste beside the original
   * does), without touching the clipboard.
   */
  duplicate: () => boolean;

  // Tool / view
  setTool: (tool: Tool) => void;
  toggleGrid: () => void;
  toggleFloorBelow: () => void;
  setLayer: (id: LayerId, patch: Partial<LayerState>) => void;
  setDoorPreset: (patch: Partial<OpeningPresets["door"]>) => void;
  /** Puts the Garage tool on a garage door, a car or an EV charger. */
  pickGarage: (pick: GaragePick) => void;
  /** Puts the Landscape tool on a tree, a shrub, a planting bed or a path. */
  pickLandscape: (pick: LandscapePick) => void;
  setWindowPreset: (patch: Partial<OpeningPresets["window"]>) => void;
  /**
   * Sets what the next fixture is: `kind` becomes what its tool places next, and `size` is
   * remembered for that kind.
   */
  setFixturePreset: (patch: { kind?: FixtureKind; size?: FixtureSize; rotation?: number }) => void;
  setWallPreset: (patch: { kind?: WallKind | "column"; material?: WallMaterial; thicknessIn?: number; column?: FixtureKind }) => void;
  setCounterPreset: (patch: Partial<CounterPreset>) => void;
  setOutdoorPreset: (patch: { surface?: SurfaceKind; material?: [OutdoorKind, OutdoorMaterial]; pathWidthIn?: number; bedCurved?: boolean }) => void;
  toggleNorthArrow: () => void;
  toggleSun: () => void;
  setSite: (site: Site) => void;
  setSunStudy: (patch: Partial<{ day: number; minutes: number }>) => void;
  setIssueIgnored: (id: string, ignored: boolean) => void;
  toggleIssueMarkers: () => void;
  setZoom: (zoom: number) => void;
  setPan: (pan: Point) => void;
};

/** The subset of state that's saved with a plan. Undo history and selection stay in memory. */
export type SketchView = "plan" | "through" | "only";
export type SketchMode = "pencil" | "eraser" | "text";

export type PersistedPlan = Pick<
  PlanState,
  | "floors"
  | "activeFloorId"
  | "northAngle"
  | "showGrid"
  | "showFloorBelow"
  | "layers"
  | "openingPresets"
  | "fixturePreset"
  | "counterPreset"
  | "wallPreset"
  | "outdoorPreset"
  | "showNorthArrow"
  | "site"
  | "sunStudy"
  | "ignoredIssues"
  | "showIssueMarkers"
  | "zoom"
  | "pan"
  | "format"
>;

/**
 * The format plans are saved in. 2: a wall carrying straight on from a thicker one sits flush
 * with it (see wallAxis), and what stands against such a wall was placed against it there.
 */
const FORMAT_VERSION = 2;

function pushCapped(stack: Snapshot[], snapshot: Snapshot): Snapshot[] {
  const next = [...stack, snapshot];
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
}

export type MultiSelection = { walls: string[]; openings: string[]; fixtures: string[]; counters: string[] };

export type OpeningPatch = Partial<Pick<Opening, "width" | "style" | "windowStyle" | "offset" | "units" | "seat">>;

export type FixturePatch = Partial<Omit<Fixture, "id">>;

/** The Counter tool's types, in the order C steps through them: runs drawn along walls (a kitchen's, then a closet's), and an island. */
export const COUNTER_ORDER: (CounterKind | "island")[] = ["base", "upper", "island", "rod", "shelves", "tall"];
export type CounterPreset = { kind: CounterKind | "island" };
const DEFAULT_COUNTER_PRESET: CounterPreset = { kind: "base" };

export type OutdoorPreset = {
  surface: SurfaceKind;
  materials: Partial<Record<OutdoorKind, OutdoorMaterial>>;
  pathWidthIn: number;
  /** Whether the next planting bed is drawn with curved edges. */
  bedCurved: boolean;
};
const DEFAULT_OUTDOOR_PRESET: OutdoorPreset = { surface: "patio", materials: {}, pathWidthIn: DEFAULT_PATH_WIDTH_IN, bedCurved: false };

export type FixturePreset = {
  /** What each tool places next. */
  kinds: Record<PlacingCategory, FixtureKind>;
  /**
   * Which way one placed away from any wall faces (degrees, as Fixture.rotation). Always a right
   * angle: a piece turned to some free angle keeps it, but the next one still comes in square.
   */
  rotation: number;
  sizes: Record<FixtureKind, FixtureSize>;
};
const FIXTURE_KINDS: FixtureKind[] = FIXTURE_TYPES.map((t) => t.id);

/** These fixtures' ids, and those of whatever's set into any islands among them (which go with them). */
/** What's picked: the multi-selection, or else the one wall, fixture or counter selected. */
function currentPicks(state: PlanState): MultiSelection {
  const m = state.multiSelection;
  if (m.walls.length + m.openings.length + m.fixtures.length + m.counters.length > 0) return m;
  return {
    walls: state.selectedWallId ? [state.selectedWallId] : [],
    openings: [],
    fixtures: state.selectedFixtureId ? [state.selectedFixtureId] : [],
    counters: state.selectedCounterId ? [state.selectedCounterId] : [],
  };
}

/** The floor without what's picked: walls take their doors and windows, islands their sinks. */
function removePicks(f: Floor, picks: MultiSelection): Floor {
  const { walls, openings, fixtures, counters } = picks;
  const goneFixtures = withIslandContents(f.fixtures, fixtures);
  const kept = {
    ...f,
    openings: f.openings.filter((o) => !openings.includes(o.id)),
    fixtures: f.fixtures.filter((x) => !goneFixtures.has(x.id)),
    counters: f.counters.filter((x) => !counters.includes(x.id)),
  };
  return walls.length > 0 ? classifyWalls(deleteWallsOp(kept, walls)) : kept;
}

function withIslandContents(fixtures: Fixture[], ids: string[]): Set<string> {
  const out = new Set(ids);
  for (const f of fixtures) if (out.has(f.id)) for (const x of islandContents(fixtures, f)) out.add(x.id);
  return out;
}
const DEFAULT_FIXTURE_PRESET: FixturePreset = { kinds: DEFAULT_PLACING_KINDS, rotation: 0, sizes: DEFAULT_FIXTURE_SIZES };

/** The size the preset holds for a kind. */
export function presetFixtureSize(preset: FixturePreset, kind: FixtureKind): FixtureSize {
  return preset.sizes[kind] ?? DEFAULT_FIXTURE_SIZES[kind];
}

/**
 * The Wall tool's next wall: a wall, interior wall, half wall, room line or fence (or a column
 * instead); what walls and interior walls are built of; the thickness last used for each
 * material, keyed `material:kind`; and the kind of column.
 */
export type WallPreset = {
  kind: WallKind | "column";
  material: Record<"wall" | "interior", WallMaterial>;
  thicknessIn: Partial<Record<string, number>>;
  column: FixtureKind;
};
export const WALL_PRESET_ORDER: (WallKind | "column")[] = [...WALL_KINDS, "column"];
const COLUMN_KINDS: FixtureKind[] = FIXTURE_TYPES.filter((t) => t.category === "structure").map((t) => t.id);
const DEFAULT_WALL_PRESET: WallPreset = { kind: "wall", material: { wall: "framed", interior: "framed" }, thicknessIn: {}, column: "post" };

/** What the Wall tool's next wall is built of. */
export function presetBuild(preset: WallPreset): WallBuild {
  if (preset.kind === "wall" || preset.kind === "interior") return preset.material[preset.kind];
  return preset.kind === "column" ? "framed" : preset.kind;
}

/**
 * The thickness (inches) the Wall tool draws at. A wall's is as it'd be outside, unless `type`
 * says what it'll turn out to be (an automatic framed wall is 2x4 inside).
 */
export function presetWallThicknessIn(preset: WallPreset, type?: WallType): number {
  const build = presetBuild(preset);
  if (preset.kind !== "wall" && preset.kind !== "interior") return WALL_BUILDS[build].defaultIn;
  const role: WallType = preset.kind === "interior" ? "interior" : (type ?? "exterior");
  if (build === "framed" && preset.kind === "wall") return defaultThicknessIn("framed", role);
  const t = preset.thicknessIn[`${build}:${preset.kind}`];
  return t !== undefined && thicknessOptionsIn(build, role).includes(t) ? t : defaultThicknessIn(build, role);
}

/** The tool that places a category of fixture, and the other way round. */
export function toolCategory(tool: Tool): PlacingCategory | null {
  return tool === "bath" ||
    tool === "appliance" ||
    tool === "fireplace" ||
    tool === "furniture" ||
    tool === "stair" ||
    tool === "landscape" ||
    tool === "garage"
    ? tool
    : null;
}

/**
 * What a click would place right now: the Bath, Appliance or Furniture tool's next kind, or an
 * island with the Counter tool set to islands.
 */
export function placingFixtureKind(
  state: Pick<PlanState, "tool" | "fixturePreset" | "counterPreset" | "wallPreset">
): FixtureKind | null {
  const category = toolCategory(state.tool);
  if (category) return state.fixturePreset.kinds[category];
  if (state.tool === "wall" && state.wallPreset.kind === "column") return state.wallPreset.column;
  if (state.tool === "counter" && state.counterPreset.kind === "island") return "island";
  return null;
}

export type OpeningPresets = {
  /**
   * The door tool's next door. A garage door is placed with it too, picked from the Garage tool:
   * then `house` keeps the house door it was on, to go back to, and `garageWidthIn` the garage
   * door's last width.
   */
  door: { style: DoorStyle; widthIn: number; house?: { style: DoorStyle; widthIn: number }; garageWidthIn?: number };
  window: { style: WindowStyle; widthIn: number };
};

/** What the Garage tool puts in, in the order Z steps through them. */
export type GaragePick = "door" | "car" | "ev-charger";
export const GARAGE_ORDER: GaragePick[] = ["door", "car", "ev-charger"];
/** What the Landscape tool puts in, in the order L steps through them. */
export type LandscapePick = "tree" | "shrub" | "bed" | "path";
export const LANDSCAPE_ORDER: LandscapePick[] = ["tree", "shrub", "bed", "path"];

/** The door preset for a garage door, keeping the house door it was on to go back to. */
function garageDoorPreset(door: OpeningPresets["door"]): OpeningPresets["door"] {
  const widthIn = GARAGE_DOOR_WIDTHS_IN.includes(door.garageWidthIn ?? 0) ? door.garageWidthIn! : GARAGE_DOOR_WIDTHS_IN[1];
  return { ...door, style: "garage", widthIn, garageWidthIn: widthIn, house: { style: door.style, widthIn: door.widthIn } };
}

/** Back from a garage door to the house door the Door tool was on. */
function houseDoorPreset(door: OpeningPresets["door"]): OpeningPresets["door"] {
  const house = door.house && door.house.style !== "garage" ? door.house : DEFAULT_PRESETS.door;
  return { ...door, style: house.style, widthIn: house.widthIn };
}

/** Whether the tool is placing a garage door (the Door tool, set by the Garage tool). */
export function placingGarageDoor(state: { tool: Tool; openingPresets: OpeningPresets }): boolean {
  return state.tool === "door" && state.openingPresets.door.style === "garage";
}

/** What the Garage tool is on: a garage door, or the kind it places. */
export function garagePickNow(state: { tool: Tool; openingPresets: OpeningPresets; fixturePreset: FixturePreset }): GaragePick | null {
  if (placingGarageDoor(state)) return "door";
  return state.tool === "garage" ? (state.fixturePreset.kinds.garage as GaragePick) : null;
}

/** What the Landscape tool is on: a tree or shrub, a bed or a path. */
export function landscapePickNow(state: { tool: Tool; fixturePreset: FixturePreset }): LandscapePick | null {
  if (state.tool === "bed" || state.tool === "path") return state.tool;
  return state.tool === "landscape" ? (state.fixturePreset.kinds.landscape as LandscapePick) : null;
}
const DEFAULT_PRESETS: OpeningPresets = {
  door: { style: "single", widthIn: DEFAULT_DOOR_WIDTH_IN },
  window: { style: "double-hung", widthIn: DEFAULT_WINDOW_WIDTH_IN },
};
export const EMPTY_SELECTION: MultiSelection = { walls: [], openings: [], fixtures: [], counters: [] };

const NO_SELECTION = {
  selectedWallId: null,
  selectedOpeningId: null,
  selectedRoomId: null,
  selectedFixtureId: null,
  selectedCounterId: null,
  selectedOutdoorId: null,
  selectedNoteId: null,
  multiSelection: EMPTY_SELECTION,
} as const;

/** Drops selections that point at things that no longer exist (e.g. after an undo). */
function validSelection(
  floors: Floor[],
  activeFloorId: string,
  selection: Pick<
    PlanState,
    | "selectedWallId"
    | "selectedOpeningId"
    | "selectedRoomId"
    | "selectedFixtureId"
    | "selectedCounterId"
    | "selectedOutdoorId"
    | "selectedNoteId"
    | "multiSelection"
  >
) {
  const floor = floors.find((f) => f.id === activeFloorId);
  const {
    selectedWallId: w,
    selectedOpeningId: o,
    selectedRoomId: r,
    selectedFixtureId: x,
    selectedCounterId: c,
    selectedOutdoorId: od,
    selectedNoteId: n,
    multiSelection: m,
  } = selection;
  const counters = new Set(floor?.counters.map((i) => i.id));
  const walls = new Set(floor?.walls.map((i) => i.id));
  const openings = new Set(floor?.openings.map((i) => i.id));
  const fixtures = new Set(floor?.fixtures.map((i) => i.id));
  return {
    selectedWallId: w && walls.has(w) ? w : null,
    selectedOpeningId: o && openings.has(o) ? o : null,
    selectedRoomId: r && floor?.rooms.some((i) => i.id === r) ? r : null,
    selectedFixtureId: x && fixtures.has(x) ? x : null,
    selectedCounterId: c && counters.has(c) ? c : null,
    selectedOutdoorId: od && floor?.outdoors?.some((o) => o.id === od) ? od : null,
    selectedNoteId: n && floor?.notes?.some((i) => i.id === n) ? n : null,
    multiSelection:
      m.walls.length + m.openings.length + m.fixtures.length + m.counters.length === 0
        ? m
        : {
            walls: m.walls.filter((id) => walls.has(id)),
            openings: m.openings.filter((id) => openings.has(id)),
            fixtures: m.fixtures.filter((id) => fixtures.has(id)),
            counters: m.counters.filter((id) => counters.has(id)),
          },
  };
}

// Batch bookkeeping lives outside React state: nothing renders from it.
let batchDepth = 0;
let batchStart: Snapshot | null = null;

const planStore: StateCreator<PlanState> = (set, get) => {
  const initial = blankPlan();

  /** Applies a change to the plan, recording an undo step unless we're inside a batch. */
  function commit(state: PlanState, floors: Floor[]): Pick<PlanState, "floors"> & Partial<PlanState> {
    if (batchDepth > 0) return { floors };
    return {
      floors,
      past: pushCapped(state.past, snapshot(state)),
      future: [],
    };
  }

  /** Pastes a clip onto the floor you're on and picks it with Multi-select. */
  function pasteHere(clip: Clip): boolean {
    const state = get();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor) return false;
    const { floor: next, pasted } = pasteItems(floor, clip, pasteOffset(floor, clip));
    set((s) => ({
      ...commit(s, s.floors.map((f) => (f.id === floor.id ? next : f))),
      ...NO_SELECTION,
      tool: "multiselect",
      multiSelection: pasted,
    }));
    return true;
  }

  return {
    ...initial,
    // No plan is open yet: loading one says what format its data is in.
    format: 0,
    past: [],
    future: [],
    tool: "wall",
    clipboard: null,
    gridSize: DEFAULT_GRID_SIZE,
    fitPending: false,
    sunOn: false,
    lastGarage: "door",
    lastLandscape: "tree",
    sketchMode: "pencil",
    noteSize: "medium",
    sketchView: "plan",
    ...NO_SELECTION,

    loadPlan: (plan, options) => {
      batchDepth = 0;
      batchStart = null;
      const empty = plan.floors.every((f) => f.walls.length === 0);
      set({
        ...plan,
        past: [],
        future: [],
        sunOn: false,
        sketchView: "plan",
        // An empty plan opens ready to draw; one with walls opens ready to look around.
        tool: empty ? "wall" : "select",
        fitPending: !!options?.fit && !empty,
        ...NO_SELECTION,
      });
    },
    clearFitPending: () => set({ fitPending: false }),

    undo: () =>
      set((state) => {
        const previous = state.past[state.past.length - 1];
        if (!previous) return {};
        return {
          floors: previous.floors,
          activeFloorId: previous.activeFloorId,
          northAngle: previous.northAngle,
          past: state.past.slice(0, -1),
          future: [...state.future, snapshot(state, previous.activeFloorId)],
          ...validSelection(previous.floors, previous.activeFloorId, state),
        };
      }),

    redo: () =>
      set((state) => {
        const next = state.future[state.future.length - 1];
        if (!next) return {};
        return {
          floors: next.floors,
          activeFloorId: next.activeFloorId,
          northAngle: next.northAngle,
          future: state.future.slice(0, -1),
          past: pushCapped(state.past, snapshot(state, next.activeFloorId)),
          ...validSelection(next.floors, next.activeFloorId, state),
        };
      }),

    beginBatch: () => {
      if (batchDepth === 0) {
        batchStart = snapshot(get());
      }
      batchDepth++;
    },

    endBatch: () => {
      if (batchDepth === 0) return;
      batchDepth--;
      if (batchDepth > 0 || !batchStart) return;
      const start = batchStart;
      batchStart = null;
      // A click on a drag handle that never moved shouldn't leave an empty undo step.
      const now = get();
      if (now.floors === start.floors && now.northAngle === start.northAngle) return;
      // Whatever the gesture left touching gets joined, in the same undo step. Not during
      // it: a wall dragged across another shouldn't snag on it on the way.
      set((state) => {
        const floors = state.floors.map((f) => (start.floors.includes(f) ? f : settleFloor(f)));
        return {
          floors,
          past: pushCapped(state.past, start),
          future: [],
          ...validSelection(floors, state.activeFloorId, state),
        };
      });
    },

    transact: (fn) => {
      get().beginBatch();
      try {
        fn();
      } finally {
        get().endBatch();
      }
    },

    addFloor: () =>
      set((state) => {
        const nextLevel = Math.max(...state.floors.map((f) => f.level)) + 1;
        const floor = createFloor(floorName(nextLevel), nextLevel);
        return {
          ...commit(state, [...state.floors, floor]),
          activeFloorId: floor.id,
          ...NO_SELECTION,
        };
      }),

    addFloorBelow: () =>
      set((state) => {
        const level = Math.min(...state.floors.map((f) => f.level)) - 1;
        const floor = createFloor(floorName(level), level);
        return {
          ...commit(state, [...state.floors, floor]),
          activeFloorId: floor.id,
          ...NO_SELECTION,
        };
      }),

    deleteFloor: (id) =>
      set((state) => {
        const gone = state.floors.find((f) => f.id === id);
        if (!gone || state.floors.length <= 1) return {};
        const at = gone.level;
        // The floors beyond it, away from the ground, each come one level nearer, and take the
        // name that goes with it (Floor 3 becomes Floor 2).
        const floors = state.floors
          .filter((f) => f.id !== id)
          .map((f) => {
            const beyond = at >= 0 ? f.level > at : f.level < at;
            if (!beyond) return f;
            const level = f.level + (at >= 0 ? -1 : 1);
            return { ...f, level, name: f.name === floorName(f.level) ? floorName(level) : f.name };
          });
        // Deleting the floor you're on: go to the one that took its place, else the nearest.
        const activeFloorId =
          state.activeFloorId !== id
            ? state.activeFloorId
            : [...floors].sort((a, b) => Math.abs(a.level - at) - Math.abs(b.level - at) || Math.abs(a.level) - Math.abs(b.level))[0].id;
        return { ...commit(state, floors), activeFloorId, ...NO_SELECTION };
      }),

    moveFixtureToFloor: (id, direction) =>
      set((state) => {
        const from = state.floors.find((f) => f.id === state.activeFloorId);
        const fixture = from?.fixtures.find((f) => f.id === id);
        if (!from || !fixture) return {};
        const sign = direction === "above" ? 1 : -1;
        const sorted = [...state.floors].sort((a, b) => (a.level - b.level) * sign);
        let to = sorted.find((f) => (f.level - from.level) * sign > 0);
        let floors = state.floors;
        if (!to) {
          const level = from.level + sign;
          to = createFloor(floorName(level), level);
          floors = [...floors, to];
        }
        const target = to;
        floors = floors.map((f) =>
          f.id === from.id
            ? { ...f, fixtures: f.fixtures.filter((x) => x.id !== id) }
            : f.id === target.id
              ? { ...f, fixtures: [...f.fixtures, fixture] }
              : f
        );
        return {
          ...commit(state, floors),
          ...NO_SELECTION,
          ...(direction === "above" ? { activeFloorId: target.id, selectedFixtureId: id } : {}),
        };
      }),

    setActiveFloor: (id) => set({ activeFloorId: id, ...NO_SELECTION }),

    moveNode: (nodeId, point) => get().moveNodes({ [nodeId]: point }),

    moveNodes: (moves) =>
      set((state) => {
        // Inside a gesture, joining waits for endBatch.
        const settle = batchDepth > 0 ? (f: Floor) => f : settleFloor;
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) => settle(moveNodesOp(f, moves)));
        return { ...commit(state, floors), ...validSelection(floors, state.activeFloorId, state) };
      }),

    extrudeWall: (base, wallId, offset, ids) =>
      set((state) => {
        if (base.id !== state.activeFloorId) return {};
        const floors = mapActiveFloor(state.floors, state.activeFloorId, () =>
          classifyWalls(extrudeWallOp(base, wallId, offset, ids))
        );
        return { ...commit(state, floors), ...validSelection(floors, state.activeFloorId, state) };
      }),

    placeWall: (start, end) => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      if (!floor) return null;
      const preset = state.wallPreset;
      const result = placeWallOp(
        floor,
        start,
        end,
        presetWallThicknessIn(preset) / 12,
        presetBuild(preset),
        preset.kind === "interior" ? { type: "interior", typeLocked: true } : undefined
      );
      if (!result) return null;
      const placed = classifyWalls(result.floor);
      set((s) => commit(s, s.floors.map((f) => (f.id === floor.id ? placed : f))));
      return { endNodeId: result.endNodeId, closedRoom: result.closedRoom };
    },

    deleteWall: (id) =>
      set((state) => {
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) => classifyWalls(deleteWallOp(f, id)));
        return {
          ...commit(state, floors),
          ...validSelection(floors, state.activeFloorId, state),
        };
      }),

    joinWalls: (id) =>
      set((state) => {
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) => {
          const joined = joinSeries(f, id);
          return joined === f ? f : classifyWalls(joined);
        });
        return { ...commit(state, floors), ...NO_SELECTION, selectedWallId: id };
      }),

    restyleWalls: (ids, pick) =>
      set((state) => {
        const picked = new Set(ids);
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) => {
          let fenceChanged = false;
          const lines = new Set<string>();
          const walls = f.walls.map((w) => {
            if (!picked.has(w.id)) return w;
            const wall = restyleWall(w, pick);
            if ((wallBuild(w) === "fence") !== (wallBuild(wall) === "fence")) fenceChanged = true;
            if (wallBuild(wall) === "line") lines.add(w.id);
            return wall;
          });
          // A room line isn't built, so there's nothing to hang a door or window in.
          const openings = lines.size > 0 ? f.openings.filter((o) => !lines.has(o.wallId)) : f.openings;
          const next = { ...f, walls, openings };
          // Turning a wall into a fence (or back) opens or closes the rooms it bounds.
          const classified = classifyWalls(fenceChanged ? { ...next, rooms: detectRooms(next) } : next);
          return growOutward(f, classified, picked);
        });
        return { ...commit(state, floors), ...validSelection(floors, state.activeFloorId, state) };
      }),

    joinCorner: (nodeId, target) => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      const joined = floor ? joinCornerOp(floor, nodeId, target) : null;
      if (!floor || !joined) return false;
      const classified = classifyWalls(joined);
      set((s) => ({
        ...commit(s, s.floors.map((f) => (f.id === floor.id ? classified : f))),
        ...validSelection(
          s.floors.map((f) => (f.id === floor.id ? classified : f)),
          s.activeFloorId,
          s
        ),
      }));
      return true;
    },

    stretchPlan: (axis, cut, delta) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => {
            const stretched = stretchPlanOp(f, axis, cut, delta);
            return batchDepth > 0 ? stretched : settleFloor(stretched);
          })
        )
      ),

    addOpening: (input) => {
      const opening: Opening = { id: nanoid(), ...input };
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            openings: [...f.openings, opening],
          }))
        )
      );
      return opening;
    },

    moveOpening: (id, offset) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            openings: f.openings.map((o) => (o.id === id ? { ...o, offset } : o)),
          }))
        )
      ),

    updateOpening: (id, patch) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            openings: f.openings.map((o) => {
              if (o.id !== id) return o;
              const next = { ...o, ...patch };
              // A window turned into a casement opens outward, or a bay projects outward, away from the room.
              if (
                o.kind === "window" &&
                (patch.windowStyle === "casement" || patch.windowStyle === "bay") &&
                o.windowStyle !== patch.windowStyle
              ) {
                next.swing = outwardSide(f, next) ?? o.swing ?? 1;
                next.hingeAtEnd ??= false;
              }
              return next;
            }),
          }))
        )
      ),

    flipDoor: (id, what) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            openings: f.openings.map((o) => {
              if (o.id !== id || (o.kind !== "door" && o.windowStyle !== "casement" && o.windowStyle !== "bay")) return o;
              return what === "swing"
                ? { ...o, swing: o.swing === -1 ? 1 : -1 }
                : { ...o, hingeAtEnd: !o.hingeAtEnd };
            }),
          }))
        )
      ),

    deleteOpening: (id) =>
      set((state) => ({
        ...commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            openings: f.openings.filter((o) => o.id !== id),
          }))
        ),
        selectedOpeningId: state.selectedOpeningId === id ? null : state.selectedOpeningId,
      })),

    addFixture: (input) => {
      const fixture: Fixture = { id: nanoid(), ...input };
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, fixtures: [...f.fixtures, fixture] }))
        )
      );
      return fixture;
    },

    cutCountersUnder: (fixtureId) =>
      set((state) => {
        const floor = state.floors.find((f) => f.id === state.activeFloorId);
        const fixture = floor?.fixtures.find((f) => f.id === fixtureId);
        if (!floor || !fixture || !cutsCounters(fixture.kind)) return {};
        const footprint = fixtureCorners(fixture);
        let changed = false;
        const counters = floor.counters.flatMap((c) => {
          const cut = isCabinet(c.kind) ? cutRun(c, footprint) : null;
          if (!cut) return [c];
          changed = true;
          return cut.map((piece, i) => ({ ...piece, id: i === 0 ? c.id : nanoid() }));
        });
        if (!changed) return {};
        const kept = new Set(counters.map((c) => c.id));
        return {
          ...commit(state, mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, counters }))),
          selectedCounterId: state.selectedCounterId && kept.has(state.selectedCounterId) ? state.selectedCounterId : null,
        };
      }),

    updateFixture: (id, patch, carry) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => {
            const was = f.fixtures.find((x) => x.id === id);
            if (!was) return f;
            const next = { ...was, ...patch };
            // An island takes what's set into it (a sink, a cooktop) along when it moves or turns.
            const carried =
              next.kind === "island" && (patch.center || patch.rotation !== undefined)
                ? new Set(carry ?? islandContents(f.fixtures, was).map((x) => x.id))
                : null;
            return {
              ...f,
              fixtures: f.fixtures.map((x) =>
                x.id === id ? next : carried?.has(x.id) ? { ...x, ...carriedWith(x, was, next) } : x
              ),
            };
          })
        )
      ),

    deleteFixture: (id) =>
      set((state) => ({
        ...commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => {
            const gone = withIslandContents(f.fixtures, [id]);
            return { ...f, fixtures: f.fixtures.filter((x) => !gone.has(x.id)) };
          })
        ),
        selectedFixtureId: state.selectedFixtureId === id ? null : state.selectedFixtureId,
      })),

    addCounter: (input) => {
      const counter: Counter = { id: nanoid(), ...input };
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, counters: [...f.counters, counter] }))
        )
      );
      return counter;
    },

    updateCounter: (id, patch) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            counters: f.counters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          }))
        )
      ),

    deleteCounter: (id) =>
      set((state) => ({
        ...commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, counters: f.counters.filter((c) => c.id !== id) }))
        ),
        selectedCounterId: state.selectedCounterId === id ? null : state.selectedCounterId,
      })),

    addOutdoor: (input) => {
      const outdoor: Outdoor = { id: nanoid(), ...input };
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, outdoors: [...(f.outdoors ?? []), outdoor] }))
        )
      );
      return outdoor;
    },

    updateOutdoor: (id, patch) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            outdoors: (f.outdoors ?? []).map((o) => (o.id === id ? { ...o, ...patch } : o)),
          }))
        )
      ),

    deleteOutdoor: (id) =>
      set((state) => ({
        ...commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, outdoors: (f.outdoors ?? []).filter((o) => o.id !== id) }))
        ),
        selectedOutdoorId: state.selectedOutdoorId === id ? null : state.selectedOutdoorId,
      })),

    addSketchStroke: (points) => {
      const stroke: SketchStroke = { id: nanoid(), points };
      set((state) =>
        commit(state, mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, sketch: [...(f.sketch ?? []), stroke] })))
      );
    },

    deleteSketchStrokes: (ids) =>
      set((state) => {
        if (ids.length === 0) return {};
        const gone = new Set(ids);
        return commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            sketch: (f.sketch ?? []).filter((s) => !gone.has(s.id)),
            notes: (f.notes ?? []).filter((n) => !(n.sketch && gone.has(n.id))),
          }))
        );
      }),

    clearSketch: () =>
      set((state) => {
        const floor = state.floors.find((f) => f.id === state.activeFloorId);
        if (!floor?.sketch?.length && !floor?.notes?.some((n) => n.sketch)) return {};
        return commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, sketch: [], notes: (f.notes ?? []).filter((n) => !n.sketch) }))
        );
      }),

    addNote: (input) => {
      const note: Note = { id: nanoid(), ...input };
      set((state) => commit(state, mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, notes: [...(f.notes ?? []), note] }))));
      return note;
    },

    updateNote: (id, patch) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            notes: (f.notes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)),
          }))
        )
      ),

    deleteNote: (id) =>
      set((state) => ({
        ...commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({ ...f, notes: (f.notes ?? []).filter((n) => n.id !== id) }))
        ),
        selectedNoteId: state.selectedNoteId === id ? null : state.selectedNoteId,
      })),

    selectNote: (id) => set({ ...NO_SELECTION, selectedNoteId: id }),
    setNoteSize: (noteSize) => set({ noteSize }),

    setSketchMode: (sketchMode) => set({ sketchMode }),

    setSketchView: (view) =>
      set((state) => ({
        sketchView: view,
        // Sketch only is for drawing on it; the plan's tools need the plan.
        ...(view === "only" && state.tool !== "sketch" ? { tool: "sketch" as const, ...NO_SELECTION } : {}),
        // Looking for a hidden sketch would show nothing.
        ...(view !== "plan" && !state.layers.sketch.visible
          ? { layers: { ...state.layers, sketch: { ...state.layers.sketch, visible: true } } }
          : {}),
      })),

    cycleSketchView: () => {
      const { tool, sketchView, setSketchView } = get();
      const order: SketchView[] = tool === "sketch" ? ["plan", "through", "only"] : ["plan", "through"];
      const i = order.indexOf(sketchView);
      setSketchView(order[(i + 1) % order.length]);
    },

    setNorthAngle: (degrees) =>
      set((state) => {
        const northAngle = normalizeDegrees(degrees);
        if (northAngle === state.northAngle) return {};
        return { ...commit(state, state.floors), northAngle };
      }),

    renameRoom: (id, name) =>
      set((state) => {
        const trimmed = name.trim();
        const floor = state.floors.find((f) => f.id === state.activeFloorId);
        const room = floor?.rooms.find((r) => r.id === id);
        if (!room || (room.name ?? "") === trimmed) return {};
        return commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            rooms: f.rooms.map((r) => (r.id === id ? { ...r, name: trimmed || undefined } : r)),
          }))
        );
      }),

    setRoomFloor: (id, finish) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) => ({
            ...f,
            rooms: f.rooms.map((r) => (r.id === id ? { ...r, floor: finish ?? undefined } : r)),
          }))
        )
      ),

    // Only one thing is selected at a time.
    selectWall: (id) => set({ ...NO_SELECTION, selectedWallId: id }),
    selectOpening: (id) => set({ ...NO_SELECTION, selectedOpeningId: id }),
    selectRoom: (id) => set({ ...NO_SELECTION, selectedRoomId: id }),
    selectFixture: (id) => set({ ...NO_SELECTION, selectedFixtureId: id }),
    selectCounter: (id) => set({ ...NO_SELECTION, selectedCounterId: id }),
    selectOutdoor: (id) => set({ ...NO_SELECTION, selectedOutdoorId: id }),
    setMultiSelection: (selection) => set({ ...NO_SELECTION, multiSelection: selection }),

    deleteSelection: () =>
      set((state) => {
        const picks = state.multiSelection;
        if (picks.walls.length + picks.openings.length + picks.fixtures.length + picks.counters.length === 0) return {};
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) => removePicks(f, picks));
        return { ...commit(state, floors), ...NO_SELECTION };
      }),

    copySelection: () => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      const clip = floor && copyItems(floor, currentPicks(state));
      if (!clip) return false;
      set({ clipboard: clip });
      return true;
    },

    cutSelection: () => {
      const state = get();
      const picks = currentPicks(state);
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      const clip = floor && copyItems(floor, picks);
      if (!clip) return false;
      set((s) => ({
        clipboard: clip,
        ...commit(s, mapActiveFloor(s.floors, s.activeFloorId, (f) => removePicks(f, picks))),
        ...NO_SELECTION,
      }));
      return true;
    },

    cloneInPlace: (picks) => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      const clip = floor && copyItems(floor, picks);
      if (!floor || !clip) return null;
      const { floor: next, pasted, ids } = pasteItems(floor, clip, { x: 0, y: 0 });
      set((s) => commit(s, s.floors.map((f) => (f.id === floor.id ? next : f))));
      return { pasted, ids };
    },

    paste: () => {
      const clip = get().clipboard;
      return !!clip && pasteHere(clip);
    },

    duplicate: () => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      const clip = floor && copyItems(floor, currentPicks(state));
      return !!clip && pasteHere(clip);
    },

    setTool: (picked) =>
      set((state) => {
        let tool = picked;
        let openingPresets = state.openingPresets;
        const door = openingPresets.door;
        // The Garage tool comes back to what it was last on: a garage door is the Door tool's.
        if (tool === "garage" && state.lastGarage === "door") {
          tool = "door";
          if (door.style !== "garage") openingPresets = { ...openingPresets, door: garageDoorPreset(door) };
        } else if (tool === "door" && door.style === "garage" && picked === "door") {
          // The Door tool, from a garage door: back to the house door it was on.
          openingPresets = { ...openingPresets, door: houseDoorPreset(door) };
        }
        // Likewise the Landscape tool, to a bed or a path.
        if (tool === "landscape" && (state.lastLandscape === "bed" || state.lastLandscape === "path")) tool = state.lastLandscape;
        return {
        tool,
        openingPresets,
        ...NO_SELECTION,
        // The plan comes back for any other tool, since it's what they work on: seen through, over
        // the sketch, so it can still be traced.
        sketchView: tool !== "sketch" && state.sketchView === "only" ? "through" : state.sketchView,
        // Sketching on a hidden sketch would draw blind.
        ...(tool === "sketch" && !state.layers.sketch.visible
          ? { layers: { ...state.layers, sketch: { ...state.layers.sketch, visible: true } } }
          : {}),
        };
      }),
    pickGarage: (pick) =>
      set((state) => {
        const door = state.openingPresets.door;
        if (pick === "door")
          return {
            tool: "door",
            lastGarage: pick,
            openingPresets: { ...state.openingPresets, door: door.style === "garage" ? door : garageDoorPreset(door) },
            ...NO_SELECTION,
          };
        return {
          tool: "garage",
          lastGarage: pick,
          // Off a garage door, the Door tool goes back to the house door it was on.
          openingPresets: door.style === "garage" ? { ...state.openingPresets, door: houseDoorPreset(door) } : state.openingPresets,
          fixturePreset: { ...state.fixturePreset, kinds: { ...state.fixturePreset.kinds, garage: pick } },
          ...NO_SELECTION,
        };
      }),
    pickLandscape: (pick) =>
      set((state) => ({
        tool: pick === "bed" || pick === "path" ? pick : "landscape",
        lastLandscape: pick,
        ...(pick === "tree" || pick === "shrub"
          ? { fixturePreset: { ...state.fixturePreset, kinds: { ...state.fixturePreset.kinds, landscape: pick } } }
          : {}),
        ...NO_SELECTION,
      })),
    toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
    toggleFloorBelow: () => set((state) => ({ showFloorBelow: !state.showFloorBelow })),
    setLayer: (id, patch) =>
      set((state) => {
        const layers = { ...state.layers, [id]: { ...state.layers[id], ...patch } };
        // Locking walls lets go of a wall or opening that was selected for editing.
        if (id === "walls" && layers.walls.locked) return { layers, selectedWallId: null, selectedOpeningId: null };
        // Likewise a fixture, when fixtures are locked or hidden.
        if (id === "fixtures" && (layers.fixtures.locked || !layers.fixtures.visible)) return { layers, selectedFixtureId: null, selectedCounterId: null };
        if (id === "furniture" && (layers.furniture.locked || !layers.furniture.visible)) return { layers, selectedFixtureId: null };
        if (id === "cars" && (layers.cars.locked || !layers.cars.visible)) return { layers, selectedFixtureId: null };
        if (id === "outdoors" && (layers.outdoors.locked || !layers.outdoors.visible))
          return { layers, selectedFixtureId: null, selectedOutdoorId: null };
        // And a room being named, when room labels are hidden or locked.
        if (id === "rooms" && (layers.rooms.locked || !layers.rooms.visible)) return { layers, selectedRoomId: null };
        // Hiding the sketch while it's all that's shown brings the plan back.
        if (id === "sketch" && !layers.sketch.visible) return { layers, sketchView: "plan" };
        if (id === "text" && (layers.text.locked || !layers.text.visible)) return { layers, selectedNoteId: null };
        return { layers };
      }),
    setDoorPreset: (patch) =>
      set((state) => {
        const door = { ...state.openingPresets.door, ...patch };
        // A garage door's width is kept apart from the house doors'.
        if (door.style === "garage") door.garageWidthIn = door.widthIn;
        return { openingPresets: { ...state.openingPresets, door } };
      }),
    setWindowPreset: (patch) =>
      set((state) => ({
        openingPresets: { ...state.openingPresets, window: { ...state.openingPresets.window, ...patch } },
      })),
    setFixturePreset: ({ kind, size, rotation }) =>
      set((state) => {
        const next = { ...state.fixturePreset, kinds: { ...state.fixturePreset.kinds }, sizes: { ...state.fixturePreset.sizes } };
        const category = kind && fixtureType(kind).category;
        if (kind && category && (PLACING_CATEGORIES as string[]).includes(category)) next.kinds[category as PlacingCategory] = kind;
        if (kind && size) next.sizes[kind] = size;
        if (rotation !== undefined) next.rotation = squareDegrees(rotation);
        return { fixturePreset: next };
      }),
    setCounterPreset: (patch) => set((state) => ({ counterPreset: { ...state.counterPreset, ...patch } })),
    setOutdoorPreset: ({ surface, material, pathWidthIn, bedCurved }) =>
      set((state) => {
        const next = { ...state.outdoorPreset, materials: { ...state.outdoorPreset.materials } };
        if (surface) next.surface = surface;
        if (material && OUTDOOR_KINDS[material[0]].materials.includes(material[1])) next.materials[material[0]] = material[1];
        if (pathWidthIn !== undefined) next.pathWidthIn = pathWidthIn;
        if (bedCurved !== undefined) next.bedCurved = bedCurved;
        return { outdoorPreset: next };
      }),
    setWallPreset: ({ kind, material, thicknessIn, column }) =>
      set((state) => {
        const next = { ...state.wallPreset, material: { ...state.wallPreset.material }, thicknessIn: { ...state.wallPreset.thicknessIn } };
        if (kind) next.kind = kind;
        const built = next.kind === "wall" || next.kind === "interior" ? next.kind : null;
        if (material && built) next.material[built] = material;
        if (thicknessIn !== undefined && built) next.thicknessIn[`${next.material[built]}:${built}`] = thicknessIn;
        if (column && COLUMN_KINDS.includes(column)) next.column = column;
        return { wallPreset: next };
      }),
    toggleNorthArrow: () => set((state) => ({ showNorthArrow: !state.showNorthArrow })),
    // The first time, the house is taken to be somewhere in this computer's time zone.
    // The plan is framed again as the study opens, clear of its panel.
    toggleSun: () => set((state) => ({ sunOn: !state.sunOn, site: state.site ?? guessSite(), fitPending: !state.sunOn || state.fitPending })),
    setSite: (site) => set({ site }),
    setSunStudy: (patch) =>
      set((state) => ({
        sunStudy: {
          day: Math.min(365, Math.max(1, Math.round(patch.day ?? state.sunStudy.day))),
          minutes: Math.min(1439, Math.max(0, patch.minutes ?? state.sunStudy.minutes)),
        },
      })),
    setIssueIgnored: (id, ignored) =>
      set((state) => ({
        ignoredIssues: ignored
          ? [...new Set([...state.ignoredIssues, id])]
          : state.ignoredIssues.filter((x) => x !== id),
      })),
    toggleIssueMarkers: () => set((state) => ({ showIssueMarkers: !state.showIssueMarkers })),
    setZoom: (zoom) => set({ zoom: Math.min(4, Math.max(0.25, zoom)) }),
    setPan: (pan) => set({ pan }),
  };
};

/**
 * The one plan store. A hot reload while developing re-runs this module, which would otherwise
 * make a new, empty store: the open plan would vanish, and autosave could write the blank one
 * over it. So the store lives across reloads, and only takes up the new code's actions (and any
 * state it didn't have before).
 */
const makePlanStore = () => create<PlanState>()(planStore);
const hot = globalThis as unknown as { __draftsmanPlanStore?: ReturnType<typeof makePlanStore> };
export const usePlanStore = hot.__draftsmanPlanStore ?? makePlanStore();
if (hot.__draftsmanPlanStore) {
  const live = usePlanStore.getState() as unknown as Record<string, unknown>;
  const fresh = planStore(usePlanStore.setState, usePlanStore.getState, usePlanStore) as unknown as Record<string, unknown>;
  usePlanStore.setState(
    Object.fromEntries(Object.entries(fresh).filter(([k, v]) => typeof v === "function" || !(k in live))) as Partial<PlanState>
  );
}
if (process.env.NODE_ENV === "development") hot.__draftsmanPlanStore = usePlanStore;

/**
 * A plan put together in code, by running the editor's own actions on a store of its own (so
 * it's built just as a drawn one is, and nothing touches the plan that's open).
 */
export function buildPlan(build: (plan: StoreApi<PlanState>) => void): PersistedPlan {
  const plan = makePlanStore();
  build(plan);
  return toPersisted(plan.getState());
}

/** A new, empty plan: one floor, everything shown. */
export function blankPlan(): PersistedPlan {
  const groundFloor = createFloor("Ground Floor", 0);
  return {
    floors: [groundFloor],
    activeFloorId: groundFloor.id,
    northAngle: 0,
    showGrid: true,
    showFloorBelow: true,
    layers: DEFAULT_LAYERS,
    openingPresets: DEFAULT_PRESETS,
    fixturePreset: DEFAULT_FIXTURE_PRESET,
    counterPreset: DEFAULT_COUNTER_PRESET,
    outdoorPreset: DEFAULT_OUTDOOR_PRESET,
    wallPreset: DEFAULT_WALL_PRESET,
    showNorthArrow: true,
    site: null,
    sunStudy: { day: today(), minutes: 15 * 60 },
    ignoredIssues: [],
    showIssueMarkers: true,
    zoom: 1,
    pan: { x: 0, y: 0 },
    format: FORMAT_VERSION,
  };
}

/** What gets saved for the plan that's open. */
export function toPersisted(state: PlanState): PersistedPlan {
  return {
    floors: state.floors,
    activeFloorId: state.activeFloorId,
    northAngle: state.northAngle,
    showGrid: state.showGrid,
    showFloorBelow: state.showFloorBelow,
    layers: state.layers,
    openingPresets: state.openingPresets,
    fixturePreset: state.fixturePreset,
    counterPreset: state.counterPreset,
    wallPreset: state.wallPreset,
    outdoorPreset: state.outdoorPreset,
    showNorthArrow: state.showNorthArrow,
    site: state.site,
    sunStudy: state.sunStudy,
    ignoredIssues: state.ignoredIssues,
    showIssueMarkers: state.showIssueMarkers,
    zoom: state.zoom,
    pan: state.pan,
    format: state.format,
  };
}

/**
 * Reads a saved plan defensively: a corrupt or partial save falls back to an empty plan rather
 * than crashing the editor, and plans saved by older versions are brought up to date.
 */
export function restorePlan(persisted: unknown): PersistedPlan {
  const blank = blankPlan();
  const saved = persisted as Partial<PersistedPlan> | null | undefined;
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.floors) || saved.floors.length === 0) return blank;
  const activeFloorId = saved.floors.some((f) => f.id === saved.activeFloorId) ? saved.activeFloorId! : saved.floors[0].id;
  // Plans saved before wall types existed get them now, and walls left touching but
  // unconnected (before corners were joined automatically) are joined.
  const floors = saved.floors
    .map((f) => ({
      ...f,
      nodes: f.nodes && typeof f.nodes === "object" && !Array.isArray(f.nodes) ? f.nodes : {},
      walls: Array.isArray(f.walls)
        ? f.walls.map((w) => {
            const wall = w.build && !(w.build in WALL_BUILDS) ? { ...w, build: LEGACY_BUILDS[w.build] } : w;
            // Walls could once be set to exterior by hand; walls work that out for themselves now.
            if (!wall.typeLocked || wall.type === "interior") return wall;
            const { typeLocked: _locked, ...rest } = wall;
            void _locked;
            return rest;
          })
        : [],
      rooms: Array.isArray(f.rooms) ? f.rooms : [],
      openings: Array.isArray(f.openings) ? f.openings : [],
      fixtures: Array.isArray(f.fixtures) ? f.fixtures : [],
      counters: Array.isArray(f.counters) ? f.counters : [],
      outdoors: Array.isArray(f.outdoors)
        ? f.outdoors
            .filter((o) => o && o.kind in OUTDOOR_KINDS && Array.isArray(o.points) && o.points.length >= (o.kind === "path" ? 2 : 3))
            .map((o) => (o.curves && (!Array.isArray(o.curves) || o.curves.length !== o.points.length) ? { ...o, curves: undefined } : o))
        : [],
      notes: Array.isArray(f.notes)
        ? f.notes.filter(
            (n) => n && typeof n.id === "string" && typeof n.text === "string" && n.at && ["small", "medium", "large"].includes(n.size)
          )
        : [],
      sketch: Array.isArray(f.sketch)
        ? f.sketch.filter((s) => s && typeof s.id === "string" && Array.isArray(s.points) && s.points.length >= 2)
        : [],
    }))
    .map(weldFloor)
    // Rooms are worked out afresh, so plans saved before a fix to finding them get it too
    // (rooms keep their names and floors).
    .map((f) => ({ ...f, rooms: detectRooms(f) }))
    .map(classifyWalls)
    // Plans saved when every wall sat centered on its line: what stood against a wall that now
    // sits flush with its neighbour moves over with it.
    .map((f) => (typeof saved.format === "number" && saved.format >= 2 ? f : reseatOnMovedWalls(f)));
  const northAngle = typeof saved.northAngle === "number" ? normalizeDegrees(saved.northAngle) : 0;
  // Layers added since the plan was saved start out shown; the old dimensions switch carries over.
  const legacy = saved as { showDimensions?: boolean };
  const layers = { ...DEFAULT_LAYERS, ...(saved.layers ?? {}) };
  // The Entourage layer (trees, shrubs and cars) became Cars: trees and shrubs went back outdoors.
  const legacyLayers = layers as Record<string, LayerState>;
  if (legacyLayers.entourage) {
    if (!saved.layers?.cars) layers.cars = legacyLayers.entourage;
    delete legacyLayers.entourage;
  }
  // The sketch can't be locked any more: only its own tool changes it.
  layers.sketch = { ...layers.sketch, locked: false };
  if (!saved.layers && legacy.showDimensions === false) layers.dimensions = { visible: false, locked: false };
  const openingPresets = {
    door: { ...DEFAULT_PRESETS.door, ...saved.openingPresets?.door },
    window: { ...DEFAULT_PRESETS.window, ...saved.openingPresets?.window },
  };
  const savedFixtures = saved.fixturePreset;
  // Each tool's next kind, if it's one of that tool's (older plans saved a single kind).
  const savedKinds = { ...savedFixtures?.kinds } as Partial<Record<PlacingCategory, FixtureKind>>;
  // For a while trees, shrubs and cars were all placed with an Entourage tool.
  const entourage = (savedFixtures?.kinds as Partial<Record<string, FixtureKind>> | undefined)?.entourage;
  if (entourage === "car") savedKinds.garage ??= entourage;
  else if (entourage) savedKinds.landscape ??= entourage;
  const legacyKind = (savedFixtures as { kind?: FixtureKind } | undefined)?.kind;
  if (legacyKind && FIXTURE_KINDS.includes(legacyKind)) {
    const c = fixtureType(legacyKind).category;
    if ((PLACING_CATEGORIES as string[]).includes(c) && !savedKinds[c as PlacingCategory]) savedKinds[c as PlacingCategory] = legacyKind;
  }
  const kinds = Object.fromEntries(
    PLACING_CATEGORIES.map((c) => {
      const k = savedKinds[c];
      return [c, k && FIXTURE_KINDS.includes(k) && fixtureType(k).category === c ? k : DEFAULT_PLACING_KINDS[c]];
    })
  ) as Record<PlacingCategory, FixtureKind>;
  const fixturePreset: FixturePreset = {
    kinds,
    rotation: typeof savedFixtures?.rotation === "number" ? squareDegrees(savedFixtures.rotation) : 0,
    sizes: { ...DEFAULT_FIXTURE_SIZES, ...savedFixtures?.sizes },
  };
  const counterPreset: CounterPreset = {
    kind: COUNTER_ORDER.includes(saved.counterPreset?.kind as CounterKind) ? saved.counterPreset!.kind : "base",
  };
  // Older saves name what was drawn by its build: framed, concrete, brick and stone were walls.
  const savedWall = saved.wallPreset as
    | (Partial<WallPreset> & { build?: string; thicknessIn?: Record<string, number> })
    | undefined;
  const oldBuild = savedWall?.build && (LEGACY_BUILDS[savedWall.build] ?? savedWall.build);
  const isMaterial = (m: unknown): m is WallMaterial => (WALL_MATERIALS as unknown[]).includes(m);
  const savedKind =
    savedWall?.kind ?? (isMaterial(oldBuild) ? "wall" : (oldBuild as WallKind | "column" | undefined));
  const wallPreset: WallPreset = {
    kind: WALL_PRESET_ORDER.includes(savedKind as WallKind) ? savedKind! : "wall",
    material: {
      wall: isMaterial(savedWall?.material?.wall) ? savedWall.material.wall : isMaterial(oldBuild) ? oldBuild : "framed",
      interior: isMaterial(savedWall?.material?.interior) ? savedWall.material.interior : "framed",
    },
    thicknessIn:
      savedWall?.thicknessIn && typeof savedWall.thicknessIn === "object"
        ? Object.fromEntries(
            Object.entries(savedWall.thicknessIn)
              .map(([key, t]) => {
                const [b, kind = "wall"] = key.split(":");
                return [`${LEGACY_BUILDS[b] ?? b}:${kind}`, t] as const;
              })
              .filter(([key, t]) => {
                const [b, kind] = key.split(":");
                return isMaterial(b) && thicknessOptionsIn(b, kind === "interior" ? "interior" : "exterior").includes(t as number);
              })
          )
        : {},
    column: COLUMN_KINDS.includes(savedWall?.column as FixtureKind) ? savedWall!.column! : "post",
  };
  const savedOutdoor = saved.outdoorPreset;
  const outdoorPreset: OutdoorPreset = {
    surface: SURFACE_KINDS.includes(savedOutdoor?.surface as SurfaceKind) ? savedOutdoor!.surface : "patio",
    materials: Object.fromEntries(
      Object.entries(savedOutdoor?.materials ?? {}).filter(
        ([k, m]) => k in OUTDOOR_KINDS && OUTDOOR_KINDS[k as OutdoorKind].materials.includes(m as OutdoorMaterial)
      )
    ),
    pathWidthIn: PATH_WIDTHS_IN.includes(savedOutdoor?.pathWidthIn as number) ? savedOutdoor!.pathWidthIn : DEFAULT_PATH_WIDTH_IN,
    bedCurved: savedOutdoor?.bedCurved === true,
  };
  const ignoredIssues = Array.isArray(saved.ignoredIssues) ? saved.ignoredIssues.filter((x) => typeof x === "string") : [];
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const zoom = typeof saved.zoom === "number" && Number.isFinite(saved.zoom) ? saved.zoom : blank.zoom;
  const pan =
    saved.pan && Number.isFinite(saved.pan.x) && Number.isFinite(saved.pan.y) ? { x: saved.pan.x, y: saved.pan.y } : blank.pan;
  return {
    floors,
    activeFloorId,
    northAngle,
    showGrid: bool(saved.showGrid, true),
    showFloorBelow: bool(saved.showFloorBelow, true),
    layers,
    openingPresets,
    fixturePreset,
    counterPreset,
    wallPreset,
    outdoorPreset,
    showNorthArrow: bool(saved.showNorthArrow, true),
    site: readSite(saved.site),
    sunStudy: {
      day: Number.isFinite(saved.sunStudy?.day) ? Math.min(365, Math.max(1, Math.round(saved.sunStudy!.day))) : blank.sunStudy.day,
      minutes: Number.isFinite(saved.sunStudy?.minutes) ? Math.min(1439, Math.max(0, saved.sunStudy!.minutes)) : blank.sunStudy.minutes,
    },
    ignoredIssues,
    showIssueMarkers: bool(saved.showIssueMarkers, true),
    zoom,
    pan,
    format: FORMAT_VERSION,
  };
}

// Handy for poking at the plan from the browser console while developing.
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { draftsman: typeof usePlanStore }).draftsman = usePlanStore;
}

export function useActiveFloor(): Floor {
  const floors = usePlanStore((s) => s.floors);
  const activeFloorId = usePlanStore((s) => s.activeFloorId);
  return floors.find((f) => f.id === activeFloorId)!;
}

export function useFloorBelow(): Floor | null {
  const floors = usePlanStore((s) => s.floors);
  const activeFloorId = usePlanStore((s) => s.activeFloorId);
  const active = floors.find((f) => f.id === activeFloorId);
  if (!active) return null;
  const below = floors
    .filter((f) => f.level < active.level)
    .sort((a, b) => b.level - a.level)[0];
  return below ?? null;
}
