"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Circle, Group, Layer, Rect, Shape, Stage, Text } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import type Konva from "konva";
import { COUNTER_ORDER, usePlanStore, useActiveFloor, useFloorBelow } from "@/lib/store";
import { nanoid } from "nanoid";
import type { Counter, CounterKind, Fixture, FixtureKind, Floor, Opening, Outdoor, OutdoorKind, Point, Tool } from "@/lib/types";
import { roomLineJoints, seriesJoints, wallInSeries, type ExtrudeIds } from "@/lib/planOps";
import { PIXELS_PER_FOOT, formatFeetInches, screenToWorld, worldToScreen } from "@/lib/units";
import { snapOff } from "@/lib/keys";
import {
  constrainToAngle,
  constrainToAxis,
  lockedDirection,
  onLine,
  distance,
  resolveSnap,
  slideToAnchor,
  snapToGrid,
  wallPolygon,
  type SnapTarget,
} from "@/lib/geometry";
import DimensionLayer, { DimensionHits, dimensionRuns, type DimensionRun } from "./DimensionLayer";
import DimensionEditor from "./DimensionEditor";
import { DOCK_MENUS, DOCK_RESERVE } from "./placePanel";
import GridLayer from "./GridLayer";
import OpeningLayer from "./OpeningLayer";
import RoomLayer, { RoomHighlight, roomLabelAnchor } from "./RoomLayer";
import RoomMenu from "./RoomMenu";
import { measureRoom, roomAt } from "@/lib/rooms";
import { WALL_KINDS, WALL_KIND_NAMES, WALL_TYPES, buildRing, wallKind, wallMaterial } from "@/lib/wallTypes";
import ScaleLegend from "./ScaleLegend";
import NorthArrow from "./NorthArrow";
import { useSheetStore } from "@/lib/sheet";
import FloorLayer from "./FloorLayer";
import SelectionBar from "./SelectionBar";
import { boxFrom, combine, itemAt, itemsInBox } from "@/lib/selection";
import { describeClip } from "@/lib/clipboard";
import {
  EMPTY_SELECTION,
  GARAGE_ORDER,
  LANDSCAPE_ORDER,
  WALL_PRESET_ORDER,
  garagePickNow,
  landscapePickNow,
  placingFixtureKind,
  placingGarageDoor,
  presetBuild,
  presetFixtureSize,
  presetWallThicknessIn,
  toolCategory,
  type MultiSelection,
  type OpeningPatch,
} from "@/lib/store";
import {
  doorWidthOptions,
  nearestStandardWidth,
  nextDoorStyle,
  nearestStandardWindowWidth,
  nextWindowStyle,
  openingWidthInches,
  swingReach,
  windowWidthOptions,
  swings,
  windowStyleLabel,
} from "@/lib/catalog";
import SpacingGuides from "./SpacingGuides";
import IssueLayer from "./IssueLayer";
import { checkFloor, issuesFor } from "@/lib/checks";
import { NO_GUIDES, evenlySpaced, snapOpeningOffset, type OpeningGuides } from "@/lib/openingSnap";
import WallToolbar from "./WallToolbar";
import SmartGuides from "./SmartGuides";
import { alignFaces, alignOffset, alignPoint, flushAnchors, flushCorner, outlineEdges, type AlignGuide } from "@/lib/alignment";
import { isStair } from "@/lib/stairs";
import ZoomControls from "./ZoomControls";
import { BulbIcon } from "../ui/Icons";
import WallLayer from "./WallLayer";
import OpeningMenu, { canFlip, flipPart } from "./OpeningMenu";
import { OpeningGhost, openingFrame } from "./OpeningLayer";
import { insetSide } from "@/lib/insetWindows";
import { clampOpeningOffset, isOverOpening, placeOpening, type OpeningPlacement } from "@/lib/openingPlacement";
import WallShape from "./WallShape";
import FixtureHits, { ChimneysFromBelow, FixtureDrawings, FixtureGhost, StairsFromBelow } from "./FixtureLayer";
import { SunMark, SunPatches, SunShadow } from "./SunLayer";
import { SUN_PANEL_HEIGHT } from "@/lib/sun";
import FixtureMenu from "./FixtureMenu";
import RotateHandle from "./RotateHandle";
import CounterHits, { CounterDraft, CounterDrawings, CounterEndHandles } from "./CounterLayer";
import CounterMenu, { counterKind, counterSet } from "./CounterMenu";
import { OutdoorDraft, OutdoorDrawings, OutdoorHandles, OutdoorHits, OutdoorSides } from "./OutdoorLayer";
import { EraserRing, SketchDrawing, pencilCursor } from "./SketchLayer";
import { sketchNotesAlong, sketchStrokes, straighten, strokeEndNear, strokesAlong, strokesNear } from "@/lib/sketch";
import { NoteDrawings, NoteEditor, NoteHits, NoteMenu, notePx } from "./NoteLayer";
import { NOTE_LINE_HEIGHT, NOTE_SIZES, NOTE_SIZE_ORDER, noteAt, noteBox, notes } from "@/lib/notes";
import type { Note, NoteSize } from "@/lib/types";
import OutdoorMenu from "./OutdoorMenu";
import {
  OUTDOOR_KINDS,
  SURFACE_KINDS,
  cleanPoints,
  curvesFor,
  isCurved,
  mergeCorners,
  onWallFace,
  isPatioKind,
  isSurface,
  outdoorMaterial,
  outdoorPolygons,
  outdoors,
  outdoorSide,
  snapOutdoorMove,
  snapOutdoorPoint,
  type OutdoorSnap,
} from "@/lib/outdoors";
import { DEFAULT_RUN_DEPTH_IN, counterFront, counterLength, counterOnLoop, faceNear, loopLength, loopPoint, projectToLoop, traceRun, unwrapLoop } from "@/lib/counters";
import {
  canFlipFixture,
  fixtureAt,
  fixtureAxes,
  flipFixture,
  type FlipAxis,
  fixtureSizeLabel,
  isMasonryFire,
  kindsIn,
  fixtureInches,
  fixtureName,
  fixtureNoun,
  nextFixtureKind,
  placeFixture,
  reshapeFixture,
  reverseStairFixture,
  stairPatch,
  stairFlareSides,
  sharesChimney,
  sizeAs,
  rotateDegrees,
  setInto,
  islandContents,
  fixtureOutline,
  wallBehind,
  sharedChimneys,
  outsideChimney,
  stepSizeChoice,
  fixtureLayer,
  type FixtureLayerId,
  isPlant,
  fixturePoint,
  fixtureType,
  type FixtureSize,
  type PlacingCategory,
} from "@/lib/fixtures";
import { useHandFont } from "./useHandFont";
import { wallEnds } from "@/lib/wallAxis";
import { defaultRisers, risersAs, stairSizeIn, stairSpanIn, stairTurn, turnsCorner } from "@/lib/stairs";
import { BLUE_PENCIL, BLUE_PENCIL_FILL, INK, LETTER_SPACING_EM, PAPER, POCHE, RED_PENCIL, drawInkLine, fillPolygon } from "@/lib/drafting";

const PAN_DRAG_THRESHOLD_PX = 4;
/**
 * How far each unit of a zoom gesture's delta zooms. A trackpad pinch sends many small deltas (a
 * few px each); a mouse wheel notch with Ctrl/Cmd sends one big one (~100), so that's capped to
 * keep a notch a gentle step (about 1.2x).
 */
const WHEEL_ZOOM_INTENSITY = 0.008;
const WHEEL_ZOOM_MAX_DELTA = 25;
/** What an ⌥-drag with Select copies, by the name of its hit shape. */
const COPYABLE = new Set(["wall", "fixture", "opening", "outdoor", "note"]);

/** How close (screen px) the cursor must be to a corner or wall to snap to it, at any zoom. */
const SNAP_TOLERANCE_PX = 10;

/** One line of guidance for whatever you're doing right now, so shortcuts are discoverable. */
/** The kind of the selected door or window, if one is selected (read fresh from the store). */
function selectedOpeningKind(): "door" | "window" | null {
  const state = usePlanStore.getState();
  if (!state.selectedOpeningId) return null;
  const floor = state.floors.find((f) => f.id === state.activeFloorId);
  return floor?.openings.find((o) => o.id === state.selectedOpeningId)?.kind ?? null;
}

/** The selected fixture, if one is (read fresh from the store). */
function selectedFixtureNow(): Fixture | null {
  const state = usePlanStore.getState();
  if (!state.selectedFixtureId) return null;
  const floor = state.floors.find((f) => f.id === state.activeFloorId);
  return floor?.fixtures.find((f) => f.id === state.selectedFixtureId) ?? null;
}

/** The selected counter run, if one is (read fresh from the store). */
function selectedCounterNow(): Counter | null {
  const state = usePlanStore.getState();
  if (!state.selectedCounterId) return null;
  const floor = state.floors.find((f) => f.id === state.activeFloorId);
  return floor?.counters.find((c) => c.id === state.selectedCounterId) ?? null;
}

/** The selected patio, deck, porch or path, if one is (read fresh from the store). */
function selectedOutdoorNow(): Outdoor | null {
  const state = usePlanStore.getState();
  if (!state.selectedOutdoorId) return null;
  const floor = state.floors.find((f) => f.id === state.activeFloorId);
  return floor?.outdoors?.find((o) => o.id === state.selectedOutdoorId) ?? null;
}

/** A rectangle's four corners, from two opposite ones. */
function rectCorners({ start, end }: { start: Point; end: Point }): Point[] {
  return [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }];
}

/** The key that places (and steps through) a fixture's kind: B, A, F; an island's is C. */
const CATEGORY_KEY = {
  bath: "B",
  appliance: "A",
  fireplace: "E",
  furniture: "F",
  casework: "C",
  structure: "W",
  stair: "T",
  landscape: "L",
  // G steps what the Garage tool puts in, not a car or charger that's selected.
  garage: null,
} as const;
const KEY_TOOLS = { b: "bath", a: "appliance", e: "fireplace", f: "furniture", t: "stair", l: "landscape" } as const;

const COUNTER_KIND_ORDER = COUNTER_ORDER;
/** How deep each kind of run is, in feet. */
function counterDepth(kind: CounterKind): number {
  return DEFAULT_RUN_DEPTH_IN[kind] / 12;
}
/** With the Counter tool: what a click starts, and what C gives next. */
const RUN_HINTS: Record<CounterKind, { start: string; next: string }> = {
  base: { start: "a run of base cabinets", next: "uppers" },
  upper: { start: "a run of upper cabinets", next: "an island" },
  rod: { start: "a closet rod", next: "shelves" },
  shelves: { start: "closet shelves", next: "built-in cabinets" },
  tall: { start: "built-in cabinets", next: "base cabinets" },
};
/** How close (feet) to a wall's face a click must be to start a counter run there. */
const COUNTER_REACH_FT = 2.5;

/** A corner picked to nudge: where walls meet, or one of a bed's, patio's or path's corners. */
type PickedJoint =
  | { kind: "node"; floorId: string; nodeId: string }
  | { kind: "outdoor"; floorId: string; outdoorId: string; index: number };

/** Where a picked corner is now, if it's still there on this floor. */
function jointPoint(joint: PickedJoint | null, floor: Floor): Point | null {
  if (!joint || joint.floorId !== floor.id) return null;
  if (joint.kind === "node") {
    const used = floor.walls.some((w) => w.startNodeId === joint.nodeId || w.endNodeId === joint.nodeId);
    return used ? (floor.nodes[joint.nodeId]?.point ?? null) : null;
  }
  return outdoors(floor).find((o) => o.id === joint.outdoorId)?.points[joint.index] ?? null;
}

function contextualHint({
  tool,
  drafting,
  selectedWall,
  selectedWallInSeries,
  selectedOpening,
  selectedSwings,
  selectedRoom,
  hasWalls,
  wallsLocked,
  multiCount,
  clipboard,
  placing,
  placingSwings,
  blocked,
  fixturesLocked,
  selectedFixture,
  placingFixture,
  placingFreeStanding,
  placingInCorner,
  placingLinesUp,
  selectedCounter,
  counterTool,
  wallTool,
}: {
  tool: Tool;
  drafting: boolean;
  selectedWall: boolean;
  /** Whether it's one stretch of a longer run of walls, so ⌃-drag pulls it out of the run. */
  selectedWallInSeries: boolean;
  selectedOpening: "door" | "window" | null;
  /** Whether the selected door or window swings (and so can be flipped). */
  selectedSwings: boolean;
  selectedRoom: boolean;
  hasWalls: boolean;
  wallsLocked: boolean;
  /** How many things the Multi-select tool has picked. */
  multiCount: number;
  /** What's on the clipboard ("4 walls · 1 door"), if anything. */
  clipboard: string | null;
  /** What the Door or Window tool will place, e.g. "2'-8\" single door". */
  placing: string;
  /** Whether the door about to be placed has a swing (pocket doors and openings don't). */
  placingSwings: boolean;
  /** Why the opening under the cursor can't be placed, with the width it needs. */
  blocked: { reason: "overlap" | "too-short"; width: number } | null;
  /** The layer the current tool places on, if it's locked or hidden ("Fixtures", "Furniture"). */
  fixturesLocked: string | null;
  /** What the selected fixture is ("tub") and the key that steps its type, if one is selected. */
  selectedFixture: { name: string; key: string | null } | null;
  /** What the Bath, Appliance or Furniture tool will place, e.g. "5'-0\" × 2'-6\" tub". */
  placingFixture: string;
  /** Whether what's placed stands out in the room rather than against a wall (a dining table). */
  placingFreeStanding: boolean;
  /** Whether it's built into a corner (a corner fireplace). */
  placingInCorner: boolean;
  /** Whether it lines up with one backed onto the other side of the wall (a fireplace). */
  placingLinesUp: boolean;
  /** What the selected counter run is ("counter", "upper cabinets"), if one is selected. */
  selectedCounter: string | null;
  /** With the Counter tool: what it lays, and whether a run is being drawn. */
  counterTool: { kind: CounterKind | "island"; drawing: boolean; island: string };
  /** With the Wall tool: what it draws ("concrete wall"), the next one W gives, and whether that comes in thicknesses. */
  wallTool: { name: string; next: string; column: boolean; sized: boolean };
}): string {
  if (blocked?.reason === "overlap") return `Not enough room here · It would overlap the opening next to it`;
  if (blocked?.reason === "too-short")
    return `This wall is too short for a ${formatFeetInches(blocked.width)} ${tool === "door" ? "door" : "window"}`;
  if (wallsLocked && (tool === "wall" || tool === "door" || tool === "window" || tool === "stair"))
    return "Walls are locked · Unlock them under View → Layers to draw";
  if (fixturesLocked) return `${fixturesLocked} is locked or hidden · Turn it back on under View → Layers`;
  switch (tool) {
    case "counter":
      if (counterTool.kind === "island")
        return `Click to add a ${counterTool.island} · Tab for the next size, R to turn it · C for a closet rod`;
      if (counterTool.drawing) return "Click to end the run · It follows the walls round corners · Esc to stop";
      if (selectedCounter) return "C switches its type · Click along a wall to start another run";
      return `Click along a wall to start ${RUN_HINTS[counterTool.kind].start} · C for ${RUN_HINTS[counterTool.kind].next}`;
    case "stair":
      if (selectedFixture)
        return "T for the next type, Tab for the next width · R turns it · Arrow keys nudge · Click elsewhere to add another";
      return `Click to add a ${placingFixture} · ${
        placingInCorner ? "It backs onto the nearest wall, its landing into a corner" : "It backs onto the nearest wall"
      } · R turns it, ⌘ for free`;
    case "bath":
    case "appliance":
    case "fireplace":
    case "furniture":
    case "landscape":
    case "garage":
      if (selectedFixture)
        return `${selectedFixture.key ? `${selectedFixture.key} for the next type, ` : ""}Tab for the next size · R turns it, ⇧R by 15° · Arrow keys nudge · Click elsewhere to add another`;
      return `Click to add a ${placingFixture} · ${
        placingFreeStanding ? "It stands where you click" : placingInCorner
          ? "It fits into the nearest corner"
          : placingLinesUp
            ? "It backs onto the nearest wall, in line with a fireplace behind it"
            : "It backs onto the nearest wall"
      } · R turns it, ⌘ for free`;
    case "wall":
      if (wallTool.column)
        return `Click to add a ${wallTool.name} · Snaps to corners and into walls, ⌘ for free · Tab for the size, W for the next`;
      return drafting
        ? `Click to place the next corner · Shift locks to 45° steps · Esc to stop · W for ${wallTool.next}`
        : `Click to start ${/^[aeiou]/.test(wallTool.name) ? "an" : "a"} ${wallTool.name} · Snaps to corners, along walls, and 15° angles · ${
            wallTool.sized ? "Tab for what it's built of, " : ""
          }W for ${wallTool.next}`;
    case "door":
      if (selectedOpening === "door")
        return "D for the next type, Tab for the next width · Drag or arrow keys slide it · Click another wall to add another door";
      return hasWalls
        ? `Click a wall to add a ${placing}${placingSwings ? " · Swings toward your cursor's side, ⇧H / ⇧V flip it" : ""} · Snaps to even spacing, ⌘ for free`
        : "Draw some walls first (W)";
    case "window":
      if (selectedOpening === "window")
        return "S for the next type, Tab for the next width · Drag or arrow keys slide it · Click another wall to add another window";
      return hasWalls ? `Click a wall to add a ${placing} · Snaps to center and even spacing, ⌘ for free` : "Draw some walls first (W)";
    case "patio":
    case "path":
    case "bed":
    case "sketch":
    case "text":
      return "";
    case "multiselect":
      if (wallsLocked) return "Walls are locked · Unlock them under View → Layers to select them";
      if (multiCount > 0) return "Drag or arrow keys move them, ⌥-drag a copy, ⇧ to keep in line · ⌘D duplicates · ⌘C copies, ⌘X cuts · X deletes";
      if (clipboard) return `⌘V pastes ${clipboard} in the spot it came from · Change floors first to put it on another`;
      return "Drag right to pick what's wholly inside · Drag left to pick anything it touches · ⌘A for everything";
    case "select":
      if (selectedOpening === "door")
        return selectedSwings
          ? "D for the next type, Tab for the next width · Drag or arrow keys slide it · ⇧H / ⇧V flip it"
          : "D for the next type, Tab for the next width · Drag or arrow keys slide it, ⌘ for free";
      if (selectedOpening === "window")
        return selectedSwings
          ? "S for the next type, Tab for the next width · Drag or arrow keys slide it · ⇧H / ⇧V flip it"
          : "S for the next type, Tab for the next width · Drag or arrow keys slide it, ⌘ for free";
      if (selectedFixture)
        return `${selectedFixture.key ? `${selectedFixture.key} for the next type, ` : ""}Tab for the next size · R turns it, ⇧R by 15° · Drag (⌘ for free, ⇧ in line, ⌥ a copy) or arrow keys to move · ⇧-click picks more · X removes`;
      if (selectedCounter) return "C switches its type · Drag an end to make it longer or shorter · Delete or X removes";
      if (selectedRoom) return "Name the room and pick its floor · Enter to finish · Click another room to edit it";
      if (selectedWall && selectedWallInSeries)
        return "W for the next kind, Tab what it's built of · Drag or arrow keys move it, ⌥-drag a copy, ⌃-drag pulls it out of its run · ⇧-click picks more · X removes";
      if (selectedWall) return "W for the next kind, Tab what it's built of · Drag or arrow keys move it, drag an end to reshape (double-click one to nudge), ⌘ for free · ⇧-click picks more · X removes";
      if (wallsLocked) return "Walls are locked · Click a room to name it and pick its floor";
      return "Click anything to edit it · Click a dimension to type it · Drag the background to pan";
  }
}

/** Room kept clear on the right for the zoom controls. */
const ZOOM_RESERVE = 150;

/**
 * The hint along the bottom. Centered, unless a menu is docked in the bottom left corner: then
 * centered in what's left to its right (cut short with an ellipsis if it can't all fit).
 */
function HintBar({ text, docked = false }: { text: string; docked?: boolean }) {
  const free = `(100% - ${DOCK_RESERVE}px - ${ZOOM_RESERVE}px)`;
  return (
    <div
      className="pointer-events-none absolute bottom-4 z-10 flex -translate-x-1/2 select-none items-center gap-2 whitespace-nowrap rounded-full bg-white/95 py-1.5 pl-2 pr-3.5 text-xs font-medium text-slate-600 shadow-float"
      style={docked ? { left: `calc(${DOCK_RESERVE}px + ${free} / 2)`, maxWidth: `calc(${free})` } : { left: "50%" }}
    >
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-600">
        <BulbIcon size={13} strokeWidth={2} />
      </span>
      <span className="min-w-0 truncate">{text}</span>
    </div>
  );
}

function drawCrosshair(ctx: CanvasRenderingContext2D, c: Point) {
  ctx.save();
  ctx.strokeStyle = BLUE_PENCIL;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c.x - 7, c.y);
  ctx.lineTo(c.x + 7, c.y);
  ctx.moveTo(c.x, c.y - 7);
  ctx.lineTo(c.x, c.y + 7);
  ctx.stroke();
  ctx.restore();
}

/** Fixtures besides stairs that walls are built tight against, so a dragged wall snaps to their sides. */
const FLUSH_KINDS: ReadonlySet<FixtureKind> = new Set<FixtureKind>(["shower", "tub", "vanity", "sink", "farmhouse-sink"]);

export default function PlanCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const tool = usePlanStore((s) => s.tool);
  const setTool = usePlanStore((s) => s.setTool);
  const showGrid = usePlanStore((s) => s.showGrid);
  const gridSize = usePlanStore((s) => s.gridSize);
  const showFloorBelow = usePlanStore((s) => s.showFloorBelow);
  const layers = usePlanStore((s) => s.layers);
  const setLayer = usePlanStore((s) => s.setLayer);
  const setRoomFloor = usePlanStore((s) => s.setRoomFloor);
  const showDimensions = layers.dimensions.visible;
  const wallsLocked = layers.walls.locked;
  // Drawing and editing walls (and their doors and windows) is off while the walls layer is locked.
  const drawingTool = tool === "wall" || tool === "door" || tool === "window";
  const canEditWalls = !wallsLocked;
  const showNorthArrow = usePlanStore((s) => s.showNorthArrow);
  // The sheet's colors are swapped in place (see sheet.ts); remounting the stage redraws it all.
  const sheetStyle = useSheetStore((s) => s.style);
  const zoom = usePlanStore((s) => s.zoom);
  const pan = usePlanStore((s) => s.pan);
  const setZoom = usePlanStore((s) => s.setZoom);
  const setPan = usePlanStore((s) => s.setPan);
  const moveNode = usePlanStore((s) => s.moveNode);
  const moveNodes = usePlanStore((s) => s.moveNodes);
  const extrudeWall = usePlanStore((s) => s.extrudeWall);
  const placeWall = usePlanStore((s) => s.placeWall);
  const deleteWall = usePlanStore((s) => s.deleteWall);
  const restyleWalls = usePlanStore((s) => s.restyleWalls);
  const wallPreset = usePlanStore((s) => s.wallPreset);
  const setWallPreset = usePlanStore((s) => s.setWallPreset);
  const joinCorner = usePlanStore((s) => s.joinCorner);
  const stretchPlan = usePlanStore((s) => s.stretchPlan);
  // True while a wall or one of its corners is being dragged.
  const [wallGesture, setWallGesture] = useState(false);
  const addOpening = usePlanStore((s) => s.addOpening);
  const moveOpening = usePlanStore((s) => s.moveOpening);
  const deleteOpening = usePlanStore((s) => s.deleteOpening);
  const flipDoor = usePlanStore((s) => s.flipDoor);
  const selectedWallId = usePlanStore((s) => s.selectedWallId);
  const selectedOpeningId = usePlanStore((s) => s.selectedOpeningId);
  const selectWall = usePlanStore((s) => s.selectWall);
  const selectOpening = usePlanStore((s) => s.selectOpening);
  const selectedRoomId = usePlanStore((s) => s.selectedRoomId);
  const selectRoom = usePlanStore((s) => s.selectRoom);
  const renameRoom = usePlanStore((s) => s.renameRoom);
  const undo = usePlanStore((s) => s.undo);
  const redo = usePlanStore((s) => s.redo);
  const beginBatch = usePlanStore((s) => s.beginBatch);
  const endBatch = usePlanStore((s) => s.endBatch);
  const transact = usePlanStore((s) => s.transact);
  const multiSelection = usePlanStore((s) => s.multiSelection);
  const clipboard = usePlanStore((s) => s.clipboard);
  const openingPresets = usePlanStore((s) => s.openingPresets);
  const ignoredIssues = usePlanStore((s) => s.ignoredIssues);
  const setMultiSelection = usePlanStore((s) => s.setMultiSelection);
  const deleteSelection = usePlanStore((s) => s.deleteSelection);
  const fixturePreset = usePlanStore((s) => s.fixturePreset);
  const setFixturePreset = usePlanStore((s) => s.setFixturePreset);
  const addFixture = usePlanStore((s) => s.addFixture);
  const updateFixture = usePlanStore((s) => s.updateFixture);
  const deleteFixture = usePlanStore((s) => s.deleteFixture);
  const selectedFixtureId = usePlanStore((s) => s.selectedFixtureId);
  const selectFixture = usePlanStore((s) => s.selectFixture);
  const counterPreset = usePlanStore((s) => s.counterPreset);
  const setCounterPreset = usePlanStore((s) => s.setCounterPreset);
  const addCounter = usePlanStore((s) => s.addCounter);
  const updateCounter = usePlanStore((s) => s.updateCounter);
  const deleteCounter = usePlanStore((s) => s.deleteCounter);
  const selectedCounterId = usePlanStore((s) => s.selectedCounterId);
  const selectCounter = usePlanStore((s) => s.selectCounter);
  const outdoorPreset = usePlanStore((s) => s.outdoorPreset);
  const setOutdoorPreset = usePlanStore((s) => s.setOutdoorPreset);
  const addOutdoor = usePlanStore((s) => s.addOutdoor);
  const updateOutdoor = usePlanStore((s) => s.updateOutdoor);
  const deleteOutdoor = usePlanStore((s) => s.deleteOutdoor);
  const selectedOutdoorId = usePlanStore((s) => s.selectedOutdoorId);
  const selectOutdoor = usePlanStore((s) => s.selectOutdoor);
  // Fixtures can be placed, picked and moved while their layer is shown and unlocked.
  const fixturesEditable = layers.fixtures.visible && !layers.fixtures.locked;
  const furnitureEditable = layers.furniture.visible && !layers.furniture.locked;
  const outdoorsEditable = layers.outdoors.visible && !layers.outdoors.locked;
  const carsEditable = layers.cars.visible && !layers.cars.locked;
  const layerEditable = (layer: FixtureLayerId) =>
    layer === "furniture"
      ? furnitureEditable
      : layer === "walls"
        ? canEditWalls
        : layer === "cars"
          ? carsEditable
          : layer === "outdoors"
            ? outdoorsEditable
            : fixturesEditable;
  /** Whether a fixture of this kind can be picked and moved (its layer is shown and unlocked). */
  const canEditKind = (kind: FixtureKind) => layerEditable(fixtureLayer(kind));
  const placingCategory = toolCategory(tool);
  const placingKindNow = placingCategory ? fixturePreset.kinds[placingCategory] : null;
  // The Wall tool set to columns places them like fixtures.
  const columnMode = tool === "wall" && wallPreset.kind === "column";
  // The tool's own layer: what it places goes on (furniture for Furniture, cars for a car...).
  const toolLayer: FixtureLayerId | null =
    tool === "patio" || tool === "path" || tool === "bed"
      ? "outdoors"
      : placingKindNow
        ? fixtureLayer(placingKindNow)
        : tool === "counter"
          ? "fixtures"
          : null;
  const toolEditable = toolLayer ? layerEditable(toolLayer) : true;
  // The Patio tool, and Landscape set to beds or paths, draw an outline or a line, a click at a time.
  const outdoorKindNow: OutdoorKind | null =
    tool === "patio" ? outdoorPreset.surface : tool === "path" ? "path" : tool === "bed" ? "bed" : null;
  // Placing a sink, range or dishwasher: an island takes one, rather than catching the click.
  const intoIslands = placingKindNow !== null && !!fixtureType(placingKindNow).inCounter;

  const font = useHandFont();
  const activeFloor = useActiveFloor();
  const floorBelow = useFloorBelow();
  const sunOn = usePlanStore((s) => s.sunOn);
  // The floor a stair drawn here climbs to: the next one up.
  const allFloors = usePlanStore((s) => s.floors);
  const floorsBelow = useMemo(() => allFloors.filter((f) => f.level < activeFloor.level), [allFloors, activeFloor.level]);
  const floorAboveName = usePlanStore((s) => {
    const active = s.floors.find((f) => f.id === s.activeFloorId);
    const above = active && s.floors.filter((f) => f.level > active.level).sort((a, b) => a.level - b.level)[0];
    return above?.name ?? null;
  });

  // Where the wall being drawn starts, and where the cursor would put its other end (or, before
  // drawing starts, where the first click would land). Both are fully snapped targets.
  const [chainStart, setChainStart] = useState<SnapTarget | null>(null);
  const [hoverTarget, setHoverTarget] = useState<SnapTarget | null>(null);
  // With the Door or Window tool: where one would go if you clicked now.
  // Where the cursor is while placing a door or window (screen px), and whether ⌘ is held. The
  // preview is worked out from this on every render, so it updates the moment anything it
  // depends on changes (a new type or width from the keyboard, ⌘, an undo), not just on a move.
  const [placementPointer, setPlacementPointer] = useState<{ pointer: Point; free: boolean } | null>(null);
  // ⇧H / ⇧V before placing: the door, window or fixture on the cursor flipped across the screen
  // from how it would come in. For the tool it was set with, and the next one placed only.
  const [placeFlipState, setPlaceFlip] = useState<{ tool: Tool; h: boolean; v: boolean }>({ tool, h: false, v: false });
  const placeFlip = placeFlipState.tool === tool ? placeFlipState : { tool, h: false, v: false };
  const flipsBefore = useRef<"opening" | "fixture" | null>(null);
  const drafting = chainStart !== null;

  const [isPanning, setIsPanning] = useState(false);
  // Holding Space pans from any tool, as in most drawing apps.
  const [spaceHeld, setSpaceHeld] = useState(false);
  // ⌥ held, and whether the pointer is over something picked with Multi-select: together, the
  // copy cursor, since an ⌥-drag from there duplicates.
  const [altHeld, setAltHeld] = useState(false);
  const [overPicked, setOverPicked] = useState(false);
  // ⌥ as of the last key or press: read when a drag starts, to make it a copy.
  const altRef = useRef(false);
  // With Select: whether the pointer is over something an ⌥-drag copies, and whether a copy is
  // being dragged now. Both for the copy cursor.
  const [overCopyable, setOverCopyable] = useState(false);
  const [copyDragging, setCopyDragging] = useState(false);
  // Copies made for an ⌥-drag that are being carried: a fixture's copy by the original's id, and
  // each copied island with just its own copied sink (not the original sitting under it).
  const fixtureCopyRef = useRef<Map<string, string> | null>(null);
  // Where the fixture being dragged was when the drag began: ⇧ keeps it in line with there.
  const fixtureDragStart = useRef<Point | null>(null);
  const selectedBefore = useRef<MultiSelection | null>(null);
  // Multi-select came from ⇧-clicking a second thing in Select: once the picks are down to one
  // or none, it's back to Select (with that one selected).
  const multiFromSelect = useRef(false);
  useEffect(() => {
    if (tool !== "multiselect") {
      multiFromSelect.current = false;
      return;
    }
    if (!multiFromSelect.current) return;
    const { walls, openings, fixtures, counters } = multiSelection;
    if (walls.length + openings.length + fixtures.length + counters.length > 1) return;
    multiFromSelect.current = false;
    const s = usePlanStore.getState();
    s.setTool("select");
    if (walls[0]) s.selectWall(walls[0]);
    else if (openings[0]) s.selectOpening(openings[0]);
    else if (fixtures[0]) s.selectFixture(fixtures[0]);
    else if (counters[0]) s.selectCounter(counters[0]);
  }, [tool, multiSelection]);
  const islandCarry = useRef<Map<string, string[]> | null>(null);
  const stageRef = useRef<Konva.Stage>(null);
  // The Multi-select tool's selection box (screen px), and whether Shift adds to what's picked.
  const [marquee, setMarquee] = useState<{ start: Point; end: Point; additive: boolean } | null>(null);
  const isPanningRef = useRef(false);
  const panStartRef = useRef<Point>({ x: 0, y: 0 });
  const panOriginRef = useRef<Point>({ x: 0, y: 0 });

  const mouseDownRef = useRef<{ pos: Point; targetIsEmpty: boolean; onFixture: boolean; onNote?: boolean } | null>(null);
  // A multi-selection being dragged: where it was grabbed (feet) and how far it's been moved so
  // far, to the inch. `moving` once it's past the drag threshold.
  // With ⌥ held, it's a copy that's carried away, and the originals stay.
  const groupDrag = useRef<{ start: Point; applied: Point; moving: boolean; duplicate: boolean } | null>(null);
  const [groupMoving, setGroupMoving] = useState<"move" | "copy" | null>(null);
  const draggedRef = useRef(false);

  function beginPan(from: Point) {
    isPanningRef.current = true;
    setIsPanning(true);
    panStartRef.current = from;
    panOriginRef.current = pan;
  }

  function endPan() {
    isPanningRef.current = false;
    setIsPanning(false);
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** The opening with its position on its wall, for the menu and flip shortcuts. */
  const openingWithFrame = useCallback(
    (id: string) => {
      const opening = activeFloor.openings.find((o) => o.id === id);
      const wall = opening && activeFloor.walls.find((w) => w.id === opening.wallId);
      const [start, end] = wall ? wallEnds(activeFloor, wall) : [];
      if (!opening || !wall || !start || !end) return null;
      return { opening, wall, frame: openingFrame(opening, start, end) };
    },
    [activeFloor]
  );

  function openingPlacementAt(pointer: Point, kind: "door" | "window", free = false): OpeningPlacement | null {
    const placement = placeOpening(
      activeFloor,
      kind,
      screenToWorld(pointer, zoom, pan),
      SNAP_TOLERANCE_PX / (PIXELS_PER_FOOT * zoom),
      free,
      kind === "door"
        ? openingPresets.door
        : { widthIn: openingPresets.window.widthIn, windowStyle: openingPresets.window.style }
    );
    if (!placement) return null;
    return { ...placement, input: flipOpeningInput(placement.input, placement.wallStart, placement.wallEnd) };
  }

  /** A door or window about to be placed, with any ⇧H / ⇧V flips applied, as they'd look on screen. */
  function flipOpeningInput(input: Omit<Opening, "id">, start: Point, end: Point): Omit<Opening, "id"> {
    let next = input;
    for (const axis of ["horizontal", "vertical"] as const) {
      if (!(axis === "horizontal" ? placeFlip.h : placeFlip.v)) continue;
      const part = flipPart(axis, { dir: { x: end.x - start.x, y: end.y - start.y } });
      if (!canFlip(part, { ...next, id: "" })) continue;
      next = part === "hinge" ? { ...next, hingeAtEnd: !next.hingeAtEnd } : { ...next, swing: next.swing === -1 ? 1 : -1 };
    }
    return next;
  }

  // Spacing guides while a door or window is slid along its wall.
  const [openingGuides, setOpeningGuides] = useState<OpeningGuides>(NO_GUIDES);

  /** Slides an opening, settling it where the spacing comes out even (unless ⌘ is held). */
  function slideOpening(id: string, offset: number, free: boolean) {
    const opening = activeFloor.openings.find((o) => o.id === id);
    if (!opening) return;
    const snap = snapOpeningOffset(activeFloor, opening.wallId, opening.width, offset, {
      tolerance: snapTolerance,
      excludeId: id,
      free,
    });
    setOpeningGuides(snap.guides);
    const wall = activeFloor.walls.find((w) => w.id === opening.wallId);
    const a = wall && activeFloor.nodes[wall.startNodeId]?.point;
    const b = wall && activeFloor.nodes[wall.endNodeId]?.point;
    moveOpening(id, a && b ? clampOpeningOffset(snap.offset, opening.width, distance(a, b)) : snap.offset);
  }

  /** Spaces every door and window on a wall evenly (one alone is centered), as one undo step. */
  function spaceEvenly(wallId: string) {
    const offsets = evenlySpaced(activeFloor, wallId);
    if (!offsets) return;
    transact(() => {
      for (const [id, offset] of Object.entries(offsets)) moveOpening(id, offset);
    });
  }

  /** Where a dragged corner lands: Shift keeps its wall at a multiple of 45° from the corner at the other end. */
  // Smart guides for the corner or wall being dragged.
  const [dragGuides, setDragGuides] = useState<AlignGuide[]>([]);
  const snapTolerance = SNAP_TOLERANCE_PX / (PIXELS_PER_FOOT * zoom);

  // Dimensions: the run under the pointer, and the one being edited.
  const [hoveredRun, setHoveredRun] = useState<string | null>(null);
  const [editingRun, setEditingRun] = useState<DimensionRun | null>(null);

  /**
   * Sets a dimension run to `length` by stretching the plan: everything past a cut just inside
   * the run's far end (right, or down) slides over, so only that run changes.
   */
  function applyDimension(run: DimensionRun, length: number) {
    const axis = run.side === "top" || run.side === "bottom" ? "x" : "y";
    const maxThickness = Math.max(0, ...activeFloor.walls.map((w) => w.thickness));
    // Cut just short of the far end's corner (corners sit half a wall in from an outside face),
    // but never in the near half, so the near end stays put.
    const cut = Math.max((run.a + run.b) / 2, run.b - maxThickness / 2 - 1 / 24);
    stretchPlan(axis, cut, length - (run.b - run.a));
  }

  // What a dragged corner will join when it's let go: another corner, or a wall (making a T).
  type JoinTarget = { nodeId: string; point: Point } | { wallId: string; point: Point };
  const [joinTarget, setJoinTarget] = useState<JoinTarget | null>(null);
  const joinRef = useRef<{ nodeId: string; target: JoinTarget | null } | null>(null);

  // What walls are built tight against: the sides of the stairs here (and of those coming up
  // from the floor below), as a stair well's walls are; of showers and alcove tubs, framed in on
  // three sides; and of vanities and sinks, often set in a niche. A wall dragged beside one sets
  // its face flush with it.
  const flushOutlines = useMemo(
    () =>
      [
        ...activeFloor.fixtures.filter((f) => (isStair(f.kind) && f.kind !== "stair-spiral") || FLUSH_KINDS.has(f.kind)),
        ...(floorBelow?.fixtures ?? []).filter((f) => isStair(f.kind) && f.kind !== "stair-spiral"),
      ].map(fixtureOutline),
    [activeFloor.fixtures, floorBelow]
  );
  const flushEdges = useMemo(() => outlineEdges(flushOutlines), [flushOutlines]);

  /** A corner or wall the dragged corner `nodeId` is close enough to join, if any. */
  function findJoinTarget(point: Point, nodeId: string, axis: { origin: Point; dir: Point } | null): JoinTarget | null {
    const attached = activeFloor.walls.filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId);
    const neighbors = new Set(attached.flatMap((w) => [w.startNodeId, w.endNodeId]));
    const onAxis = (p: Point) => !axis || onLine(p, axis.origin, axis.dir);

    let bestNode: { nodeId: string; point: Point; d: number } | null = null;
    for (const node of Object.values(activeFloor.nodes)) {
      if (neighbors.has(node.id) || !onAxis(node.point)) continue;
      const d = distance(node.point, point);
      if (d < snapTolerance && (!bestNode || d < bestNode.d)) bestNode = { nodeId: node.id, point: node.point, d };
    }
    if (bestNode) return { nodeId: bestNode.nodeId, point: bestNode.point };
    if (axis) return null; // with Shift, only corners on the locked line (square, or at 45°)

    let bestWall: { wallId: string; point: Point; d: number } | null = null;
    for (const wall of activeFloor.walls) {
      if (wall.startNodeId === nodeId || wall.endNodeId === nodeId) continue;
      const a = activeFloor.nodes[wall.startNodeId]?.point;
      const b = activeFloor.nodes[wall.endNodeId]?.point;
      if (!a || !b) continue;
      const len = distance(a, b);
      const along = Math.max(0, Math.min(len, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (len || 1)));
      if (along <= snapTolerance || along >= len - snapTolerance) continue;
      const inOpening = activeFloor.openings.some(
        (o) => o.wallId === wall.id && Math.abs(along - o.offset) < o.width / 2 + wall.thickness / 2
      );
      if (inOpening) continue;
      const onWall = { x: a.x + ((b.x - a.x) * along) / len, y: a.y + ((b.y - a.y) * along) / len };
      const d = distance(onWall, point);
      if (d < Math.max(snapTolerance, wall.thickness / 2) && (!bestWall || d < bestWall.d)) {
        bestWall = { wallId: wall.id, point: onWall, d };
      }
    }
    if (!bestWall) return null;
    // Beside a stair, slide along the wall it's joining to where it'll sit flush.
    const host = activeFloor.walls.find((w) => w.id === bestWall.wallId);
    const a = host && activeFloor.nodes[host.startNodeId]?.point;
    const b = host && activeFloor.nodes[host.endNodeId]?.point;
    const anchors = cornerThicknesses(nodeId).flatMap((t) => flushAnchors(flushOutlines, t));
    const flush = a && b ? slideToAnchor(bestWall.point, a, b, anchors, snapTolerance) : null;
    const clear =
      flush &&
      !activeFloor.openings.some(
        (o) => o.wallId === bestWall.wallId && Math.abs(distance(a!, flush) - o.offset) < o.width / 2 + host!.thickness / 2
      );
    return { wallId: bestWall.wallId, point: clear ? flush : bestWall.point };
  }

  /** How thick the walls meeting at a corner are, each once. */
  function cornerThicknesses(nodeId: string): number[] {
    return [...new Set(activeFloor.walls.filter((w) => w.startNodeId === nodeId || w.endNodeId === nodeId).map((w) => w.thickness))];
  }

  /**
   * Where a dragged corner lands: onto a corner or wall it can join, else flush beside a stair it's
   * brought up to, else square to its wall with Shift, lined up with other corners. With ⌘ (`free`), exactly where it's put (still square
   * with Shift).
   */
  function placeCorner(point: Point, otherEnd: Point, shift: boolean, nodeId: string, free = false): Point {
    if (free) {
      joinRef.current = { nodeId, target: null };
      setJoinTarget(null);
      setDragGuides([]);
      return shift ? constrainToAngle(otherEnd, point) : point;
    }
    const grid = showGrid ? gridSize : undefined;
    const exclude = new Set([nodeId]);
    const locked = shift ? constrainToAngle(otherEnd, point, grid) : null;
    const target = findJoinTarget(locked ?? point, nodeId, locked ? { origin: otherEnd, dir: lockedDirection(otherEnd, point) } : null);
    joinRef.current = { nodeId, target };
    setJoinTarget(target);
    if (target) {
      setDragGuides([]);
      return target.point;
    }
    const aligned = shift
      ? alignPoint(constrainToAngle(otherEnd, point, grid), activeFloor, {
          tolerance: snapTolerance,
          exclude,
          ray: { origin: otherEnd, through: constrainToAngle(otherEnd, point) },
          extra: cornerThicknesses(nodeId).flatMap((t) => flushAnchors(flushOutlines, t)),
        })
      : alignPoint(grid ? snapToGrid(point, grid) : point, activeFloor, { tolerance: snapTolerance, exclude });
    // Beside a stair, flush with it comes first: that's surely what's meant, even when another
    // corner or the grid is nearer. (Measured from the cursor, so the grid can't step over it.)
    const flush = shift ? null : flushCorner(point, cornerThicknesses(nodeId), flushEdges, { tolerance: snapTolerance });
    if (flush && (flush.x !== null || flush.y !== null)) {
      const at = { x: flush.x ?? aligned.point.x, y: flush.y ?? aligned.point.y };
      setDragGuides([...alignPoint(at, activeFloor, { tolerance: 0, exclude }).guides, ...flush.guides(at)]);
      return at;
    }
    setDragGuides(aligned.guides);
    return aligned.point;
  }

  // Drawing a wall: where its centerline goes to sit flush beside a stair (see flushOutlines).
  // It's inside the house, so a framed one is a partition.
  const drawThickness =
    wallPreset.kind === "column" ? WALL_TYPES.interior.thickness : presetWallThicknessIn(wallPreset, "interior") / 12;
  const wallAnchors = useMemo(() => flushAnchors(flushOutlines, drawThickness), [flushOutlines, drawThickness]);

  /**
   * Where a whole wall dragged by `delta` settles: either end lined up with another corner, or,
   * first, a face flush with the side of a stair running alongside it (within snapping reach,
   * that's surely what's meant, even when its corners happen to line up with others).
   */
  function snapWallMove(
    floor: Floor,
    ends: [Point, Point],
    thickness: number,
    delta: Point,
    opts: { exclude: Set<string>; lockX?: boolean; lockY?: boolean }
  ): { delta: Point; guides: AlignGuide[] } {
    const corners = alignOffset(ends, delta, floor, { tolerance: snapTolerance, ...opts });
    const faces = alignFaces(ends[0], ends[1], thickness, delta, flushEdges, { tolerance: snapTolerance, lockX: opts.lockX, lockY: opts.lockY });
    const flush = (axis: "x" | "y") => faces.adjust[axis] !== null;
    if (!flush("x") && !flush("y")) return corners;
    const next = {
      x: delta.x + (flush("x") ? faces.adjust.x! : (corners.adjust.x ?? 0)),
      y: delta.y + (flush("y") ? faces.adjust.y! : (corners.adjust.y ?? 0)),
    };
    // Guides for any corners that line up exactly where it settled, and the stair's edge.
    const exact = alignOffset(ends, next, floor, { tolerance: 0, exclude: opts.exclude });
    return { delta: next, guides: [...exact.guides, ...faces.guides] };
  }

  // Where a wall's corners were when a whole-wall drag began.
  const wallDragOriginRef = useRef<{ start: Point; end: Point } | null>(null);
  // An ⌥-drag on a wall carries a copy away (its own corners, joined to nothing), not the wall.
  const wallCopyRef = useRef<{ id: string; startNodeId: string; endNodeId: string } | null>(null);
  // Set while a wall is being pulled out of its run (⌃-drag): the floor as it was, and the ids
  // of what the pull makes.
  const extrudeRef = useRef<{ base: Floor; ends: Set<string>; ids: ExtrudeIds } | null>(null);

  // The menu hides while an opening is being dragged, so it doesn't chase the cursor.
  const [draggingOpening, setDraggingOpening] = useState(false);
  const updateOpening = usePlanStore((s) => s.updateOpening);
  const setDoorPreset = usePlanStore((s) => s.setDoorPreset);
  const setWindowPreset = usePlanStore((s) => s.setWindowPreset);

  /**
   * Changes to a door or window while its tool is out also become what the next click places:
   * restyle the door you just put in, and the next one matches.
   */
  function updateOpeningAndPreset(opening: Opening, patch: OpeningPatch) {
    updateOpening(opening.id, patch);
    if (usePlanStore.getState().tool !== opening.kind) return;
    const widthIn = patch.width !== undefined ? Math.round(patch.width * 12) : undefined;
    if (opening.kind === "door") {
      setDoorPreset({ ...(patch.style && { style: patch.style }), ...(widthIn !== undefined && { widthIn }) });
    } else {
      setWindowPreset({ ...(patch.windowStyle && { style: patch.windowStyle }), ...(widthIn !== undefined && { widthIn }) });
    }
  }

  /**
   * Tab (Shift+Tab back) steps through the standard widths for the current type, wrapping
   * around. It resizes the selected door or window, if there is one (skipping widths too wide
   * for its wall), and while placing it also sets the width of the next one.
   */
  function cycleOpeningWidth(kind: "door" | "window", step: 1 | -1) {
    const state = usePlanStore.getState();
    const target = state.selectedOpeningId ? openingWithFrame(state.selectedOpeningId) : null;
    const selected = target && target.opening.kind === kind ? target : null;
    const placing = state.tool === kind;
    if (!selected && !placing) return;
    const preset = kind === "door" ? state.openingPresets.door : state.openingPresets.window;
    const style = kind === "door" ? (selected ? selected.opening.style : state.openingPresets.door.style) : undefined;
    const windowStyle = selected ? selected.opening.windowStyle : state.openingPresets.window.style;
    const maxIn = selected ? Math.floor(selected.frame.wallLength * 12) : Infinity;
    const options = (kind === "door" ? doorWidthOptions(style) : windowWidthOptions(windowStyle)).filter((w) => w <= maxIn);
    if (options.length === 0) return;
    const fromIn = selected ? openingWidthInches(selected.opening) : preset.widthIn;
    // From a width that isn't on the list, step to the nearest one in that direction.
    let i = options.indexOf(fromIn);
    if (i === -1) {
      const above = options.findIndex((w) => w > fromIn);
      i = step === 1 ? (above === -1 ? 0 : above) : (above === -1 ? options.length : above) - 1;
    } else {
      i += step;
    }
    const widthIn = options[(i + options.length) % options.length];
    if (placing && kind === "door") setDoorPreset({ widthIn, ...(style && { style }) });
    else if (placing) setWindowPreset({ widthIn });
    if (selected) {
      const width = widthIn / 12;
      updateOpening(selected.opening.id, {
        width,
        offset: clampOpeningOffset(selected.opening.offset, width, selected.frame.wallLength),
      });
    }
  }

  /**
   * D (doors) or S (windows) steps the selected one to the next type. While placing, it also
   * sets the type of the next one, so tapping the tool's key again cycles what you're placing.
   */
  function cycleOpeningType(kind: "door" | "window", step: 1 | -1 = 1) {
    const state = usePlanStore.getState();
    const target = state.selectedOpeningId ? openingWithFrame(state.selectedOpeningId) : null;
    const selected = target && target.opening.kind === kind ? target : null;
    const placing = state.tool === kind;
    if (!selected && !placing) return;
    if (kind === "door") {
      const current = selected ? selected.opening.style : state.openingPresets.door.style;
      const style = nextDoorStyle(current, step);
      const fromIn = selected ? openingWidthInches(selected.opening) : state.openingPresets.door.widthIn;
      const widthIn = nearestStandardWidth(style, fromIn, current);
      if (placing) setDoorPreset({ style, widthIn });
      if (selected) {
        const width = widthIn / 12;
        updateOpening(selected.opening.id, {
          style,
          width,
          offset: clampOpeningOffset(selected.opening.offset, width, selected.frame.wallLength),
        });
      }
    } else {
      const current = selected ? selected.opening.windowStyle : state.openingPresets.window.style;
      const style = nextWindowStyle(current, step);
      // Bays come in wider sizes than flat windows, so the width follows the type.
      const fromIn = selected ? openingWidthInches(selected.opening) : state.openingPresets.window.widthIn;
      const widthIn = nearestStandardWindowWidth(style, fromIn, current);
      if (placing) setWindowPreset({ style, widthIn });
      if (selected) {
        const width = widthIn / 12;
        updateOpening(selected.opening.id, {
          windowStyle: style,
          width,
          offset: clampOpeningOffset(selected.opening.offset, width, selected.frame.wallLength),
        });
      }
    }
  }

  /** What the placing tool puts down next, before it finds its place. */
  function fixtureSpec(): Pick<Fixture, "kind" | "width" | "depth" | "rotation"> {
    const kind = placingFixtureKind({ tool, fixturePreset, counterPreset, wallPreset }) ?? "island";
    const size = presetFixtureSize(fixturePreset, kind);
    return { kind, width: size.widthIn / 12, depth: size.depthIn / 12, rotation: fixturePreset.rotation };
  }

  /** Where the next fixture would go with the cursor at `pointer`, and whether it's against a wall. */
  function fixturePlacementAt(pointer: Point, free: boolean): { fixture: Omit<Fixture, "id">; floating: boolean } {
    const spec = fixtureSpec();
    const placed = placeFixture(activeFloor, spec, screenToWorld(pointer, zoom, pan), { tolerance: snapTolerance, free });
    let fixture: Omit<Fixture, "id"> = {
      ...spec,
      center: placed.center,
      rotation: placed.rotation,
      ...(placed.mirrored !== undefined && { mirrored: placed.mirrored }),
      ...placed.size,
    };
    // ⇧H / ⇧V before placing: flipped across the screen, where that flip makes sense for it.
    for (const axis of ["horizontal", "vertical"] as const) {
      if (!(axis === "horizontal" ? placeFlip.h : placeFlip.v)) continue;
      if (canFlipFixture(activeFloor, { ...fixture, id: "" }, axis)) fixture = { ...fixture, ...flipFixture(fixture, axis) };
    }
    return { fixture, floating: placed.wallId === null };
  }

  /** Makes a placed fixture another kind or size, keeping its back where it is. */
  function reshapeOne(f: Fixture, kind: FixtureKind, size: FixtureSize, well = kind === "stair-u" ? f.well : undefined) {
    // A stair keeps its steps (as many as climb as high, made a spiral or back), an L or a winder
    // where it turns, and a U the well between its flights (sizes come without one; only a U
    // has one). `size` is one for its width with the usual steps.
    let risers: number | undefined;
    if (isStair(kind)) {
      risers = isStair(f.kind) ? risersAs(f, kind) : defaultRisers(kind);
      size = stairSizeIn(kind, stairSpanIn({ kind, width: size.widthIn / 12, depth: size.depthIn / 12 }), {
        upper: turnsCorner(f.kind) && turnsCorner(kind) ? stairTurn(f).upper : undefined,
        wellIn: kind === "stair-u" ? Math.round((well ?? 0) * 12) : 0,
        risers,
      });
      if (risers === defaultRisers(kind)) risers = undefined;
    }
    updateFixture(f.id, {
      ...reshapeFixture(activeFloor, f, { kind, width: size.widthIn / 12, depth: size.depthIn / 12 }, snapTolerance),
      well: kind === "stair-u" && well ? well : undefined,
      risers,
    });
  }

  /**
   * Changes made to a fixture while its tool is out also become what the next click
   * places, as with doors and windows.
   */
  function reshapeFixtureAndPreset(f: Fixture, kind: FixtureKind, size: FixtureSize) {
    reshapeOne(f, kind, size);
    if (placingFixtureKind(usePlanStore.getState())) setFixturePreset({ kind, size });
  }

  /**
   * B, A or F again: the next type in that set, for the selected one if it's one of them, and
   * while that tool is out, for the next one placed.
   */
  function cycleFixtureKind(category: PlacingCategory, step: 1 | -1 = 1) {
    const state = usePlanStore.getState();
    const picked = selectedFixtureNow();
    const selected = picked && fixtureType(picked.kind).category === category ? picked : null;
    const placing = state.tool === category;
    if (!selected && !placing) return;
    const kind = nextFixtureKind(selected ? selected.kind : state.fixturePreset.kinds[category], step);
    if (placing) setFixturePreset({ kind });
    if (selected) reshapeOne(selected, kind, sizeAs(selected, kind, presetFixtureSize(state.fixturePreset, kind)));
  }

  /** Tab (⇧Tab back): the next size on offer, likewise. */
  function cycleFixtureSize(step: 1 | -1) {
    const state = usePlanStore.getState();
    const selected = selectedFixtureNow();
    const placing = placingFixtureKind(state);
    if (!selected && !placing) return;
    const from = selected ? selected.kind : placing!;
    // A dining table's sizes run on into its round ones.
    const { kind, size } = stepSizeChoice(from, selected ? fixtureInches(selected) : presetFixtureSize(state.fixturePreset, from), step);
    if (placing) setFixturePreset({ kind, size });
    if (selected) reshapeOne(selected, kind, size);
  }

  /**
   * R: a quarter turn clockwise (⇧R: 15°), for the selected fixture or the one about to be
   * placed. A turn that isn't square to the walls stands it free of them.
   */
  function rotateFixture(by = 90) {
    const state = usePlanStore.getState();
    const selected = selectedFixtureNow();
    const placing = placingFixtureKind(state) !== null;
    if (selected) {
      const rotation = rotateDegrees(selected.rotation, by);
      updateFixture(selected.id, { rotation });
      if (placing) setFixturePreset({ rotation });
    } else if (placing) {
      // What comes in next is always square, so with nothing picked, a turn is a quarter turn.
      setFixturePreset({ rotation: rotateDegrees(state.fixturePreset.rotation, 90) });
    }
  }

  /** Turns the selected fixture to an exact angle (degrees clockwise from facing down the sheet). */
  function setFixtureAngle(f: Fixture, degrees: number) {
    const rotation = rotateDegrees(degrees, 0);
    updateFixture(f.id, { rotation });
    if (placingFixtureKind(usePlanStore.getState())) setFixturePreset({ rotation });
  }

  /**
   * A corner picked by double-clicking it, for the arrow keys to nudge on its own: where walls
   * meet, or one of a bed's, patio's or path's corners. Let go with Esc or the next click.
   */
  const [pickedJoint, setPickedJoint] = useState<PickedJoint | null>(null);
  const pickedJointRef = useRef<PickedJoint | null>(null);
  function pickJoint(joint: PickedJoint | null) {
    pickedJointRef.current = joint;
    setPickedJoint(joint);
  }

  /** Arrow keys with a corner picked: just that corner, an inch or a foot. */
  function nudgeJoint(dx: number, dy: number): boolean {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    const joint = pickedJointRef.current;
    const at = floor && jointPoint(joint, floor);
    if (!floor || !joint || !at) return false;
    if (joint.kind === "node") {
      if (!canEditWalls) return false;
      moveNodes({ [joint.nodeId]: { x: at.x + dx, y: at.y + dy } });
      return true;
    }
    const o = outdoors(floor).find((x) => x.id === joint.outdoorId);
    if (!o) return false;
    updateOutdoor(o.id, { points: o.points.map((p, i) => (i === joint.index ? { x: p.x + dx, y: p.y + dy } : p)) });
    return true;
  }

  /**
   * Arrow keys: nudge the selected fixture (or, with Multi-select, the picked ones) an inch, or a
   * foot with Shift. No snapping: it goes exactly where you push it.
   */
  function nudgeFixtures(dx: number, dy: number): boolean {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor) return false;
    const ids =
      state.tool === "multiselect" ? state.multiSelection.fixtures : state.selectedFixtureId ? [state.selectedFixtureId] : [];
    const targets = floor.fixtures.filter((f) => ids.includes(f.id) && canEditKind(f.kind));
    if (targets.length === 0) return false;
    // A sink in an island that's moving too goes with the island, not twice over.
    const moving = targets.filter((f) => !targets.some((island) => setInto(f, island)));
    transact(() => {
      for (const f of moving) updateFixture(f.id, { center: { x: f.center.x + dx, y: f.center.y + dy } }, islandCarry.current?.get(f.id));
    });
    return true;
  }

  /**
   * Arrow keys also slide the selected door or window (or, with Multi-select, the picked ones)
   * along its wall, an inch or a foot: an arrow pointing more along the wall than across it
   * moves it that way, and it stops at the wall's ends.
   */
  function nudgeOpenings(dx: number, dy: number): boolean {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor || wallsLocked) return false;
    const ids =
      state.tool === "multiselect" ? state.multiSelection.openings : state.selectedOpeningId ? [state.selectedOpeningId] : [];
    const step = Math.hypot(dx, dy);
    let handled = false;
    transact(() => {
      for (const o of floor.openings) {
        if (!ids.includes(o.id)) continue;
        // One on a wall that's being nudged too rides along with its wall instead.
        if (state.tool === "multiselect" && state.multiSelection.walls.includes(o.wallId)) continue;
        const wall = floor.walls.find((w) => w.id === o.wallId);
        const [a, b] = wall ? wallEnds(floor, wall) : [];
        if (!a || !b) continue;
        const len = distance(a, b);
        if (len < 1e-9) continue;
        const along = (dx * (b.x - a.x) + dy * (b.y - a.y)) / len;
        if (Math.abs(along) < step * 0.5) continue;
        handled = true;
        const offset = clampOpeningOffset(o.offset + Math.sign(along) * step, o.width, len);
        if (offset !== o.offset) moveOpening(o.id, offset);
      }
    });
    return handled;
  }

  /**
   * Arrow keys also move the selected wall (or, with Multi-select, the picked ones) an inch or a
   * foot, as dragging it does: its corners go with it, and so do the walls joined to them.
   */
  function nudgeWalls(dx: number, dy: number): boolean {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor || !canEditWalls) return false;
    // A wall only shows as selected with the Select tool out.
    const ids =
      state.tool === "multiselect"
        ? state.multiSelection.walls
        : state.tool === "select" && state.selectedWallId
          ? [state.selectedWallId]
          : [];
    const moves: Record<string, Point> = {};
    for (const wall of floor.walls) {
      if (!ids.includes(wall.id)) continue;
      for (const nodeId of [wall.startNodeId, wall.endNodeId]) {
        const p = floor.nodes[nodeId]?.point;
        if (p) moves[nodeId] = { x: p.x + dx, y: p.y + dy };
      }
    }
    if (Object.keys(moves).length === 0) return false;
    transact(() => moveNodes(moves));
    return true;
  }

  /** With Multi-select, the picked counters go too, an inch or a foot. */
  function nudgeCounters(dx: number, dy: number): boolean {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor || state.tool !== "multiselect" || !fixturesEditable) return false;
    const targets = floor.counters.filter((c) => state.multiSelection.counters.includes(c.id));
    if (targets.length === 0) return false;
    transact(() => {
      for (const c of targets) updateCounter(c.id, { points: c.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) });
    });
    return true;
  }

  /**
   * Dragging a multi-selection: everything picked moves by the same amount, to the inch. Doors
   * and windows go with their walls; one picked on its own stays put, as it can't leave its wall.
   */
  function moveSelectionBy(dx: number, dy: number) {
    transact(() => {
      nudgeFixtures(dx, dy);
      nudgeCounters(dx, dy);
      nudgeWalls(dx, dy);
    });
  }

  /** Arrow keys: whatever's selected that can be nudged, as one undo step. */
  function nudgeSelection(dx: number, dy: number): boolean {
    let handled = false;
    if (pickedJointRef.current) {
      transact(() => {
        handled = nudgeJoint(dx, dy);
      });
      if (handled) return true;
    }
    transact(() => {
      handled = nudgeFixtures(dx, dy);
      handled = nudgeOpenings(dx, dy) || handled;
      handled = nudgeWalls(dx, dy) || handled;
      handled = nudgeCounters(dx, dy) || handled;
      const o = selectedOutdoorNow();
      if (o) {
        updateOutdoor(o.id, { points: o.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) });
        handled = true;
      }
      const n = activeFloor.notes?.find((x) => x.id === usePlanStore.getState().selectedNoteId);
      if (n) {
        updateNote(n.id, { at: { x: n.at.x + dx, y: n.at.y + dy } });
        handled = true;
      }
    });
    return handled;
  }

  /**
   * W again. With the Wall tool out: the next thing it draws, round wall, interior wall, half
   * wall, room line, fence, then each kind of column. Otherwise, with a wall selected, the next
   * kind for it; with a column selected, the next kind of column. ⇧W goes back (`step` -1).
   */
  function cycleWallMaterial(step: 1 | -1 = 1): boolean {
    const state = usePlanStore.getState();
    if (state.tool === "wall") {
      const preset = state.wallPreset;
      const columns = kindsIn("structure").map((t) => t.id);
      // One ring: each material, then each kind of column.
      const ring = [
        ...WALL_KINDS.map((kind) => ({ kind, column: null })),
        ...columns.map((column) => ({ kind: "column" as const, column })),
      ];
      const at = ring.findIndex((r) => r.kind === preset.kind && (r.kind !== "column" || r.column === preset.column));
      const next = ring[(Math.max(0, at) + step + ring.length) % ring.length];
      setWallPreset(next.column ? { kind: "column", column: next.column } : { kind: next.kind });
      // The pointer is tracked in either mode, so the preview switches over where it is.
      if (next.column) {
        endChain();
        setHoverTarget(null);
      } else if (placementPointer) {
        setHoverTarget(snapAt(placementPointer.pointer, chainStart));
      }
      return true;
    }
    const picked = selectedFixtureNow();
    if (picked && fixtureType(picked.kind).category === "structure") {
      const kind = nextFixtureKind(picked.kind, step);
      reshapeOne(picked, kind, presetFixtureSize(state.fixturePreset, kind));
      return true;
    }
    const wall = state.tool === "select" && state.selectedWallId ? activeFloor.walls.find((w) => w.id === state.selectedWallId) : null;
    if (wall) {
      const next = WALL_KINDS[(WALL_KINDS.indexOf(wallKind(wall)) + step + WALL_KINDS.length) % WALL_KINDS.length];
      restyleWalls([wall.id], { kind: next });
      return true;
    }
    return false;
  }

  /**
   * Tab with the Wall tool drawing walls or interior walls (or one selected): the next thickness
   * its material comes in, then on through each material's.
   */
  function stepWallThickness(step: 1 | -1): boolean {
    const state = usePlanStore.getState();
    const wall = state.tool === "select" && state.selectedWallId ? activeFloor.walls.find((w) => w.id === state.selectedWallId) : null;
    // The next one round from where it is (from the start, if it's none of them).
    const turn = <T,>(ring: T[], at: number) =>
      ring[at < 0 ? (step > 0 ? 0 : ring.length - 1) : (at + step + ring.length) % ring.length];
    if (wall) {
      const kind = wallKind(wall);
      if (kind !== "wall" && kind !== "interior") return false;
      const ring = buildRing(kind === "interior" ? "interior" : (wall.type ?? "exterior"));
      const at = ring.findIndex((r) => r.material === wallMaterial(wall) && Math.abs(r.thicknessIn - wall.thickness * 12) < 0.01);
      restyleWalls([wall.id], turn(ring, at));
      return true;
    }
    const preset = state.wallPreset;
    if (state.tool !== "wall" || (preset.kind !== "wall" && preset.kind !== "interior")) return false;
    const ring = buildRing(preset.kind === "interior" ? "interior" : "exterior");
    const at = ring.findIndex((r) => r.material === presetBuild(preset) && r.thicknessIn === presetWallThicknessIn(preset));
    const next = turn(ring, at);
    setWallPreset({ material: next.material });
    setWallPreset({ thicknessIn: next.thicknessIn });
    return true;
  }

  /** ⇧H / ⇧V or the menu: mirrors a fixture across the screen, if that flip makes sense for it. */
  function flipFixtureOn(f: Fixture, axis: FlipAxis) {
    if (canFlipFixture(activeFloor, f, axis)) updateFixture(f.id, flipFixture(f, axis));
  }

  /** Drags a fixture, fitting it against walls as it goes (unless ⌘ is held). */
  function dragFixture(grabbed: Fixture, desired: Point, free: boolean, shift = false) {
    // An ⌥-drag carries the copy, not the one grabbed.
    const copyId = fixtureCopyRef.current?.get(grabbed.id);
    const state = usePlanStore.getState();
    const f = (copyId && state.floors.find((x) => x.id === state.activeFloorId)?.fixtures.find((x) => x.id === copyId)) || grabbed;
    // ⇧: in line with where it started, across or up and down, whichever it's gone further. It
    // slides straight there, turned as it was (along the wall it's against, if it's against one).
    const start = fixtureDragStart.current;
    if (shift && start) {
      const dx = desired.x - start.x;
      const dy = desired.y - start.y;
      const center = Math.abs(dx) >= Math.abs(dy) ? { x: start.x + dx, y: start.y } : { x: start.x, y: start.y + dy };
      updateFixture(f.id, { center }, islandCarry.current?.get(f.id));
      return;
    }
    const placed = placeFixture(activeFloor, f, desired, { tolerance: snapTolerance, free, excludeId: f.id });
    updateFixture(
      f.id,
      { center: placed.center, rotation: placed.rotation, ...(placed.mirrored !== undefined && { mirrored: placed.mirrored }), ...placed.size },
      islandCarry.current?.get(f.id)
    );
  }
  const [draggingFixture, setDraggingFixture] = useState(false);
  // True while a fixture is being turned by its handle (its menu steps aside meanwhile).
  const [turningFixture, setTurningFixture] = useState(false);
  /**
   * A counter run's end being dragged: the room's inside faces it runs along, where its other
   * end stays, and where the dragged end is (feet round the loop), with the pointer for its label.
   */
  const counterEndDrag = useRef<{ id: string; loop: Point[]; fixed: number; moving: number } | null>(null);
  const [counterEndPointer, setCounterEndPointer] = useState<Point | null>(null);

  function startCounterEnd(c: Counter, end: 0 | 1) {
    const on = counterOnLoop(activeFloor, c);
    if (!on) return;
    counterEndDrag.current = { id: c.id, loop: on.loop, fixed: end === 0 ? on.to : on.from, moving: end === 0 ? on.from : on.to };
    beginBatch();
  }

  function dragCounterEnd(c: Counter, pointer: Point, free: boolean) {
    const drag = counterEndDrag.current;
    if (!drag || drag.id !== c.id) return;
    const { loop, fixed, moving } = drag;
    const total = loopLength(loop);
    // (The knob sits halfway out across the run, so the face is measured from there.)
    const raw = unwrapLoop(projectToLoop(loop, screenToWorld(pointer, zoom, pan), c.depth / 2).s, moving, total);
    const snapped = free ? raw : snapAlongLoop(loop, raw, { kind: c.kind, exclude: c.id });
    // To the inch from the end that stays, unless it settled on something.
    let next = snapped !== raw ? snapped : fixed + Math.round((raw - fixed) * 12) / 12;
    // Short of a lap, and at least 3" long, still on its own side of the end that stays.
    next = Math.max(fixed - total + 0.05, Math.min(fixed + total - 0.05, next));
    const side = Math.sign(moving - fixed) || 1;
    if ((next - fixed) * side < 0.25) next = fixed + side * 0.25;
    drag.moving = next;
    setCounterEndPointer(pointer);
    updateCounter(c.id, { points: traceRun(loop, fixed, next) });
  }

  /**
   * C again: with a run selected, switches it to the next of its set (base and upper cabinets, or
   * a closet's rod, shelves and built-ins); otherwise steps what the Counter tool lays.
   */
  function cycleCounterKind(step: 1 | -1 = 1) {
    const state = usePlanStore.getState();
    const selected = selectedCounterNow();
    if (selected) {
      const set = counterSet(selected.kind);
      const kind = set[(set.indexOf(selected.kind) + step + set.length) % set.length];
      updateCounter(selected.id, { kind, depth: counterDepth(kind) });
      if (state.tool === "counter") setCounterPreset({ kind });
      return;
    }
    if (state.tool !== "counter") return;
    const i = COUNTER_KIND_ORDER.indexOf(state.counterPreset.kind);
    const n = COUNTER_KIND_ORDER.length;
    setCounterPreset({ kind: COUNTER_KIND_ORDER[(i + step + n) % n] });
  }

  // The counter run being drawn: the room's inside faces it follows, and where it starts and
  // (so far) ends, in feet around them. Dropped when the tool or what it lays changes.
  const [counterDraft, setCounterDraft] = useState<{ loop: Point[]; from: number; to: number } | null>(null);
  const draftKey = `${tool}:${counterPreset.kind}:${activeFloor.id}`;
  const [counterDraftKey, setCounterDraftKey] = useState(draftKey);
  if (counterDraftKey !== draftKey) {
    setCounterDraftKey(draftKey);
    setCounterDraft(null);
  }

  // A patio, deck, porch or path being drawn: the points clicked so far, the snapped cursor, and
  // a rectangle being dragged out. Switching tools (or what the tool draws) puts down what's been
  // drawn, as Esc does; changing floors drops it.
  const [outdoorDraft, setOutdoorDraft] = useState<Point[] | null>(null);
  const outdoorActionsRef = useRef({
    drafting: () => false as boolean,
    finish: () => {},
    carryOver: () => {},
    back: () => {},
  });
  const [outdoorCursor, setOutdoorCursor] = useState<OutdoorSnap | null>(null);
  const [outdoorRect, setOutdoorRect] = useState<{ start: Point; end: Point } | null>(null);
  const outdoorKey = `${outdoorKindNow}:${activeFloor.id}`;
  const [outdoorDraftKey, setOutdoorDraftKey] = useState(outdoorKey);
  if (outdoorDraftKey !== outdoorKey) {
    setOutdoorDraftKey(outdoorKey);
    setOutdoorRect(null);
    setOutdoorCursor(null);
  }
  // Runs before outdoorActionsRef is refreshed below, so it still holds the last render's
  // actions: those know what the draft was being drawn as.
  useEffect(() => {
    outdoorActionsRef.current.carryOver();
  }, [outdoorKey]);
  const drawingOutdoor = outdoorKindNow !== null && outdoorsEditable && !spaceHeld;

  // The sketch: the stroke being drawn (and where it went straight, while ⇧ is held), the strokes
  // the eraser has gone over, and the eraser's last position. Dropped with the tool or floor.
  const sketchMode = usePlanStore((s) => s.sketchMode);
  const sketchView = usePlanStore((s) => s.sketchView);
  const sketchOnly = sketchView === "only";
  const seeThrough = sketchView === "through" && layers.sketch.visible;
  const addSketchStroke = usePlanStore((s) => s.addSketchStroke);
  const deleteSketchStrokes = usePlanStore((s) => s.deleteSketchStrokes);
  const [sketchLive, setSketchLive] = useState<{ points: Point[]; straightFrom: number | null } | null>(null);
  const [erasing, setErasing] = useState<Set<string> | null>(null);
  const [eraserAt, setEraserAt] = useState<Point | null>(null);
  const sketchKey = `${tool}:${sketchMode}:${activeFloor.id}`;
  const [sketchDraftKey, setSketchDraftKey] = useState(sketchKey);
  if (sketchDraftKey !== sketchKey) {
    setSketchDraftKey(sketchKey);
    setSketchLive(null);
    setErasing(null);
    setEraserAt(null);
  }
  const sketching = tool === "sketch" && !spaceHeld;

  // Notes: the one being typed (new, with no id yet, or an existing one), the one being dragged,
  // and, with the sketch's Text, a note grabbed (moved if dragged, opened if just clicked) or a
  // spot clicked to start one.
  const noteSize = usePlanStore((s) => s.noteSize);
  const setNoteSize = usePlanStore((s) => s.setNoteSize);
  const selectedNoteId = usePlanStore((s) => s.selectedNoteId);
  const selectNote = usePlanStore((s) => s.selectNote);
  const addNote = usePlanStore((s) => s.addNote);
  const updateNote = usePlanStore((s) => s.updateNote);
  const deleteNote = usePlanStore((s) => s.deleteNote);
  const textEditable = layers.text.visible && !layers.text.locked;
  const [noteEdit, setNoteEdit] = useState<{ id: string | null; at: Point; size: NoteSize; sketch: boolean; text: string } | null>(
    null
  );
  const [noteDrag, setNoteDrag] = useState<{ id: string; at: Point } | null>(null);
  const sketchNoteGrab = useRef<{ note: Note; grab: Point } | null>(null);
  const noteActionsRef = useRef({ size: (step: 1 | -1) => false as boolean, edit: () => false as boolean });
  const sketchNoteStart = useRef<Point | null>(null);

  /** Starts typing a new note with its first line centred on where you clicked. */
  function startNote(at: Point, sketch: boolean) {
    const h = NOTE_SIZES[noteSize].heightFt;
    selectNote(null);
    setNoteEdit({ id: null, at: { x: at.x, y: at.y - (h * NOTE_LINE_HEIGHT) / 2 }, size: noteSize, sketch, text: "" });
  }
  function editNote(note: Note) {
    setNoteEdit({ id: note.id, at: note.at, size: note.size, sketch: Boolean(note.sketch), text: note.text });
  }
  /** Puts down what was typed: a new note, a changed one, or (emptied) none. */
  function finishNote(typed: string) {
    const edit = noteEdit;
    setNoteEdit(null);
    if (!edit) return;
    const text = typed.replace(/\s+$/, "");
    if (edit.id === null) {
      if (text) addNote({ at: edit.at, text, size: edit.size, ...(edit.sketch ? { sketch: true } : {}) });
    } else if (!text) deleteNote(edit.id);
    else if (text !== edit.text) updateNote(edit.id, { text });
  }
  /** The eraser's reach, and how near a line's end a new one starts on it (screen px). */
  const ERASER_PX = 9;
  const JOIN_PX = 9;
  const pxToFeet = (px: number) => px / (PIXELS_PER_FOOT * zoom);

  /** A stroke goes on with the cursor at `at`: straight from where ⇧ went down while it's held, freehand otherwise. */
  function extendSketch(live: { points: Point[]; straightFrom: number | null }, at: Point, straight: boolean) {
    if (straight) {
      const from = live.straightFrom ?? live.points.length - 1;
      const kept = live.points.slice(0, from + 1);
      return { points: [...kept, straighten(kept[from], at)], straightFrom: from };
    }
    // Let go of ⇧: the straight run stays as it is, and the pencil carries on from its end.
    const last = live.points[live.points.length - 1];
    if (Math.hypot(at.x - last.x, at.y - last.y) < pxToFeet(1.5)) return { points: live.points, straightFrom: null };
    return { points: [...live.points, at], straightFrom: null };
  }

  /** Where a click for the patio or path being drawn lands (see snapOutdoorPoint). */
  function outdoorSnapAt(pointer: Point, free: boolean, draft: Point[] | null, shift = false): OutdoorSnap {
    const last = draft?.[draft.length - 1];
    const closable = outdoorKindNow !== null && isSurface(outdoorKindNow) && draft !== null && draft.length >= 3;
    return snapOutdoorPoint(activeFloor, screenToWorld(pointer, zoom, pan), {
      tolerance: snapTolerance,
      grid: showGrid ? gridSize : null,
      anchors: last ? [last] : [],
      first: closable ? draft[0] : null,
      free,
      lockFrom: shift ? last : null,
    });
  }

  /** Puts down the one being drawn, if there's enough of it, and (unless told not to) selects it. */
  function finishOutdoor(points: Point[], select = true) {
    const kind = outdoorKindNow;
    setOutdoorDraft(null);
    if (!kind) return;
    const surface = isSurface(kind);
    const clean = cleanPoints(points, surface);
    if (clean.length < (surface ? 3 : 2)) return;
    const material = outdoorMaterial({ kind, material: outdoorPreset.materials[kind] });
    const curves = kind === "bed" && outdoorPreset.bedCurved ? { curves: curvesFor(activeFloor, clean) } : {};
    const added = addOutdoor({ kind, points: clean, material, ...curves, ...(surface ? {} : { width: outdoorPreset.pathWidthIn / 12 }) });
    if (select) selectOutdoor(added.id);
  }

  /** A patio becomes a deck (say), keeping what it's made of if a deck can be. */
  function setSurfaceKind(o: Outdoor, kind: (typeof SURFACE_KINDS)[number]) {
    const state = usePlanStore.getState();
    const material =
      o.material && OUTDOOR_KINDS[kind].materials.includes(o.material)
        ? o.material
        : outdoorMaterial({ kind, material: state.outdoorPreset.materials[kind] });
    updateOutdoor(o.id, { kind, material });
    if (state.tool === "patio") setOutdoorPreset({ surface: kind });
  }

  /**
   * P again. With a patio, deck or porch selected, it becomes the next kind; with the Patio tool
   * out, the next one it draws. ⇧P goes back.
   */
  function cycleSurfaceKind(step: 1 | -1 = 1): boolean {
    const state = usePlanStore.getState();
    const n = SURFACE_KINDS.length;
    const selected = selectedOutdoorNow();
    if (selected && isPatioKind(selected.kind)) {
      setSurfaceKind(selected, SURFACE_KINDS[(SURFACE_KINDS.indexOf(selected.kind) + step + n) % n]);
      return true;
    }
    if (state.tool !== "patio") return false;
    setOutdoorPreset({ surface: SURFACE_KINDS[(SURFACE_KINDS.indexOf(state.outdoorPreset.surface) + step + n) % n] });
    return true;
  }

  // Reshaping a patio or path by a corner, or moving the whole of it.
  const outdoorEdit = useRef<{
    id: string;
    index: number;
    closed: boolean;
    points: Point[];
    curves?: boolean[];
    /** Where it was against the house when picked up. */
    onWall: boolean;
  } | null>(null);
  const outdoorMove = useRef<{ outdoor: Outdoor; origin: Point[] } | null>(null);
  const [outdoorGesture, setOutdoorGesture] = useState(false);

  function startOutdoorCorner(o: Outdoor, index: number, insert: boolean) {
    pickJoint(null);
    beginBatch();
    const points = [...o.points];
    const curves = o.curves && [...o.curves];
    if (insert) {
      const a = points[index - 1];
      const b = points[index % points.length];
      // Pulled out of a curve, it starts on it, and the edge still curves through it.
      const side = isSurface(o.kind) ? outdoorSide(o, index - 1) : [a, b];
      curves?.splice(index, 0, side.length > 2);
      points.splice(index, 0, side.length > 2 ? side[Math.floor(side.length / 2)] : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      updateOutdoor(o.id, { points, ...(curves && { curves }) });
    }
    outdoorEdit.current = { id: o.id, index, closed: isSurface(o.kind), points, curves, onWall: onWallFace(activeFloor, points[index]) };
    setOutdoorGesture(true);
  }

  function dragOutdoorCorner(pointer: Point, free: boolean) {
    const edit = outdoorEdit.current;
    if (!edit) return;
    const { points, index, closed } = edit;
    const n = points.length;
    // Square up with the corners either side of it.
    const anchors = [
      closed ? points[(index - 1 + n) % n] : points[index - 1],
      closed ? points[(index + 1) % n] : points[index + 1],
    ].filter((p): p is Point => Boolean(p));
    const snap = snapOutdoorPoint(activeFloor, screenToWorld(pointer, zoom, pan), {
      tolerance: snapTolerance,
      grid: showGrid ? gridSize : null,
      anchors,
      excludeId: edit.id,
      free,
    });
    edit.points = points.map((p, i) => (i === index ? snap.point : p));
    setDragGuides(snap.guides);
    updateOutdoor(edit.id, { points: edit.points });
  }

  function endOutdoorCorner() {
    const edit = outdoorEdit.current;
    outdoorEdit.current = null;
    setOutdoorGesture(false);
    setDragGuides([]);
    if (!edit) return;
    // A curved corner brought up against the house squares off, so the edge doesn't run into the wall.
    if (edit.curves?.[edit.index] && !edit.onWall && onWallFace(activeFloor, edit.points[edit.index])) {
      edit.curves = edit.curves.map((c, i) => c && i !== edit.index);
      updateOutdoor(edit.id, { curves: edit.curves });
    }
    // A corner dropped onto its neighbour merges with it.
    const clean = edit.closed ? mergeCorners(edit.points, edit.curves) : { points: cleanPoints(edit.points, false) };
    if (clean.points.length !== edit.points.length && clean.points.length >= (edit.closed ? 3 : 2)) updateOutdoor(edit.id, clean);
    endBatch();
  }

  // A click on a bed's corner switches it; the second click of a double-click takes it out
  // instead, so that switch is taken back first.
  const cornerToggled = useRef<{ id: string; index: number } | null>(null);

  function toggleOutdoorCorner(id: string, index: number) {
    const o = outdoors(activeFloor).find((x) => x.id === id);
    if (!o || o.kind !== "bed") return;
    const toggled = { id, index };
    cornerToggled.current = toggled;
    // Only the second click of a double-click takes it back.
    window.setTimeout(() => {
      if (cornerToggled.current === toggled) cornerToggled.current = null;
    }, 1000);
    updateOutdoor(id, { curves: o.points.map((_, i) => (i === index ? !o.curves?.[i] : !!o.curves?.[i])) });
  }

  /** Double-clicking a corner picks it, to nudge; the click before it didn't mean to switch it. */
  function pickOutdoorCorner(id: string, index: number) {
    const toggled = cornerToggled.current;
    cornerToggled.current = null;
    if (toggled && toggled.id === id && toggled.index === index) undo();
    pickJoint({ kind: "outdoor", floorId: activeFloor.id, outdoorId: id, index });
  }

  function removeOutdoorCorner(id: string, index: number) {
    const state = usePlanStore.getState();
    const o = state.floors.find((f) => f.id === state.activeFloorId)?.outdoors?.find((x) => x.id === id);
    if (!o) return;
    const without = <T,>(list: T[]) => list.filter((_, i) => i !== index);
    updateOutdoor(id, { points: without(o.points), ...(o.curves && { curves: without(o.curves) }) });
  }

  function startOutdoorMove(o: Outdoor) {
    beginBatch();
    // ⌥: one stays where it was, and the one dragged is the copy.
    if (altRef.current) {
      const { id: _id, ...rest } = o;
      addOutdoor(rest);
      setCopyDragging(true);
    }
    outdoorMove.current = { outdoor: o, origin: o.points };
    setOutdoorGesture(true);
  }

  function dragOutdoor(delta: Point, free: boolean) {
    const move = outdoorMove.current;
    if (!move) return;
    const d = snapOutdoorMove(activeFloor, move.outdoor, move.origin, delta, snapTolerance, free);
    updateOutdoor(move.outdoor.id, { points: move.origin.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) });
  }

  function endOutdoorMove() {
    if (outdoorMove.current) endBatch();
    outdoorMove.current = null;
    setOutdoorGesture(false);
    setCopyDragging(false);
  }

  /**
   * A spot on a room's inside faces, settled onto a corner, the edge of a door or window, the
   * side of an appliance standing against the wall, or the end of another run, when it's close to
   * one (counters stop at those), else to the inch.
   */
  function snapAlongLoop(loop: Point[], s: number, of: { kind: CounterKind; exclude?: string } = { kind: counterPreset.kind as CounterKind }): number {
    const total = loopLength(loop);
    const targets: number[] = [];
    let run = 0;
    for (let i = 0; i < loop.length; i++) {
      targets.push(run);
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      run += Math.hypot(b.x - a.x, b.y - a.y);
    }
    for (const o of activeFloor.openings) {
      const wall = activeFloor.walls.find((w) => w.id === o.wallId);
      const [a, b] = wall ? wallEnds(activeFloor, wall) : [];
      if (!wall || !a || !b) continue;
      const len = distance(a, b) || 1;
      for (const along of [o.offset - o.width / 2, o.offset + o.width / 2]) {
        const jamb = { x: a.x + ((b.x - a.x) * along) / len, y: a.y + ((b.y - a.y) * along) / len };
        const hit = projectToLoop(loop, jamb);
        if (hit.distance <= wall.thickness / 2 + 0.05) targets.push(hit.s);
      }
    }
    // A fridge, range, dishwasher, washer or dryer backed against this face: a run butts up to
    // its sides. (Not a sink: that's set into a counter, not beside one.)
    for (const f of activeFloor.fixtures) {
      if (fixtureType(f.kind).category !== "appliance" || f.kind === "sink" || f.kind === "farmhouse-sink") continue;
      for (const side of [-1, 1]) {
        const hit = projectToLoop(loop, fixturePoint(f, (side * f.width) / 2, -f.depth / 2));
        if (hit.distance <= 0.5) targets.push(hit.s);
      }
    }
    // The ends of runs already drawn, so another can carry on from one (a deeper one, say).
    for (const c of activeFloor.counters) {
      // (Uppers line up with uppers, and what's on the floor with what's on the floor.)
      if ((c.kind === "upper") !== (of.kind === "upper") || c.id === of.exclude || c.points.length < 2) continue;
      // Either end, at the wall or at its front: the front of one ending in a corner is on the
      // wall beside it, where another run stops short of it.
      const front = counterFront(c.points, c.depth);
      for (const end of [c.points[0], c.points[c.points.length - 1], front[0], front[front.length - 1]]) {
        const hit = projectToLoop(loop, end);
        if (hit.distance <= 0.05) targets.push(hit.s);
      }
    }
    const reach = Math.max(snapTolerance * 1.5, 0.25);
    let best: number | null = null;
    for (const t of targets) {
      const near = unwrapLoop(t, s, total);
      if (Math.abs(near - s) <= reach && (best === null || Math.abs(near - s) < Math.abs(best - s))) best = near;
    }
    return best ?? s;
  }

  /** Where a run would start with the cursor at `pointer`: on the inside faces of the room it's in. */
  function counterStartAt(pointer: Point): { loop: Point[]; s: number } | null {
    const face = faceNear(activeFloor, screenToWorld(pointer, zoom, pan), COUNTER_REACH_FT);
    return face && { loop: face.loop, s: snapAlongLoop(face.loop, face.s) };
  }

  const endChain = useCallback(() => {
    setChainStart(null);
  }, []);

  function snapAt(pointer: Point, origin: SnapTarget | null, orthogonal = false): SnapTarget {
    return resolveSnap(screenToWorld(pointer, zoom, pan), activeFloor, {
      origin,
      tolerance: SNAP_TOLERANCE_PX / (PIXELS_PER_FOOT * zoom),
      gridEnabled: showGrid,
      gridSize,
      orthogonal,
      anchors: wallAnchors,
    });
  }

  // Pressing or releasing Shift while drawing re-snaps the preview straight away, without
  // waiting for the mouse to move.
  const lastPointerRef = useRef<Point | null>(null);
  const resnapRef = useRef<(shift: boolean) => void>(() => {});
  useEffect(() => {
    resnapRef.current = (shift) => {
      if (!lastPointerRef.current) return;
      if (tool === "wall") setHoverTarget(snapAt(lastPointerRef.current, chainStart, shift));
      else if (drawingOutdoor && outdoorDraft) setOutdoorCursor(outdoorSnapAt(lastPointerRef.current, false, outdoorDraft, shift));
    };
  });
  useEffect(() => {
    function onShift(e: KeyboardEvent) {
      if (e.key === "Shift") resnapRef.current(e.type === "keydown");
      // ⌘ frees what's being placed from snapping: show that straight away too.
      if (e.key === "Meta" || e.key === "Alt") setPlacementPointer((p) => p && { ...p, free: snapOff(e) });
    }
    window.addEventListener("keydown", onShift);
    window.addEventListener("keyup", onShift);
    return () => {
      window.removeEventListener("keydown", onShift);
      window.removeEventListener("keyup", onShift);
    };
  }, []);

  /** Zooms keeping the world point under `anchor` (screen px) fixed. */
  function zoomAround(anchor: Point, nextZoom: number) {
    const clamped = Math.min(4, Math.max(0.25, nextZoom));
    const worldPoint = screenToWorld(anchor, zoom, pan);
    setZoom(clamped);
    setPan({
      x: anchor.x - worldPoint.x * PIXELS_PER_FOOT * clamped,
      y: anchor.y - worldPoint.y * PIXELS_PER_FOOT * clamped,
    });
  }

  function zoomBy(factor: number) {
    zoomAround({ x: size.width / 2, y: size.height / 2 }, zoom * factor);
  }
  function resetZoom() {
    zoomAround({ x: size.width / 2, y: size.height / 2 }, 1);
  }

  /** Frames the whole floor in the window, leaving room for the tool rail and dimension strings. */
  function fitToPlan() {
    const points = activeFloor.walls.flatMap((w) => [
      activeFloor.nodes[w.startNodeId]?.point,
      activeFloor.nodes[w.endNodeId]?.point,
    ]).filter(Boolean) as Point[];
    if (points.length === 0 || size.width === 0) return;
    const margin = showDimensions ? 110 : 60;
    const railWidth = 84; // a tool rail on each side
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const bounds = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const availW = size.width - railWidth * 2 - margin * 2;
    // The hint bar and zoom controls, and the sun study's panel when it's up.
    const bottomBar = 48 + (sunOn ? SUN_PANEL_HEIGHT : 0);
    const topBar = 60; // the floating header
    const availH = size.height - margin * 2 - bottomBar - topBar;
    const next = Math.min(
      4,
      Math.max(
        0.25,
        Math.min(
          availW / Math.max(1, (bounds.x1 - bounds.x0) * PIXELS_PER_FOOT),
          availH / Math.max(1, (bounds.y1 - bounds.y0) * PIXELS_PER_FOOT)
        )
      )
    );
    const cx = (bounds.x0 + bounds.x1) / 2;
    const cy = (bounds.y0 + bounds.y1) / 2;
    setZoom(next);
    setPan({
      x: size.width / 2 - cx * PIXELS_PER_FOOT * next,
      y: topBar + (size.height - bottomBar - topBar) / 2 - cy * PIXELS_PER_FOOT * next,
    });
  }

  // The keyboard handler is set up once, so it reaches the current zoom helpers through a ref.
  const zoomActionsRef = useRef({ zoomBy, resetZoom, fitToPlan });
  const cycleRef = useRef(cycleOpeningType);
  const widthCycleRef = useRef(cycleOpeningWidth);

  const fixtureActionsRef = useRef({
    surface: cycleSurfaceKind,
    cycle: cycleFixtureKind,
    size: cycleFixtureSize,
    rotate: rotateFixture,
    flip: flipFixtureOn,
    counter: cycleCounterKind,
    nudge: nudgeSelection,
    wall: cycleWallMaterial,
    thickness: stepWallThickness,
  });
  useEffect(() => {
    zoomActionsRef.current = { zoomBy, resetZoom, fitToPlan };
    cycleRef.current = cycleOpeningType;
    widthCycleRef.current = cycleOpeningWidth;
    noteActionsRef.current = {
      // Tab (or Z again): the selected note's size, else what the Text tool letters next.
      size: (step) => {
        const state = usePlanStore.getState();
        const note = activeFloor.notes?.find((n) => n.id === state.selectedNoteId);
        const lettering = state.tool === "text" || (state.tool === "sketch" && state.sketchMode === "text");
        if (!note && !lettering) return false;
        const from = note?.size ?? state.noteSize;
        const next = NOTE_SIZE_ORDER[(NOTE_SIZE_ORDER.indexOf(from) + step + NOTE_SIZE_ORDER.length) % NOTE_SIZE_ORDER.length];
        if (note) updateNote(note.id, { size: next });
        else setNoteSize(next);
        return true;
      },
      // Enter: change what the selected note says.
      edit: () => {
        const note = activeFloor.notes?.find((n) => n.id === usePlanStore.getState().selectedNoteId);
        if (!note) return false;
        editNote(note);
        return true;
      },
    };
    outdoorActionsRef.current = {
      drafting: () => outdoorDraft !== null,
      finish: () => {
        if (outdoorDraft) finishOutdoor(outdoorDraft);
      },
      // Put down as it is, without selecting it (Esc, or another tool): on a different floor
      // now, it's dropped.
      carryOver: () => {
        if (!outdoorDraft) return;
        if (usePlanStore.getState().activeFloorId === activeFloor.id) finishOutdoor(outdoorDraft, false);
        else setOutdoorDraft(null);
      },
      // Takes back the last point; the only one, and the drawing's dropped.
      back: () => setOutdoorDraft((d) => (d && d.length > 1 ? d.slice(0, -1) : null)),
    };
    fixtureActionsRef.current = {
      surface: cycleSurfaceKind,
        cycle: cycleFixtureKind,
      size: cycleFixtureSize,
      rotate: rotateFixture,
      flip: flipFixtureOn,
      counter: cycleCounterKind,
      nudge: nudgeSelection,
      wall: cycleWallMaterial,
      thickness: stepWallThickness,
    };
  });

  // A plan opened without a saved view (a starter) is framed once the canvas has a size.
  const fitPending = usePlanStore((s) => s.fitPending);
  useEffect(() => {
    if (!fitPending || size.width === 0) return;
    zoomActionsRef.current.fitToPlan();
    usePlanStore.getState().clearFitPending();
  }, [fitPending, size.width]);

  useEffect(() => {
    const TOOL_SHORTCUTS: Record<string, Tool> = {
      v: "select",
      w: "wall",
      d: "door",
      s: "window",
      b: "bath",
      a: "appliance",
      e: "fireplace",
      f: "furniture",
      c: "counter",
      t: "stair",
      p: "patio",
      l: "landscape",
      g: "garage",
      z: "text",
    };

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "=" || key === "+" || key === "-" || key === "0")) {
        e.preventDefault();
        const z = zoomActionsRef.current;
        if (key === "0") z.resetZoom();
        else z.zoomBy(key === "-" ? 1 / 1.25 : 1.25);
        return;
      }
      if (e.shiftKey && !mod && e.code === "Digit1") {
        e.preventDefault();
        zoomActionsRef.current.fitToPlan();
        return;
      }
      if (mod && (key === "z" || key === "y")) {
        e.preventDefault();
        // An in-progress chain may start from a corner the undo/redo removes, so drop it.
        endChain();
        if (key === "y" || e.shiftKey) redo();
        else undo();
        return;
      }

      if (mod && key === "a") {
        // Everything on this floor, ready to delete or (later) move.
        e.preventDefault();
        const floor = usePlanStore.getState();
        const active = floor.floors.find((f) => f.id === floor.activeFloorId);
        if (!active || floor.layers.walls.locked) return;
        const fixturesOn = floor.layers.fixtures.visible && !floor.layers.fixtures.locked;
        endChain();
        setTool("multiselect");
        setMultiSelection({
          walls: active.walls.map((w) => w.id),
          openings: active.openings.map((o) => o.id),
          fixtures: active.fixtures
            .filter((f) => {
              const layer = floor.layers[fixtureLayer(f.kind)];
              return layer.visible && !layer.locked;
            })
            .map((f) => f.id),
          counters: fixturesOn ? active.counters.map((c) => c.id) : [],
        });
        return;
      }

      // Copy, cut and paste: on this floor, onto another, or into another plan.
      // ⌘D duplicates in one go, as copy and paste would, leaving the clipboard alone.
      if (mod && !e.shiftKey && !e.altKey && (key === "c" || key === "x" || key === "v" || key === "d")) {
        const s = usePlanStore.getState();
        if (key === "d") e.preventDefault(); // Not the browser's bookmark.
        if (key === "v" || key === "d") endChain();
        const done =
          key === "c" ? s.copySelection() : key === "x" ? s.cutSelection() : key === "v" ? s.paste() : s.duplicate();
        if (done) e.preventDefault();
        return;
      }

      if (e.key === "Tab" && !mod && !e.altKey && noteActionsRef.current.size(e.shiftKey ? -1 : 1)) {
        e.preventDefault();
        if (target !== document.body) target.blur?.();
        return;
      }
      if (e.key === "Tab" && !mod && !e.altKey) {
        const current = usePlanStore.getState().tool;
        const picked = selectedOpeningKind();
        // While placing, or with a door or window selected, Tab steps the width instead of
        // moving focus. Nothing is lost for keyboard users: the panels' choices are all on D/S/Tab.
        const kind = current === "door" || current === "window" ? current : picked;
        if (kind) {
          e.preventDefault();
          if (target !== document.body) target.blur?.();
          widthCycleRef.current(kind, e.shiftKey ? -1 : 1);
          return;
        }
        // The thickness of a concrete, brick or stone wall.
        if (fixtureActionsRef.current.thickness(e.shiftKey ? -1 : 1)) {
          e.preventDefault();
          if (target !== document.body) target.blur?.();
          return;
        }
        // Likewise for the size of a fixture.
        if (placingFixtureKind(usePlanStore.getState()) || usePlanStore.getState().selectedFixtureId) {
          e.preventDefault();
          if (target !== document.body) target.blur?.();
          fixtureActionsRef.current.size(e.shiftKey ? -1 : 1);
          return;
        }
      }

      const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (ARROWS[e.key] && !mod && !e.altKey) {
        const step = e.shiftKey ? 1 : 1 / 12; // a foot with Shift, else an inch
        const [dx, dy] = ARROWS[e.key];
        if (fixtureActionsRef.current.nudge(dx * step, dy * step)) e.preventDefault();
        return;
      }

      if (e.key === "Enter" && !mod && noteActionsRef.current.edit()) {
        e.preventDefault();
        return;
      }
      if (e.key === "Enter" && !mod && outdoorActionsRef.current.drafting()) {
        e.preventDefault();
        outdoorActionsRef.current.finish();
        return;
      }
      if ((e.key === "Backspace" || e.key === "Delete") && outdoorActionsRef.current.drafting()) {
        e.preventDefault();
        outdoorActionsRef.current.back();
        return;
      }

      if (e.key === "Escape" && pickedJointRef.current) {
        pickJoint(null);
      } else if (e.key === "Escape") {
        endChain();
        setCounterDraft(null);
        outdoorActionsRef.current.carryOver();
        setOutdoorRect(null);
        selectWall(null);
      } else if (e.key === "Delete" || e.key === "Backspace" || (key === "x" && !mod && !e.altKey && !e.shiftKey)) {
        // X too, so deleting stays under the left hand (⌘X is left alone).
        const multi = usePlanStore.getState().multiSelection;
        const joint = pickedJointRef.current;
        if (joint) {
          // A picked corner of a bed or patio comes out; walls' corners stay (it'd take the walls too).
          e.preventDefault();
          const o = joint.kind === "outdoor" ? outdoors(activeFloor).find((x) => x.id === joint.outdoorId) : null;
          if (o && joint.kind === "outdoor" && o.points.length > (isSurface(o.kind) ? 3 : 2)) {
            removeOutdoorCorner(o.id, joint.index);
            pickJoint(null);
          }
        } else if (multi.walls.length + multi.openings.length + multi.fixtures.length + multi.counters.length > 0) {
          e.preventDefault();
          deleteSelection();
        } else if (selectedWallId) {
          e.preventDefault();
          deleteWall(selectedWallId);
        } else if (selectedOpeningId) {
          e.preventDefault();
          deleteOpening(selectedOpeningId);
        } else if (usePlanStore.getState().selectedFixtureId) {
          e.preventDefault();
          usePlanStore.getState().deleteFixture(usePlanStore.getState().selectedFixtureId!);
        } else if (usePlanStore.getState().selectedCounterId) {
          e.preventDefault();
          usePlanStore.getState().deleteCounter(usePlanStore.getState().selectedCounterId!);
        } else if (usePlanStore.getState().selectedOutdoorId) {
          e.preventDefault();
          usePlanStore.getState().deleteOutdoor(usePlanStore.getState().selectedOutdoorId!);
        } else if (usePlanStore.getState().selectedNoteId) {
          e.preventDefault();
          usePlanStore.getState().deleteNote(usePlanStore.getState().selectedNoteId!);
        }
      } else if (e.shiftKey && !mod && !e.altKey && (key === "h" || key === "v") && flipsBefore.current) {
        // ⇧H / ⇧V with something on the cursor about to be placed: flip that, before it goes in
        // (rather than the one just placed, still selected).
        e.preventDefault();
        if (e.repeat) return;
        setPlaceFlip((was) => {
          const now = was.tool === usePlanStore.getState().tool ? was : { tool: usePlanStore.getState().tool, h: false, v: false };
          return key === "h" ? { ...now, h: !now.h } : { ...now, v: !now.v };
        });
      } else if (e.shiftKey && !mod && (key === "h" || key === "v") && selectedOpeningId) {
        // Flip horizontally / vertically, as in Figma. Mapped through the wall's direction so it
        // matches what you see on screen.
        e.preventDefault();
        const target = openingWithFrame(selectedOpeningId);
        if (target) {
          const part = flipPart(key === "h" ? "horizontal" : "vertical", target.frame);
          if (canFlip(part, target.opening)) flipDoor(selectedOpeningId, part);
        }
      } else if (
        e.shiftKey &&
        !mod &&
        (key === "h" || key === "v") &&
        selectedFixtureNow() &&
        fixtureType(selectedFixtureNow()!.kind).category !== "structure"
      ) {
        // Flip it across the screen, as in Figma (a tub's drain changes ends).
        e.preventDefault();
        fixtureActionsRef.current.flip(selectedFixtureNow()!, key === "h" ? "horizontal" : "vertical");
      } else if (key === "r" && !mod && !e.altKey) {
        // R: a quarter turn. ⇧R: 15°, and it may be held down to keep turning.
        if (e.repeat && !e.shiftKey) return;
        fixtureActionsRef.current.rotate(e.shiftKey ? 15 : 90);
      } else if (key === "q" && !mod && !e.altKey) {
        // Q: the sketch pencil (again: the eraser, and back). ⇧Q: the sketch on its own, or not.
        if (e.repeat) return;
        endChain();
        const s = usePlanStore.getState();
        if (e.shiftKey) s.cycleSketchView();
        else if (s.tool === "sketch") s.setSketchMode(({ pencil: "eraser", eraser: "text", text: "pencil" } as const)[s.sketchMode]);
        else setTool("sketch");
      } else if (e.shiftKey && !mod && !e.altKey && key === "v") {
        // ⇧V: Multi-select (with a door or window selected, ⇧V flips it instead, above).
        if (e.repeat || usePlanStore.getState().layers.walls.locked) return;
        endChain();
        setTool("multiselect");
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const shortcutTool = TOOL_SHORTCUTS[e.key.toLowerCase()];
        // The tool's key again steps to its next type; with Shift, back to the one before.
        const step = e.shiftKey ? -1 : 1;
        if (shortcutTool) {
          const current = usePlanStore.getState().tool;
          // D/S again while placing cycles the type; with a door (D) or window (S) selected, it
          // restyles that one instead of switching tools. (Esc first to switch.)
          // (D on a garage door being placed goes back to the house's doors.)
          if (
            (shortcutTool === "door" || shortcutTool === "window") &&
            ((current === shortcutTool && !placingGarageDoor(usePlanStore.getState())) || selectedOpeningKind() === shortcutTool)
          ) {
            if (!e.repeat) cycleRef.current(shortcutTool, step);
            return;
          }
          // B, A or F again, or with one of its kind selected, steps through that set's types.
          // Z again steps the lettering size (of the selected note, if there is one).
          if (shortcutTool === "text" && (current === "text" || usePlanStore.getState().selectedNoteId)) {
            if (!e.repeat) noteActionsRef.current.size(step);
            return;
          }
          // P again steps what the Patio tool draws; with a patio selected, it changes that one.
          if (shortcutTool === "patio") {
            const o = selectedOutdoorNow();
            if (current === "patio" || (o && isPatioKind(o.kind))) {
              if (!e.repeat) fixtureActionsRef.current.surface(step);
              return;
            }
          }
          const category = KEY_TOOLS[key as keyof typeof KEY_TOOLS];
          const picked = selectedFixtureNow();
          // G again steps the Garage tool: garage door, car, EV charger. L again steps Landscape:
          // tree, shrub, bed, path (with a tree or shrub selected, it switches that one).
          const planNow = usePlanStore.getState();
          const garagePick = shortcutTool === "garage" ? garagePickNow(planNow) : null;
          const landscapePick = shortcutTool === "landscape" && !(picked && isPlant(picked.kind)) ? landscapePickNow(planNow) : null;
          if (garagePick || landscapePick) {
            if (!e.repeat) {
              if (garagePick) planNow.pickGarage(GARAGE_ORDER[(GARAGE_ORDER.indexOf(garagePick) + step + GARAGE_ORDER.length) % GARAGE_ORDER.length]);
              else if (landscapePick)
                planNow.pickLandscape(LANDSCAPE_ORDER[(LANDSCAPE_ORDER.indexOf(landscapePick) + step + LANDSCAPE_ORDER.length) % LANDSCAPE_ORDER.length]);
              if (lastPointerRef.current) setPlacementPointer({ pointer: lastPointerRef.current, free: false });
            }
            return;
          }
          if (category && (current === category || (picked && fixtureType(picked.kind).category === category))) {
            if (!e.repeat) fixtureActionsRef.current.cycle(category, step);
            return;
          }
          // W again steps the Wall tool's material (or columns); with a wall or column selected, its own.
          if (shortcutTool === "wall") {
            if (e.repeat) return;
            if (fixtureActionsRef.current.wall(step)) return;
          }
          // C again steps what the Counter tool lays; with a run selected, it switches that run.
          if (shortcutTool === "counter" && (current === "counter" || selectedCounterNow())) {
            if (!e.repeat) fixtureActionsRef.current.counter(step);
            return;
          }
          endChain();
          setTool(shortcutTool);
          // Switching by keyboard with the cursor already on the drawing: preview right there.
          if (
            (shortcutTool === "door" ||
              shortcutTool === "window" ||
              shortcutTool === "counter" ||
              shortcutTool === "wall" ||
              toolCategory(shortcutTool)) &&
            lastPointerRef.current
          ) {
            setPlacementPointer({ pointer: lastPointerRef.current, free: false });
          }
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [endChain, selectWall, selectedWallId, deleteWall, selectedOpeningId, deleteOpening, setTool, undo, redo, flipDoor, openingWithFrame, setMultiSelection, deleteSelection]);

  // Track ⌥ for the copy cursor. Let go while away (⌘-Tab), it may never send a keyup.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      altRef.current = e.altKey;
      setAltHeld(e.altKey);
    };
    const onBlur = () => {
      altRef.current = false;
      setAltHeld(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // With Select, ⌥ over something that can be copied, or while a copy is dragged: the copy cursor.
  useEffect(() => {
    const el = stageRef.current?.container();
    if (!el || tool !== "select") return;
    if (copyDragging || (altHeld && overCopyable)) el.style.cursor = "copy";
    else if (el.style.cursor === "copy") el.style.cursor = overCopyable ? "move" : "";
  }, [tool, altHeld, overCopyable, copyDragging]);

  // Hold Space to pan.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "BUTTON") return;
      e.preventDefault();
      setSpaceHeld(e.type === "keydown");
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, []);

  function getPointer(stage: Konva.Stage): Point | null {
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return pos;
  }

  /** Sets a wall's length by moving its end corner along the wall (walls joined there follow). */
  function setWallLength(wallId: string, length: number) {
    const wall = activeFloor.walls.find((w) => w.id === wallId);
    const start = wall && activeFloor.nodes[wall.startNodeId]?.point;
    const end = wall && activeFloor.nodes[wall.endNodeId]?.point;
    if (!wall || !start || !end) return;
    const current = distance(start, end) || 1;
    const dir = { x: (end.x - start.x) / current, y: (end.y - start.y) / current };
    const delta = { x: dir.x * (length - current), y: dir.y * (length - current) };
    // Walls square to this one at its end slide along with it, so they stay square (a stretch,
    // as in CAD) instead of skewing. Anything else attached just follows the corner.
    const carried = new Set<string>([wall.endNodeId]);
    for (const other of activeFloor.walls) {
      if (other.id === wall.id) continue;
      const far =
        other.startNodeId === wall.endNodeId ? other.endNodeId : other.endNodeId === wall.endNodeId ? other.startNodeId : null;
      const farPoint = far ? activeFloor.nodes[far]?.point : null;
      if (!far || !farPoint || far === wall.startNodeId) continue;
      const len = distance(end, farPoint) || 1;
      const dot = ((farPoint.x - end.x) * dir.x + (farPoint.y - end.y) * dir.y) / len;
      if (Math.abs(dot) < 1e-3) carried.add(far);
    }
    const moves: Record<string, Point> = {};
    for (const id of carried) {
      const p = activeFloor.nodes[id].point;
      moves[id] = { x: p.x + delta.x, y: p.y + delta.y };
    }
    moveNodes(moves);
  }

  /** What a selection box picks: wholly inside when dragged rightward, touching when leftward. */
  function marqueeSelection(box: { start: Point; end: Point }) {
    const picked = itemsInBox(
      activeFloor,
      boxFrom(screenToWorld(box.start, zoom, pan), screenToWorld(box.end, zoom, pan)),
      box.end.x >= box.start.x ? "window" : "crossing"
    );
    return {
      ...picked,
      fixtures: picked.fixtures.filter((id) => {
        const f = activeFloor.fixtures.find((x) => x.id === id);
        return f ? canEditKind(f.kind) : false;
      }),
      counters: fixturesEditable ? picked.counters : [],
    };
  }

  /**
   * Wheel gestures serve double duty, matching Figma's convention:
   * - Two-finger trackpad scroll (or a plain mouse wheel) pans.
   * - Pinch-to-zoom on a trackpad is reported by the browser as a wheel event
   *   with ctrlKey set; Ctrl/Cmd + scroll on a mouse is the deliberate equivalent.
   */
  function handleWheel(e: KonvaEventObject<WheelEvent>) {
    e.evt.preventDefault();
    const stage = e.target.getStage();
    if (!stage) return;
    const pointer = getPointer(stage);
    if (!pointer) return;

    // Read the view fresh: a fast gesture sends several events before the canvas redraws, and
    // each must build on the last rather than all starting from the same frame.
    const { zoom, pan } = usePlanStore.getState();
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const worldPoint = screenToWorld(pointer, zoom, pan);
      const delta = Math.max(-WHEEL_ZOOM_MAX_DELTA, Math.min(WHEEL_ZOOM_MAX_DELTA, e.evt.deltaY));
      const nextZoom = zoom * Math.exp(-delta * WHEEL_ZOOM_INTENSITY);
      const clamped = Math.min(4, Math.max(0.25, nextZoom));

      setZoom(clamped);
      setPan({
        x: pointer.x - worldPoint.x * PIXELS_PER_FOOT * clamped,
        y: pointer.y - worldPoint.y * PIXELS_PER_FOOT * clamped,
      });
      return;
    }

    setPan({ x: pan.x - e.evt.deltaX, y: pan.y - e.evt.deltaY });
  }

  /**
   * The start of an ⌥-drag: copies of what's given, right on top of the originals, as part of
   * the drag's undo step. The copies are what get carried away (a wall's copy is joined to
   * nothing, so the walls around the original stay as they are). Each copied island is set to
   * carry just its own copied contents, not the originals underneath.
   */
  function copiesForDrag(picks: MultiSelection) {
    const state = usePlanStore.getState();
    const floor = state.floors.find((f) => f.id === state.activeFloorId);
    if (!floor) return null;
    const inside = new Map<string, string[]>();
    for (const f of floor.fixtures) {
      if (f.kind === "island" && picks.fixtures.includes(f.id)) inside.set(f.id, islandContents(floor.fixtures, f).map((x) => x.id));
    }
    const made = state.cloneInPlace(picks);
    if (!made) return null;
    islandCarry.current = new Map(
      [...inside].map(([island, contents]) => [
        made.ids.get(island) ?? island,
        contents.map((id) => made.ids.get(id)).filter((id): id is string => !!id),
      ])
    );
    return made;
  }

  /** What a Multi-select click at `pointer` (screen px) would pick: the one thing under it that isn't locked. */
  function pickableAt(pointer: Point): MultiSelection {
    const hit = itemAt(activeFloor, screenToWorld(pointer, zoom, pan), snapTolerance / 2);
    const editable =
      hit &&
      (hit.kind === "fixture"
        ? canEditKind(activeFloor.fixtures.find((f) => f.id === hit.id)?.kind ?? "toilet")
        : hit.kind !== "counter" || fixturesEditable);
    if (!hit || !editable) return EMPTY_SELECTION;
    return {
      walls: hit.kind === "wall" ? [hit.id] : [],
      openings: hit.kind === "opening" ? [hit.id] : [],
      fixtures: hit.kind === "fixture" ? [hit.id] : [],
      counters: hit.kind === "counter" ? [hit.id] : [],
    };
  }

  /** What's selected in Select, as picks: the one wall, door or window, fixture or counter. */
  function selectedAsPicks(): MultiSelection {
    const s = usePlanStore.getState();
    return {
      walls: s.selectedWallId ? [s.selectedWallId] : [],
      openings: s.selectedOpeningId ? [s.selectedOpeningId] : [],
      fixtures: s.selectedFixtureId ? [s.selectedFixtureId] : [],
      counters: s.selectedCounterId ? [s.selectedCounterId] : [],
    };
  }

  /** Whether the pointer (screen px) is over something picked with Multi-select. */
  function pickedAt(pointer: Point): boolean {
    const m = multiSelection;
    if (m.walls.length + m.openings.length + m.fixtures.length + m.counters.length === 0) return false;
    const hit = itemAt(activeFloor, screenToWorld(pointer, zoom, pan), snapTolerance / 2);
    if (!hit) return false;
    if (hit.kind === "wall") return m.walls.includes(hit.id);
    if (hit.kind === "fixture") return m.fixtures.includes(hit.id);
    if (hit.kind === "counter") return m.counters.includes(hit.id);
    return m.openings.includes(hit.id) || m.walls.includes(activeFloor.openings.find((o) => o.id === hit.id)?.wallId ?? "");
  }

  function handleMouseDown(e: KonvaEventObject<MouseEvent>) {
    const stage = e.target.getStage();
    if (!stage) return;
    pickJoint(null);
    const pointer = getPointer(stage);
    if (!pointer) return;
    if (e.evt.button === 0 && e.evt.detail === 2 && !spaceHeld && pickWallJointAt(pointer)) {
      mouseDownRef.current = null;
      return;
    }

    const isMiddleButton = e.evt.button === 1;
    const targetIsEmpty = e.target === stage;

    mouseDownRef.current = { pos: pointer, targetIsEmpty, onFixture: e.target.name() === "fixture", onNote: e.target.name() === "note" };
    // What was selected before this press, in case it's a ⇧-click that picks a second thing.
    selectedBefore.current = tool === "select" ? selectedAsPicks() : null;
    draggedRef.current = false;
    altRef.current = e.evt.altKey;
    groupDrag.current = null;

    // With Multi-select, pressing on something already picked grabs the lot, to drag it. (With
    // Shift too: a Shift-click that doesn't drag still drops it from the picks, on mouseup.)
    if (tool === "multiselect" && e.evt.button === 0 && !spaceHeld && canEditWalls && pickedAt(pointer)) {
      const at = screenToWorld(pointer, zoom, pan);
      groupDrag.current = { start: at, applied: { x: 0, y: 0 }, moving: false, duplicate: e.evt.altKey };
    }

    // Middle-click or holding Space always pans immediately, even if the drag starts on a wall.
    if (isMiddleButton || spaceHeld) {
      beginPan(pointer);
      return;
    }

    // The sketch pencil draws wherever it goes down (drag the background with Space, or scroll, to pan).
    if (sketching && e.evt.button === 0) {
      mouseDownRef.current = null;
      // Hidden, it comes back first; a pencil goes on to draw, but nothing unseen gets rubbed out or moved.
      if (!layers.sketch.visible) {
        usePlanStore.getState().setLayer("sketch", { visible: true });
        if (sketchMode !== "pencil") return;
      }
      const at = screenToWorld(pointer, zoom, pan);
      if (sketchMode === "eraser") {
        const note = noteAt(activeFloor, at, font, true, pxToFeet(ERASER_PX));
        setErasing(new Set([...strokesNear(activeFloor, at, pxToFeet(ERASER_PX)), ...(note ? [note.id] : [])]));
        setEraserAt(at);
        return;
      }
      if (sketchMode === "text") {
        const note = noteAt(activeFloor, at, font, true, pxToFeet(4));
        if (note) sketchNoteGrab.current = { note, grab: at };
        else sketchNoteStart.current = at;
        return;
      }
      // Starting on the end of another line carries it on, so outlines join up.
      const start = strokeEndNear(activeFloor, at, pxToFeet(JOIN_PX)) ?? at;
      setSketchLive({ points: [start], straightFrom: e.evt.shiftKey ? 0 : null });
    }
  }

  function handleMouseMove(e: KonvaEventObject<MouseEvent>) {
    const stage = e.target.getStage();
    if (!stage) return;
    const pointer = getPointer(stage);
    if (!pointer) return;

    if (isPanningRef.current) {
      setPan({
        x: panOriginRef.current.x + (pointer.x - panStartRef.current.x),
        y: panOriginRef.current.y + (pointer.y - panStartRef.current.y),
      });
      return;
    }

    if (sketching) {
      const at = screenToWorld(pointer, zoom, pan);
      if (sketchMode === "eraser") {
        if (erasing && e.evt.buttons & 1) {
          const more = [
            ...strokesAlong(activeFloor, eraserAt ?? at, at, pxToFeet(ERASER_PX)),
            ...sketchNotesAlong(activeFloor, eraserAt ?? at, at, pxToFeet(ERASER_PX), font),
          ];
          if (more.some((id) => !erasing.has(id))) setErasing(new Set([...erasing, ...more]));
        }
        setEraserAt(at);
        return;
      }
      const grabbed = sketchNoteGrab.current;
      if (sketchMode === "text" && grabbed && e.evt.buttons & 1) {
        const dx = at.x - grabbed.grab.x;
        const dy = at.y - grabbed.grab.y;
        if (noteDrag || Math.hypot(dx, dy) > pxToFeet(PAN_DRAG_THRESHOLD_PX)) {
          const inch = (v: number) => Math.round(v * 12) / 12;
          setNoteDrag({ id: grabbed.note.id, at: { x: inch(grabbed.note.at.x + dx), y: inch(grabbed.note.at.y + dy) } });
        }
        return;
      }
      if (sketchLive && e.evt.buttons & 1) setSketchLive(extendSketch(sketchLive, at, e.evt.shiftKey));
      return;
    }

    const down = mouseDownRef.current;
    if (tool === "select") {
      const over = COPYABLE.has(e.target.name());
      if (over !== overCopyable) setOverCopyable(over);
      if (e.evt.altKey !== altHeld) setAltHeld(e.evt.altKey);
    }
    if (tool === "multiselect" && !groupDrag.current?.moving) {
      const over = pickedAt(pointer);
      if (over !== overPicked) setOverPicked(over);
      if (e.evt.altKey !== altHeld) setAltHeld(e.evt.altKey);
    }
    // With Multi-select, a drag that starts on something picked moves everything picked.
    const grab = groupDrag.current;
    if (grab?.moving && !(e.evt.buttons & 1)) {
      // Let go outside the canvas.
      finishGroupDrag();
      return;
    }
    if (tool === "multiselect" && grab && down && e.evt.buttons & 1) {
      if (!grab.moving && distance(pointer, down.pos) <= PAN_DRAG_THRESHOLD_PX) return;
      if (!grab.moving) {
        grab.moving = true;
        draggedRef.current = true;
        setGroupMoving(grab.duplicate ? "copy" : "move");
        beginBatch();
        if (grab.duplicate) {
          const made = copiesForDrag(multiSelection);
          if (made) usePlanStore.getState().setMultiSelection(made.pasted);
        }
      }
      const at = screenToWorld(pointer, zoom, pan);
      const inch = (v: number) => Math.round(v * 12) / 12;
      let total = { x: inch(at.x - grab.start.x), y: inch(at.y - grab.start.y) };
      // Shift keeps it in line with where it was: straight across or straight up and down.
      if (e.evt.shiftKey) total = Math.abs(total.x) >= Math.abs(total.y) ? { x: total.x, y: 0 } : { x: 0, y: total.y };
      const dx = total.x - grab.applied.x;
      const dy = total.y - grab.applied.y;
      if (dx !== 0 || dy !== 0) {
        moveSelectionBy(dx, dy);
        grab.applied = total;
      }
      return;
    }
    // Otherwise a left-button drag anywhere draws a selection box.
    if (tool === "multiselect" && down && e.evt.buttons & 1) {
      if (marquee || distance(pointer, down.pos) > PAN_DRAG_THRESHOLD_PX) {
        draggedRef.current = true;
        setMarquee({ start: down.pos, end: pointer, additive: marquee?.additive ?? e.evt.shiftKey });
      }
      return;
    }

    // With the Patio tool, a drag draws a rectangle (unless an outline's already under way).
    if (drawingOutdoor && tool === "patio" && down && !outdoorDraft && e.evt.buttons & 1) {
      if (outdoorRect || distance(pointer, down.pos) > PAN_DRAG_THRESHOLD_PX) {
        draggedRef.current = true;
        const free = snapOff(e.evt);
        const start = outdoorRect?.start ?? outdoorSnapAt(down.pos, free, null).point;
        const end = snapOutdoorPoint(activeFloor, screenToWorld(pointer, zoom, pan), {
          tolerance: snapTolerance,
          grid: showGrid ? gridSize : null,
          anchors: [start],
          free,
        });
        setOutdoorRect({ start, end: end.point });
        setOutdoorCursor(end);
        return;
      }
    }

    // A left-button drag starting on empty canvas becomes a pan once it
    // moves far enough to not just be click jitter.
    if (down?.targetIsEmpty && e.evt.buttons & 1) {
      if (distance(pointer, down.pos) > PAN_DRAG_THRESHOLD_PX) {
        draggedRef.current = true;
        beginPan(down.pos);
        setPan({
          x: panOriginRef.current.x + (pointer.x - panStartRef.current.x),
          y: panOriginRef.current.y + (pointer.y - panStartRef.current.y),
        });
        return;
      }
    }

    lastPointerRef.current = pointer;
    if (drawingOutdoor) setOutdoorCursor(outdoorSnapAt(pointer, snapOff(e.evt), outdoorDraft, e.evt.shiftKey));
    if (drawingTool && !canEditWalls) return;
    if (tool === "wall" && !columnMode) setHoverTarget(snapAt(pointer, chainStart, e.evt.shiftKey));
    if (tool === "door" || tool === "window" || tool === "counter" || placingCategory || tool === "wall") {
      setPlacementPointer({ pointer, free: snapOff(e.evt) });
    }
    if (tool === "counter" && counterDraft) {
      const { loop, from, to } = counterDraft;
      const total = loopLength(loop);
      const raw = unwrapLoop(projectToLoop(loop, screenToWorld(pointer, zoom, pan)).s, to, total);
      const snapped = snapAlongLoop(loop, raw);
      // Short of a lap, and to the inch unless it settled on a corner or a door.
      const next = snapped !== raw ? snapped : from + Math.round((raw - from) * 12) / 12;
      setCounterDraft({ loop, from, to: Math.max(from - total + 0.05, Math.min(from + total - 0.05, next)) });
    }
  }

  /** Lets go of a multi-selection being dragged: the whole drag is one undo step. */
  function finishGroupDrag(): boolean {
    const grab = groupDrag.current;
    groupDrag.current = null;
    if (!grab?.moving) return false;
    setGroupMoving(null);
    islandCarry.current = null;
    endBatch();
    return true;
  }

  function handleMouseUp(e: KonvaEventObject<MouseEvent>) {
    const wasPanning = isPanningRef.current;
    endPan();

    if (finishGroupDrag()) {
      mouseDownRef.current = null;
      draggedRef.current = false;
      return;
    }

    const down = mouseDownRef.current;
    const stage = e.target.getStage();
    const pointer = stage ? getPointer(stage) : null;

    // In Select, ⇧-clicking a second thing picks both, with Multi-select, to move or nudge
    // together (another ⇧-click adds a third, or drops one). After the click, which selects
    // what was clicked on its own first.
    const before = selectedBefore.current;
    selectedBefore.current = null;
    if (
      tool === "select" &&
      e.evt.shiftKey &&
      e.evt.button === 0 &&
      !wasPanning &&
      !draggedRef.current &&
      down &&
      pointer &&
      distance(down.pos, pointer) < 4 &&
      canEditWalls &&
      before &&
      before.walls.length + before.openings.length + before.fixtures.length + before.counters.length > 0
    ) {
      const picks = combine(before, pickableAt(pointer), true);
      if (picks.walls.length + picks.openings.length + picks.fixtures.length + picks.counters.length > 1) {
        setTimeout(() => {
          multiFromSelect.current = true;
          setTool("multiselect");
          setMultiSelection(picks);
        });
      }
    }

    // The sketch's Text: a note dragged somewhere, a note clicked to change it, or a spot clicked to start one.
    if (sketchNoteGrab.current) {
      const { note } = sketchNoteGrab.current;
      sketchNoteGrab.current = null;
      if (noteDrag) updateNote(note.id, { at: noteDrag.at });
      else editNote(note);
      setNoteDrag(null);
      return;
    }
    if (sketchNoteStart.current) {
      const at = sketchNoteStart.current;
      sketchNoteStart.current = null;
      startNote(at, true);
      return;
    }
    // With the Text tool, a click (not a drag, and not on a note) starts a note there.
    if (tool === "text" && textEditable && !wasPanning && !draggedRef.current && pointer && down && !down.onNote) {
      mouseDownRef.current = null;
      startNote(screenToWorld(pointer, zoom, pan), false);
      return;
    }

    // A sketch stroke put down, or the lines the eraser went over rubbed out (one undo step each).
    if (sketchLive || erasing) {
      if (sketchLive) {
        const at = pointer ? screenToWorld(pointer, zoom, pan) : null;
        const points = at ? extendSketch(sketchLive, at, e.evt.shiftKey).points : sketchLive.points;
        const [first] = points;
        const reach = Math.max(...points.map((p) => Math.hypot(p.x - first.x, p.y - first.y)));
        if (points.length >= 2 && reach >= pxToFeet(2)) addSketchStroke(points);
      }
      if (erasing) deleteSketchStrokes([...erasing]);
      setSketchLive(null);
      setErasing(null);
      return;
    }

    // A rectangle dragged out with the Patio tool.
    if (outdoorRect) {
      const { start, end } = outdoorRect;
      setOutdoorRect(null);
      mouseDownRef.current = null;
      draggedRef.current = false;
      if (Math.abs(end.x - start.x) >= 0.5 && Math.abs(end.y - start.y) >= 0.5) {
        finishOutdoor(rectCorners({ start, end }));
      }
      return;
    }

    if (tool === "multiselect" && !wasPanning && down && pointer && canEditWalls) {
      if (marquee) {
        const picked = marqueeSelection(marquee);
        setMultiSelection(marquee.additive ? combine(multiSelection, picked) : picked);
      } else if (!draggedRef.current) {
        // A click picks the one thing under it; Shift-click adds or removes it.
        const one = pickableAt(pointer);
        setMultiSelection(e.evt.shiftKey ? combine(multiSelection, one, true) : one);
      }
    }
    setMarquee(null);

    if (tool === "multiselect") {
      // Handled above.
    } else if (!wasPanning && !draggedRef.current && down && pointer) {
      if (drawingTool && !canEditWalls) {
        // Locked: nothing to draw. The hint says how to unlock.
      } else if (tool === "wall" && !columnMode) {
        if (!chainStart) {
          const start = snapAt(pointer, null);
          setChainStart(start);
          setHoverTarget(start);
        } else {
          const end = snapAt(pointer, chainStart, e.evt.shiftKey);
          if (distance(end.point, chainStart.point) > 0.1) {
            const placed = placeWall(chainStart, end);
            if (placed?.closedRoom) {
              // Closing a room finishes the outline; the next click starts something new.
              endChain();
            } else if (placed) {
              setChainStart({ point: end.point, nodeId: placed.endNodeId, wallId: null });
            }
          }
        }
      } else if (outdoorKindNow) {
        // Each click puts down a corner (a point, on a path). Back on the first corner, or on
        // the last point again (a double-click), finishes it.
        if (drawingOutdoor) {
          const snap = outdoorSnapAt(pointer, snapOff(e.evt), outdoorDraft, e.evt.shiftKey);
          if (!outdoorDraft) {
            selectOutdoor(null);
            setOutdoorDraft([snap.point]);
          } else if (snap.closes || distance(snap.point, outdoorDraft[outdoorDraft.length - 1]) < 1e-3) {
            finishOutdoor(outdoorDraft);
          } else {
            setOutdoorDraft([...outdoorDraft, snap.point]);
          }
        }
      } else if (tool === "door" || tool === "window") {
        // Place exactly what the ghost previewed. Clicking an existing opening selects it
        // instead (handled by the opening itself), and empty canvas clears the selection.
        const placement = openingPlacementAt(pointer, tool, snapOff(e.evt));
        if (placement && !placement.blocked) {
          // The real one is there now, under the cursor, so the preview steps aside by itself.
          selectOpening(addOpening(placement.input).id);
          setPlaceFlip({ tool, h: false, v: false });
        } else if (!placement && down.targetIsEmpty) {
          selectWall(null);
        }
      } else if (tool === "counter" && counterPreset.kind !== "island") {
        // First click starts a run on the wall face; the second ends it there.
        if (!fixturesEditable) {
          // Locked: the hint says how to unlock.
        } else if (!counterDraft) {
          const start = counterStartAt(pointer);
          if (start) setCounterDraft({ loop: start.loop, from: start.s, to: start.s });
          else if (down.targetIsEmpty) selectWall(null);
        } else {
          const points = traceRun(counterDraft.loop, counterDraft.from, counterDraft.to);
          setCounterDraft(null);
          const kind = counterPreset.kind as CounterKind;
          if (counterLength({ points }) >= 0.25) selectCounter(addCounter({ kind, points, depth: counterDepth(kind) }).id);
        }
      } else if (placingCategory || tool === "counter" || columnMode) {
        // Place what the preview shows, unless the click was on a fixture, door or window
        // (those select themselves).
        const world = screenToWorld(pointer, zoom, pan);
        const onColumn = columnMode && fixtureAt(activeFloor, world);
        if (toolEditable && !down.onFixture && !onColumn && !isOverOpening(activeFloor, world, snapTolerance)) {
          const { fixture } = fixturePlacementAt(pointer, snapOff(e.evt));
          // A fridge dropped on a counter run cuts the run for it, in the same undo step.
          transact(() => {
            const added = addFixture(fixture);
            usePlanStore.getState().cutCountersUnder(added.id);
            selectFixture(added.id);
          });
          setPlaceFlip({ tool, h: false, v: false });
        }
      } else if (down.targetIsEmpty) {
        // In Select, clicking inside a room picks the room (to name it); anywhere else clears.
        // (Not with room labels hidden or locked: then there's nothing to name.)
        const roomsEditable = layers.rooms.visible && !layers.rooms.locked;
        const room = tool === "select" && roomsEditable ? roomAt(activeFloor, screenToWorld(pointer, zoom, pan)) : null;
        if (room) selectRoom(room.id);
        else selectWall(null);
      }
    }

    mouseDownRef.current = null;
    draggedRef.current = false;
  }

  function handleDblClick() {
    if (tool === "wall") endChain();
  }

  /**
   * With Select, the second click of a double-click on a corner where walls meet picks it, to
   * nudge on its own. (Found here, not on Konva's double-click: the first click selects a wall,
   * which redraws it, and Konva then doesn't see two clicks on the same shape.)
   */
  function pickWallJointAt(pointer: Point): boolean {
    if (tool !== "select" || !canEditWalls) return false;
    const at = screenToWorld(pointer, zoom, pan);
    const px = PIXELS_PER_FOOT * zoom;
    let best: string | null = null;
    let bestD = Infinity;
    for (const [id, node] of Object.entries(activeFloor.nodes)) {
      const walls = activeFloor.walls.filter((w) => w.startNodeId === id || w.endNodeId === id);
      if (walls.length === 0) continue;
      // Anywhere on the corner itself, out to the outside of the thickest wall there.
      const reach = Math.max(12 / px, Math.max(...walls.map((w) => w.thickness)) * 0.75);
      const d = distance(node.point, at);
      if (d < reach && d < bestD) {
        best = id;
        bestD = d;
      }
    }
    if (!best) return false;
    selectWall(null);
    pickJoint({ kind: "node", floorId: activeFloor.id, nodeId: best });
    return true;
  }

  const previewEnd = drafting ? hoverTarget?.point ?? chainStart.point : null;
  const previewScreenEnd = previewEnd ? worldToScreen(previewEnd, zoom, pan) : null;
  const previewLength = chainStart && previewEnd ? distance(chainStart.point, previewEnd) : 0;
  const visibleSelectedWallId = tool === "select" ? selectedWallId : null;
  const visibleSelectedRoomId = tool === "select" ? selectedRoomId : null;
  const wallToolbarTarget = (() => {
    const wall = visibleSelectedWallId ? activeFloor.walls.find((w) => w.id === visibleSelectedWallId) : null;
    const start = wall && activeFloor.nodes[wall.startNodeId]?.point;
    const end = wall && activeFloor.nodes[wall.endNodeId]?.point;
    if (!wall || !start || !end) return null;
    const a = worldToScreen(start, zoom, pan);
    const b = worldToScreen(end, zoom, pan);
    // Float above the wall's highest point near its middle, clear of its thickness.
    const half = (wall.thickness * PIXELS_PER_FOOT * zoom) / 2;
    const horizontalish = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
    const anchor = horizontalish
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - half - 10 }
      : { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 14 };
    return { id: wall.id, anchor, length: distance(start, end), wall };
  })();
  const roomMenuTarget = (() => {
    const room = visibleSelectedRoomId ? activeFloor.rooms.find((r) => r.id === visibleSelectedRoomId) : null;
    const anchor = room ? roomLabelAnchor(activeFloor, room.id, zoom, pan) : null;
    if (!room || !anchor) return null;
    return { room, anchor, measurements: measureRoom(room, activeFloor) };
  })();
  // The door or window about to be placed: on the wall in reach, snapped; or, with no wall in
  // reach, floating under the cursor so you can see what you're carrying. Nothing while the cursor
  // is over one that's already placed (a click there selects it), or while Space-panning.
  const placingKind = (tool === "door" || tool === "window") && canEditWalls && !spaceHeld ? tool : null;
  const openingGhost =
    placingKind && placementPointer ? openingPlacementAt(placementPointer.pointer, placingKind, placementPointer.free) : null;
  const floatingGhost = (() => {
    if (!placingKind || !placementPointer || openingGhost) return null;
    const world = screenToWorld(placementPointer.pointer, zoom, pan);
    if (isOverOpening(activeFloor, world, snapTolerance)) return null;
    const width = (placingKind === "door" ? openingPresets.door.widthIn : openingPresets.window.widthIn) / 12;
    const input: Omit<Opening, "id"> =
      placingKind === "door"
        ? { wallId: "", kind: "door", offset: width / 2, width, swing: 1, hingeAtEnd: false, style: openingPresets.door.style }
        : { wallId: "", kind: "window", offset: width / 2, width, swing: 1, hingeAtEnd: false, windowStyle: openingPresets.window.style };
    // Lying flat, as if in a short stretch of wall: it turns to match a wall when it snaps on.
    const wallStart = { x: world.x - width / 2, y: world.y };
    const wallEnd = { x: world.x + width / 2, y: world.y };
    return {
      input: flipOpeningInput(input, wallStart, wallEnd),
      wallStart,
      wallEnd,
      thickness: WALL_TYPES.exterior.thickness,
    };
  })();

  /** The fixture a placing click at `world` would land on (and so select instead), if any. */
  function fixtureInTheWay(world: Point) {
    const under = fixtureAt(activeFloor, world);
    return under && !(intoIslands && under.kind === "island") ? under : null;
  }

  // The fixture about to be placed: against the wall in reach, or carried under the cursor.
  // Nothing while the cursor is over one already placed, or a door or window (a click there
  // selects it).
  const fixtureGhost = (() => {
    const placing = placingCategory || (tool === "counter" && counterPreset.kind === "island") || (columnMode && canEditWalls);
    if (!placing || !toolEditable || spaceHeld || !placementPointer) return null;
    const world = screenToWorld(placementPointer.pointer, zoom, pan);
    if (fixtureInTheWay(world) || isOverOpening(activeFloor, world, snapTolerance)) return null;
    return fixturePlacementAt(placementPointer.pointer, placementPointer.free);
  })();
  // What ⇧H / ⇧V flips: whatever's on the cursor about to be placed, if anything is.
  const ghostShown = openingGhost || floatingGhost ? "opening" : fixtureGhost ? "fixture" : null;
  useEffect(() => {
    flipsBefore.current = ghostShown;
  }, [ghostShown]);

  const fixtureMenuTarget = (() => {
    if (!selectedFixtureId || tool === "wall" || tool === "multiselect" || draggingFixture || turningFixture) return null;
    const fixture = activeFloor.fixtures.find((f) => f.id === selectedFixtureId);
    if (!fixture) return null;
    const pxPerFoot = PIXELS_PER_FOOT * zoom;
    return {
      fixture,
      anchor: worldToScreen(fixture.center, zoom, pan),
      facing: fixtureAxes(fixture.rotation).facing,
      halfDepthPx: (fixture.depth / 2) * pxPerFoot,
      halfWidthPx: (fixture.width / 2) * pxPerFoot,
    };
  })();
  const selectedFixture = activeFloor.fixtures.find((f) => f.id === selectedFixtureId);

  /** What the Wall tool draws, in words for the hint, and what W switches it to. */
  function wallToolHint() {
    const columns = kindsIn("structure");
    const describe = (kind: (typeof WALL_PRESET_ORDER)[number], column: FixtureKind) => {
      if (kind === "column") {
        const size = presetFixtureSize(fixturePreset, column);
        return `${fixtureSizeLabel(column, size)} ${fixtureNoun({ kind: column, width: size.widthIn / 12 })}`;
      }
      const material = presetBuild({ ...wallPreset, kind });
      if (kind === "wall") return material === "framed" ? "wall" : `${material} wall`;
      if (kind === "interior") return material === "framed" ? "interior wall" : `interior ${material} wall`;
      return WALL_KIND_NAMES[kind].toLowerCase();
    };
    const i = columns.findIndex((t) => t.id === wallPreset.column);
    const next =
      wallPreset.kind === "column" && i < columns.length - 1
        ? describe("column", columns[i + 1].id)
        : (() => {
            const k = WALL_PRESET_ORDER[(WALL_PRESET_ORDER.indexOf(wallPreset.kind) + 1) % WALL_PRESET_ORDER.length];
            return k === "column" ? "columns" : `${WALL_KIND_NAMES[k].toLowerCase()}s`;
          })();
    const kind = wallPreset.kind;
    return {
      name: describe(kind, wallPreset.column),
      next,
      column: kind === "column",
      sized: kind === "wall" || kind === "interior",
    };
  }
  const placingFixture = placingFixtureKind({ tool, fixturePreset, counterPreset, wallPreset });
  const presetSize = presetFixtureSize(fixturePreset, placingFixture ?? "toilet");

  // The Counter tool: the run being drawn, or before one starts, where a click would start it.
  const drawingRuns = tool === "counter" && counterPreset.kind !== "island" && fixturesEditable && !spaceHeld;
  const counterDraftRun =
    drawingRuns && counterDraft
      ? {
          kind: counterPreset.kind as CounterKind,
          points: traceRun(counterDraft.loop, counterDraft.from, counterDraft.to),
          depth: counterDepth(counterPreset.kind as CounterKind),
        }
      : null;
  const counterStartMark = (() => {
    if (!drawingRuns) return null;
    if (counterDraft) return loopPoint(counterDraft.loop, counterDraft.from);
    const start = placementPointer && counterStartAt(placementPointer.pointer);
    return start ? loopPoint(start.loop, start.s) : null;
  })();
  const selectedCounter = activeFloor.counters.find((c) => c.id === selectedCounterId);
  const counterMenuTarget = (() => {
    if (!selectedCounter || (tool !== "select" && tool !== "counter") || counterDraft) return null;
    // Out in front of its longest stretch.
    const pts = selectedCounter.points;
    let i = 0;
    for (let k = 1; k < pts.length - 1; k++) {
      if (distance(pts[k], pts[k + 1]) > distance(pts[i], pts[i + 1])) i = k;
    }
    const front = counterFront(pts, selectedCounter.depth);
    const mid = { x: (front[i].x + front[i + 1].x) / 2, y: (front[i].y + front[i + 1].y) / 2 };
    const len = distance(pts[i], pts[i + 1]) || 1;
    return {
      counter: selectedCounter,
      anchor: worldToScreen(mid, zoom, pan),
      facing: { x: -(pts[i + 1].y - pts[i].y) / len, y: (pts[i + 1].x - pts[i].x) / len },
    };
  })();

  /**
   * The plan's issues right now, for an open menu: worked out live (the issues list waits for
   * the plan to settle), so a fix or a drag shows its effect straight away. Same checks, though.
   */
  const liveIssues = (floor: typeof activeFloor) => checkFloor(floor, floorBelow).filter((i) => !ignoredIssues.includes(i.id));

  const selectedOpening = activeFloor.openings.find((o) => o.id === selectedOpeningId);
  const selectedOutdoor = activeFloor.outdoors?.find((o) => o.id === selectedOutdoorId) ?? null;
  const outdoorHint = (() => {
    if (toolLayer === "outdoors" && !outdoorsEditable) return "Outdoors is locked or hidden · Turn it back on under View → Layers";
    if (tool === "patio") {
      const i = SURFACE_KINDS.indexOf(outdoorPreset.surface);
      const name = OUTDOOR_KINDS[outdoorPreset.surface].label.toLowerCase();
      const next = OUTDOOR_KINDS[SURFACE_KINDS[(i + 1) % SURFACE_KINDS.length]].label.toLowerCase();
      if (outdoorRect) return "Let go to finish · It catches on the house's corners and walls, ⌘ for free";
      if (outdoorDraft)
        return outdoorDraft.length >= 3
          ? "Click the next corner · Click the first corner (or press Enter) to finish · ⌫ takes back a corner, Esc to stop"
          : "Click the next corner · It squares up with the last one · ⌫ takes back a corner, Esc to stop";
      if (selectedOutdoor) return "P for the next type · Drag a corner to reshape it · Click or drag elsewhere to draw another";
      return `Drag out a ${name}, or click its first corner · Catches on the house's walls and corners, ⌘ for free · P for a ${next}`;
    }
    if (tool === "path") {
      if (outdoorDraft) return "Click at the next bend · Click the last point again (or press Enter) to finish · ⌫ takes one back, Esc to stop";
      if (selectedOutdoor) return "Drag a point to reshape it · Click elsewhere to start another path · L for a tree";
      return `Click to start a ${formatFeetInches(outdoorPreset.pathWidthIn / 12)} path, along its middle · L for a tree`;
    }
    if (tool === "bed") {
      if (outdoorDraft)
        return outdoorDraft.length >= 3
          ? "Click the next corner · Click the first corner (or press Enter) to finish · ⌫ takes back a corner, Esc to stop"
          : "Click the next corner · ⌫ takes back a corner, Esc to stop";
      if (selectedOutdoor) return "Click a corner to curve it or square it, drag it to reshape · Click elsewhere to draw another · L for a path";
      return "Click the bed's first corner · Catches on the house's walls and corners, ⌘ for free · L for a path";
    }
    if (tool === "landscape" && !selectedFixture) {
      const kind = fixturePreset.kinds.landscape;
      return `Click to add a ${fixtureSizeLabel(kind, presetFixtureSize(fixturePreset, kind))} ${fixtureType(kind).label.toLowerCase()} · Tab for the next size · L for the next type`;
    }
    if (tool === "select" && selectedOutdoor)
      return `${isPatioKind(selectedOutdoor.kind) ? "P for the next type · " : ""}Drag to move it, a corner to reshape it · Double-click a corner to nudge it · X removes`;
    return null;
  })();
  const outdoorMenuTarget = (() => {
    if (!selectedOutdoor || outdoorGesture || outdoorDraft || !(tool === "select" || tool === "patio" || tool === "path" || tool === "bed")) return null;
    const pts = outdoorPolygons(selectedOutdoor)
      .flat()
      .map((p) => worldToScreen(p, zoom, pan));
    if (pts.length === 0) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const mid = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    // Off the side away from the house, so the menu doesn't cover it.
    const corners = Object.values(activeFloor.nodes).map((n) => worldToScreen(n.point, zoom, pan));
    const house = corners.length
      ? {
          x: (Math.min(...corners.map((c) => c.x)) + Math.max(...corners.map((c) => c.x))) / 2,
          y: (Math.min(...corners.map((c) => c.y)) + Math.max(...corners.map((c) => c.y))) / 2,
        }
      : { x: mid.x, y: mid.y - 1 };
    const dx = mid.x - house.x;
    const dy = mid.y - house.y;
    const facing = Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
    const anchor =
      facing.x !== 0 ? { x: facing.x > 0 ? box.x1 : box.x0, y: mid.y } : { x: mid.x, y: facing.y > 0 ? box.y1 : box.y0 };
    return { outdoor: selectedOutdoor, anchor, facing };
  })();
  const sketchHint =
    tool !== "sketch"
      ? null
      : !layers.sketch.visible
        ? "The sketch is hidden · Draw to bring it back"
        : noteEdit
          ? "Enter to finish · ⇧Enter for a new line"
          : sketchMode === "eraser"
          ? "Drag across lines and notes to rub them out · Q for text"
          : sketchMode === "text"
          ? `Click to letter a ${NOTE_SIZES[noteSize].label.toLowerCase()} note in red pencil · Click a note to change it, drag to move it · Tab for the size · Q for the pencil`
          : sketchLive
            ? sketchLive.straightFrom !== null
              ? "Straight, level, plumb or at 45° · Let go of ⇧ to carry on freehand"
              : "Hold ⇧ to go straight from here"
            : `Draw anywhere · Hold ⇧ for a straight line · Q for the eraser · ⇧Q for ${
                sketchView === "plan" ? "see-through" : sketchView === "through" ? "the sketch alone" : "the plan"
              }`;
  const selectedNote = activeFloor.notes?.find((n) => n.id === selectedNoteId && !n.sketch) ?? null;
  const textHint = noteEdit
    ? "Enter to finish · ⇧Enter for a new line · Empty it to take it out"
    : tool === "text"
      ? !textEditable
        ? "Text is locked or hidden · Turn it back on under View → Layers"
        : `Click anywhere to letter a ${NOTE_SIZES[noteSize].label.toLowerCase()} note · Click a note to change it · Tab for the size`
      : tool === "select" && selectedNote
        ? "Drag or arrow keys move it · Enter or double-click to change it · Tab for the size · X removes"
        : null;
  const jointAt = jointPoint(pickedJoint, activeFloor);
  const jointHint = jointAt
    ? `Arrow keys nudge this corner an inch, ⇧ a foot · ${pickedJoint?.kind === "outdoor" ? "X takes it out · " : ""}Esc to let go`
    : null;
  const hint = jointHint ?? sketchHint ?? textHint ?? outdoorHint ?? contextualHint({
    tool,
    drafting,
    selectedWall: Boolean(visibleSelectedWallId),
    selectedWallInSeries: Boolean(visibleSelectedWallId && wallInSeries(activeFloor, visibleSelectedWallId)),
    selectedOpening: selectedOpening?.kind ?? null,
    selectedSwings: selectedOpening ? swingReach(selectedOpening) > 0 : false,
    selectedRoom: tool === "select" && Boolean(selectedRoomId),
    hasWalls: activeFloor.walls.length > 0,
    wallsLocked,
    clipboard: clipboard ? describeClip(clipboard) : null,
    multiCount:
      multiSelection.walls.length + multiSelection.openings.length + multiSelection.fixtures.length + multiSelection.counters.length,
    placing:
      tool === "door"
        ? openingPresets.door.style === "opening"
          ? `${formatFeetInches(openingPresets.door.widthIn / 12)} cased opening`
          : `${formatFeetInches(openingPresets.door.widthIn / 12)} ${openingPresets.door.style === "slider" ? "sliding" : openingPresets.door.style} door`
        : `${formatFeetInches(openingPresets.window.widthIn / 12)} ${windowStyleLabel(openingPresets.window.style).toLowerCase()} window`,
    placingSwings: swings(openingPresets.door.style),
    blocked:
      (tool === "door" || tool === "window") && openingGhost?.blocked
        ? { reason: openingGhost.blocked, width: openingGhost.input.width }
        : null,
    fixturesLocked:
      toolEditable || toolLayer === "walls"
        ? null
        : toolLayer === "furniture"
          ? "Furniture"
          : toolLayer === "cars"
            ? "Cars"
            : toolLayer === "outdoors"
              ? "Outdoors"
              : "Fixtures",
    selectedFixture: selectedFixture
      ? {
          name: fixtureNoun(selectedFixture),
          key: selectedFixture.kind === "island" ? null : CATEGORY_KEY[fixtureType(selectedFixture.kind).category],
        }
      : null,
    placingFreeStanding: Boolean(placingFixture && fixtureType(placingFixture).freeStanding),
    placingInCorner: Boolean(placingFixture && (fixtureType(placingFixture).corner || fixtureType(placingFixture).landingCorner)),
    placingLinesUp: Boolean(placingFixture && sharesChimney(placingFixture)),
    placingFixture: `${formatFeetInches(presetSize.widthIn / 12)} × ${formatFeetInches(presetSize.depthIn / 12)} ${fixtureNoun({
      kind: placingFixture ?? "toilet",
      width: presetSize.widthIn / 12,
    })}`,
    selectedCounter: selectedCounter ? counterKind(selectedCounter.kind).name.toLowerCase() : null,
    counterTool: {
      kind: counterPreset.kind,
      drawing: Boolean(counterDraft),
      island: `${formatFeetInches(fixturePreset.sizes.island.widthIn / 12)} × ${formatFeetInches(
        fixturePreset.sizes.island.depthIn / 12
      )} island`,
    },
    wallTool: wallToolHint(),
  });
  const menuTarget = (() => {
    if (!selectedOpeningId || tool === "wall") return null;
    const target = openingWithFrame(selectedOpeningId);
    if (!target) return null;
    const { opening, wall, frame } = target;
    // Put the menu on the side the door (or casement) doesn't swing into, clear of the swing arc.
    const reach = swingReach(opening);
    const awaySign = reach > 0 ? -(opening.swing ?? 1) : 1;
    let away = { x: frame.normal.x * awaySign, y: frame.normal.y * awaySign };
    // Pocket doors and most windows have nothing on either side; prefer below/right for readability.
    if (reach === 0 && away.x + away.y < 0) {
      away = { x: -away.x, y: -away.y };
    }
    const pxPerFoot = PIXELS_PER_FOOT * zoom;
    return {
      opening,
      frame,
      away,
      clearancePx: (wall.thickness / 2) * pxPerFoot,
      swingReachPx: reach * pxPerFoot,
    };
  })();
  // What's highlighted as picked: the selection, or, mid-drag, what the box would pick.
  const picked = marquee
    ? marquee.additive
      ? combine(multiSelection, marqueeSelection(marquee))
      : marqueeSelection(marquee)
    : multiSelection;
  // Doors and windows in a picked wall go with it, so they light up too.
  const pickedWalls = new Set(picked.walls);
  const highlighted = {
    walls: picked.walls,
    openings: activeFloor.openings.filter((o) => picked.openings.includes(o.id) || pickedWalls.has(o.wallId)).map((o) => o.id),
    fixtures: picked.fixtures,
    counters: picked.counters,
  };

  const fixtureIds = new Set([...highlighted.fixtures, ...(selectedFixtureId ? [selectedFixtureId] : [])]);
  const counterIds = new Set([...highlighted.counters, ...(selectedCounterId ? [selectedCounterId] : [])]);

  const snapIndicator =
    tool === "wall" && hoverTarget && (hoverTarget.nodeId || hoverTarget.wallId) ? hoverTarget : null;

  const sketchLayer = layers.sketch.visible ? (
    <Layer listening={false}>
      <SketchDrawing strokes={sketchStrokes(activeFloor)} live={sketchLive?.points ?? null} erasing={erasing} zoom={zoom} pan={pan} />
      <NoteDrawings
        list={notes(activeFloor, true).filter((n) => !erasing?.has(n.id))}
        zoom={zoom}
        pan={pan}
        font={font}
        color={RED_PENCIL}
        hiddenId={noteEdit?.id ?? null}
        moved={noteDrag}
      />
    </Layer>
  ) : null;

  // ⌥ over something picked, or carrying the copy an ⌥-drag made: the copy cursor.
  const duplicating =
    tool === "multiselect" && !isPanning && !spaceHeld && (groupMoving ? groupMoving === "copy" : overPicked && altHeld);
  const cursorClass = duplicating
    ? "cursor-copy"
    : isPanning || groupMoving
    ? "cursor-grabbing"
    : spaceHeld
      ? "cursor-grab"
      : (tool === "text" && textEditable) || (sketching && sketchMode === "text")
        ? "cursor-text"
        : sketching && sketchMode === "eraser" && eraserAt
          ? "cursor-none"
          : tool === "wall" || tool === "door" || tool === "window" || tool === "counter" || placingCategory || sketching
            ? "cursor-crosshair"
            : "cursor-default";
  // The pencil draws from its point; the eraser's ring is its own pointer (hidden above).
  const cursorStyle = !isPanning && !spaceHeld && sketching && sketchMode === "pencil" ? pencilCursor() : undefined;


  return (
    <div ref={containerRef} className={`relative h-full w-full overflow-hidden ${cursorClass}`} style={{ background: PAPER, cursor: cursorStyle }}>
      {/* The legend, as on a drawing sheet: north arrow over the scale bar. */}
      <div className="pointer-events-none absolute bottom-16 left-4 z-10 flex flex-col items-start gap-1">
        {showNorthArrow && <NorthArrow />}
        <ScaleLegend zoom={zoom} />
      </div>
      {editingRun && (
        <DimensionEditor
          key={editingRun.key}
          anchor={editingRun.mid}
          length={editingRun.b - editingRun.a}
          vertical={editingRun.side === "left" || editingRun.side === "right"}
          onApply={(feet) => applyDimension(editingRun, feet)}
          onClose={() => setEditingRun(null)}
        />
      )}
      <ZoomControls zoom={zoom} onZoomBy={zoomBy} onReset={resetZoom} onFit={fitToPlan} />
      {wallToolbarTarget && !wallGesture && (
        <WallToolbar
          key={wallToolbarTarget.id}
          anchor={wallToolbarTarget.anchor}
          length={wallToolbarTarget.length}
          wall={wallToolbarTarget.wall}
          container={size}
          onLength={(feet) => setWallLength(wallToolbarTarget.id, feet)}
          onPick={(pick) => restyleWalls([wallToolbarTarget.id], pick)}
          onJoin={
            seriesJoints(activeFloor, wallToolbarTarget.id).length > 0
              ? () => usePlanStore.getState().joinWalls(wallToolbarTarget.id)
              : undefined
          }
          joinBlocked={
            roomLineJoints(activeFloor, wallToolbarTarget.id).length > 0
              ? "A room line ends at this joint. Delete it and the walls join up"
              : undefined
          }
          onDelete={() => deleteWall(wallToolbarTarget.id)}
        />
      )}
      {menuTarget && !draggingOpening && (
        <OpeningMenu
          key={menuTarget.opening.id}
          opening={menuTarget.opening}
          frame={menuTarget.frame}
          anchor={worldToScreen(menuTarget.frame.center, zoom, pan)}
          away={menuTarget.away}
          clearancePx={menuTarget.clearancePx}
          swingReachPx={menuTarget.swingReachPx}
          issues={issuesFor(liveIssues(activeFloor), { opening: menuTarget.opening.id })}
          container={size}
          wallOpeningCount={activeFloor.openings.filter((o) => o.wallId === menuTarget.opening.wallId).length}
          onSpaceEvenly={() => spaceEvenly(menuTarget.opening.wallId)}
          onUpdate={(patch) => updateOpeningAndPreset(menuTarget.opening, patch)}
          onFlip={(part) => flipDoor(menuTarget.opening.id, part)}
          onDelete={() => deleteOpening(menuTarget.opening.id)}
        />
      )}
      {fixtureMenuTarget && (
        <FixtureMenu
          key={fixtureMenuTarget.fixture.id}
          fixture={fixtureMenuTarget.fixture}
          anchor={fixtureMenuTarget.anchor}
          facing={fixtureMenuTarget.facing}
          halfDepthPx={fixtureMenuTarget.halfDepthPx}
          halfWidthPx={fixtureMenuTarget.halfWidthPx}
          issues={issuesFor(liveIssues(activeFloor), { fixture: fixtureMenuTarget.fixture.id })}
          container={size}
          onKind={(kind) =>
            reshapeFixtureAndPreset(fixtureMenuTarget.fixture, kind, sizeAs(fixtureMenuTarget.fixture, kind, fixturePreset.sizes[kind]))
          }
          onReverse={() => updateFixture(fixtureMenuTarget.fixture.id, reverseStairFixture(fixtureMenuTarget.fixture))}
          onTurn={(upper) => updateFixture(fixtureMenuTarget.fixture.id, stairPatch(fixtureMenuTarget.fixture, { upper }))}
          onSteps={(risers) => updateFixture(fixtureMenuTarget.fixture.id, stairPatch(fixtureMenuTarget.fixture, { risers }))}
          onRails={(rails) => updateFixture(fixtureMenuTarget.fixture.id, { rails: rails ?? undefined })}
          flareRoom={stairFlareSides(activeFloor, fixtureMenuTarget.fixture, true).some(Boolean)}
          onFlare={(flare) => updateFixture(fixtureMenuTarget.fixture.id, { flare: flare || undefined })}
          floorAbove={floorAboveName}
          floorBelow={floorBelow?.name ?? null}
          onMoveFloor={(direction) => usePlanStore.getState().moveFixtureToFloor(fixtureMenuTarget.fixture.id, direction)}
          onWell={(wellIn) => {
            const f = fixtureMenuTarget.fixture;
            reshapeOne(f, f.kind, stairSizeIn("stair-u", stairSpanIn(f)), wellIn / 12);
          }}
          chimney={
            isMasonryFire(fixtureMenuTarget.fixture.kind) &&
            wallBehind(activeFloor, fixtureMenuTarget.fixture) &&
            !sharedChimneys(activeFloor.fixtures).has(fixtureMenuTarget.fixture.id)
              ? outsideChimney(activeFloor, fixtureMenuTarget.fixture)
                ? "outside"
                : "inside"
              : null
          }
          onChimney={(chimney) => updateFixture(fixtureMenuTarget.fixture.id, { chimney })}
          onSize={(s, kind) => reshapeFixtureAndPreset(fixtureMenuTarget.fixture, kind, s)}
          canFlip={{
            horizontal: canFlipFixture(activeFloor, fixtureMenuTarget.fixture, "horizontal"),
            vertical: canFlipFixture(activeFloor, fixtureMenuTarget.fixture, "vertical"),
          }}
          onFlip={(axis) => flipFixtureOn(fixtureMenuTarget.fixture, axis)}
          onAngle={(deg) => setFixtureAngle(fixtureMenuTarget.fixture, deg)}
          onAngleStart={beginBatch}
          onAngleEnd={endBatch}
          onDelete={() => deleteFixture(fixtureMenuTarget.fixture.id)}
        />
      )}
      {counterMenuTarget && !counterEndPointer && (
        <CounterMenu
          key={counterMenuTarget.counter.id}
          counter={counterMenuTarget.counter}
          anchor={counterMenuTarget.anchor}
          facing={counterMenuTarget.facing}
          container={size}
          onKind={(kind) => {
            updateCounter(counterMenuTarget.counter.id, { kind, depth: counterDepth(kind) });
            if (tool === "counter") setCounterPreset({ kind });
          }}
          onDepth={(depth) => updateCounter(counterMenuTarget.counter.id, { depth })}
          onCorner={(angledCorner) => updateCounter(counterMenuTarget.counter.id, { angledCorner })}
          onDelete={() => deleteCounter(counterMenuTarget.counter.id)}
        />
      )}
      {outdoorMenuTarget && (
        <OutdoorMenu
          key={outdoorMenuTarget.outdoor.id}
          outdoor={outdoorMenuTarget.outdoor}
          anchor={outdoorMenuTarget.anchor}
          facing={outdoorMenuTarget.facing}
          container={size}
          onKind={(kind) => setSurfaceKind(outdoorMenuTarget.outdoor, kind)}
          onMaterial={(material) => {
            updateOutdoor(outdoorMenuTarget.outdoor.id, { material });
            setOutdoorPreset({ material: [outdoorMenuTarget.outdoor.kind, material] });
          }}
          onWidth={(width) => {
            updateOutdoor(outdoorMenuTarget.outdoor.id, { width });
            setOutdoorPreset({ pathWidthIn: Math.round(width * 12) });
          }}
          onCurved={(curved) => {
            const { id, points } = outdoorMenuTarget.outdoor;
            if (curved === isCurved(outdoorMenuTarget.outdoor)) return;
            const clear = curvesFor(activeFloor, points);
            updateOutdoor(id, { curves: curved ? (clear.some(Boolean) ? clear : points.map(() => true)) : undefined });
            setOutdoorPreset({ bedCurved: curved });
          }}
          onDelete={() => deleteOutdoor(outdoorMenuTarget.outdoor.id)}
        />
      )}
      {noteEdit && (
        <NoteEditor
          key={noteEdit.id ?? `new:${noteEdit.at.x}:${noteEdit.at.y}`}
          anchor={worldToScreen(noteEdit.at, zoom, pan)}
          px={notePx(noteEdit.size, zoom)}
          font={font}
          color={noteEdit.sketch ? RED_PENCIL : INK}
          initial={noteEdit.text}
          onDone={finishNote}
        />
      )}
      {selectedNote && tool === "select" && !noteEdit && !noteDrag && (() => {
        const box = noteBox(selectedNote, font);
        const a = worldToScreen({ x: box.x0, y: box.y0 }, zoom, pan);
        const b = worldToScreen({ x: box.x1, y: box.y0 }, zoom, pan);
        return (
          <NoteMenu
            anchor={{ x: (a.x + b.x) / 2, y: a.y - 4 }}
            size={selectedNote.size}
            onSize={(size) => updateNote(selectedNote.id, { size })}
            onEdit={() => editNote(selectedNote)}
            onDelete={() => deleteNote(selectedNote.id)}
          />
        );
      })()}
      {roomMenuTarget && (
        <RoomMenu
          key={roomMenuTarget.room.id}
          room={roomMenuTarget.room}
          measurements={roomMenuTarget.measurements}
          anchor={roomMenuTarget.anchor}
          container={size}
          onRename={(name) => renameRoom(roomMenuTarget.room.id, name)}
          floorsLayer={layers.floors}
          onFloor={(finish) => setRoomFloor(roomMenuTarget.room.id, finish)}
          onFloorsLayer={(patch) => setLayer("floors", patch)}
          onClose={() => selectRoom(null)}
          issuesFor={(name) => {
            const id = roomMenuTarget.room.id;
            const named = { ...activeFloor, rooms: activeFloor.rooms.map((r) => (r.id === id ? { ...r, name } : r)) };
            return issuesFor(liveIssues(named), { room: id });
          }}
        />
      )}
      <HintBar
        text={hint}
        docked={
          DOCK_MENUS &&
          Boolean(
            (wallToolbarTarget && !wallGesture) ||
              (menuTarget && !draggingOpening) ||
              fixtureMenuTarget ||
              (counterMenuTarget && !counterEndPointer) ||
              outdoorMenuTarget ||
              roomMenuTarget
          )
        }
      />
      {tool === "multiselect" && !marquee && (
        <SelectionBar
          floor={activeFloor}
          selection={multiSelection}
          zoom={zoom}
          pan={pan}
          onCopy={() => usePlanStore.getState().copySelection()}
          onCut={() => usePlanStore.getState().cutSelection()}
          onDelete={deleteSelection}
          onRestyle={(pick) => restyleWalls(multiSelection.walls, pick)}
        />
      )}
      {size.width > 0 && size.height > 0 && (
        <Stage
          ref={stageRef}
          onContextMenu={(e) => e.evt.preventDefault()}
          key={sheetStyle}
          width={size.width}
          height={size.height}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDblClick={handleDblClick}
          onMouseLeave={() => {
            setHoverTarget(null);
            setPlacementPointer(null);
            lastPointerRef.current = null;
          }}
        >
          {showGrid && (
            <GridLayer width={size.width} height={size.height} zoom={zoom} pan={pan} minorSpacingFt={gridSize} />
          )}

          {/* The drawing itself: the floor below as if through tracing paper, this floor's walls, then room lettering. */}
          <DimmableLayer dimmed={seeThrough}>
            {!sketchOnly && (
              <>
            {sunOn && <SunShadow floor={activeFloor} zoom={zoom} pan={pan} />}
            {showFloorBelow && floorBelow && <WallLayer floor={floorBelow} zoom={zoom} pan={pan} ghost />}
            {/* Outside, at grade: beds, paths, patios, decks and porches, then trees and shrubs. */}
            {layers.outdoors.visible && (
              <>
                <OutdoorDrawings floor={activeFloor} zoom={zoom} pan={pan} font={font} selectedId={selectedOutdoorId} />
                <FixtureDrawings
                  floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => isPlant(f.kind)) }}
                  zoom={zoom}
                  pan={pan}
                  font={font}
                  selectedIds={fixtureIds}
                />
              </>
            )}
            {layers.floors.visible && <FloorLayer floor={activeFloor} zoom={zoom} pan={pan} />}
              </>
            )}
          </DimmableLayer>
          {/* The sketch: on the ground and floors, under everything built (or on its own). */}
          {!seeThrough && sketchLayer}
          <DimmableLayer dimmed={seeThrough}>
            {!sketchOnly && (
              <>
            <RoomHighlight floor={activeFloor} zoom={zoom} pan={pan} roomId={visibleSelectedRoomId} />
            {/* Stairs up from the floor below arrive here: each shown in its opening, as the way down. */}
            {floorBelow && <StairsFromBelow below={floorBelow} zoom={zoom} pan={pan} font={font} part="body" />}
            {/* Chimneys standing outside on the floors below, rising past this one. */}
            {floorsBelow.length > 0 && <ChimneysFromBelow floors={floorsBelow} zoom={zoom} pan={pan} />}
            <WallLayer
              floor={activeFloor}
              zoom={zoom}
              pan={pan}
              selectedWallId={visibleSelectedWallId}
              selectedWallIds={highlighted.walls}
            />
            {/* Columns and stairs are part of the building: drawn with the walls (a stair up to its
                break line; what's overhead past it comes last, over all on the floor). */}
            <FixtureDrawings
              floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => fixtureLayer(f.kind) === "walls") }}
              zoom={zoom}
              pan={pan}
              font={font}
              selectedIds={fixtureIds}
              below={floorBelow}
              part="body"
            />
            {floorBelow && <StairsFromBelow below={floorBelow} zoom={zoom} pan={pan} font={font} part="label" />}
            {/* Hearths (they're floor); furniture on the floor; base cabinets, the fixtures set
                into and beside them, then uppers overhead. */}
            {layers.fixtures.visible && (
              <FixtureDrawings
                floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => fixtureLayer(f.kind) === "fixtures") }}
                zoom={zoom}
                pan={pan}
                font={font}
                selectedIds={fixtureIds}
                part="hearth"
              />
            )}
            {layers.furniture.visible && (
              <FixtureDrawings
                floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => fixtureLayer(f.kind) === "furniture") }}
                zoom={zoom}
                pan={pan}
                font={font}
                selectedIds={fixtureIds}
              />
            )}
            {/* Cars, in the garage or on the drive, with the furniture. */}
            {layers.cars.visible && (
              <FixtureDrawings
                floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => fixtureLayer(f.kind) === "cars") }}
                zoom={zoom}
                pan={pan}
                font={font}
                selectedIds={fixtureIds}
              />
            )}
            {layers.fixtures.visible && (
              <>
                <CounterDrawings floor={activeFloor} zoom={zoom} pan={pan} selectedIds={counterIds} />
                <FixtureDrawings
                  floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => fixtureLayer(f.kind) === "fixtures") }}
                  zoom={zoom}
                  pan={pan}
                  font={font}
                  selectedIds={fixtureIds}
                  part="body"
                />
                <CounterDrawings floor={activeFloor} overhead zoom={zoom} pan={pan} selectedIds={counterIds} />
              </>
            )}
            {/* Stairs overhead, past their break lines: dashed over whatever's on the floor under them. */}
            <FixtureDrawings
              floor={{ ...activeFloor, fixtures: activeFloor.fixtures.filter((f) => isStair(f.kind)) }}
              zoom={zoom}
              pan={pan}
              font={font}
              selectedIds={fixtureIds}
              below={floorBelow}
              part="overhead"
            />
            {/* Sunlight falls across the floor and whatever stands on it. */}
            {sunOn && (
              <>
                <SunPatches floor={activeFloor} zoom={zoom} pan={pan} />
                <SunMark floor={activeFloor} zoom={zoom} pan={pan} />
              </>
            )}
            {layers.rooms.visible && (
              <RoomLayer
                floor={activeFloor}
                zoom={zoom}
                pan={pan}
                font={font}
                selectedRoomId={visibleSelectedRoomId}
                floorsShown={layers.floors.visible}
              />
            )}
            {showDimensions && (
              <DimensionLayer
                floor={activeFloor}
                below={floorsBelow}
                zoom={zoom}
                pan={pan}
                font={font}
                highlight={editingRun?.key ?? (tool === "select" ? hoveredRun : null)}
              />
            )}
            {layers.text.visible && (
              <NoteDrawings
                list={notes(activeFloor, false)}
                zoom={zoom}
                pan={pan}
                font={font}
                color={INK}
                selectedId={tool === "select" ? selectedNoteId : null}
                hiddenId={noteEdit?.id ?? null}
                moved={noteDrag}
              />
            )}
              </>
            )}
          </DimmableLayer>
          {/* Seen through: the sketch over the dimmed plan, to trace. */}
          {seeThrough && sketchLayer}

          {/* Interaction: hit areas and handles for walls (and, beneath them, dimensions to click). */}
          {/* The pencil only draws: nothing under it is picked up while sketching. */}
          <Layer visible={!sketchOnly} listening={!sketchOnly && tool !== "sketch"}>
            {outdoorsEditable && tool === "select" && (
              <OutdoorHits
                floor={activeFloor}
                zoom={zoom}
                pan={pan}
                onSelect={selectOutdoor}
                onMoveStart={startOutdoorMove}
                onMove={dragOutdoor}
                onMoveEnd={endOutdoorMove}
              />
            )}
            {showDimensions && !layers.dimensions.locked && canEditWalls && tool === "select" && !editingRun && (
              <DimensionHits
                runs={dimensionRuns(activeFloor, zoom, pan, floorsBelow)}
                onHover={setHoveredRun}
                onPick={(run) => {
                  setHoveredRun(null);
                  selectWall(null);
                  setEditingRun(run);
                }}
              />
            )}
            {/* The selected wall goes last so its corner handles sit above neighbouring walls'
                hit areas (a corner is shared, so the next wall would otherwise cover it). */}
            {canEditWalls && tool !== "multiselect" && [...activeFloor.walls]
              .sort((a, b) => Number(a.id === visibleSelectedWallId) - Number(b.id === visibleSelectedWallId))
              .map((wall) => {
              const start = activeFloor.nodes[wall.startNodeId]?.point;
              const end = activeFloor.nodes[wall.endNodeId]?.point;
              if (!start || !end) return null;
              return (
                <WallShape
                  key={wall.id}
                  start={start}
                  end={end}
                  thickness={wall.thickness}
                  zoom={zoom}
                  pan={pan}
                  selected={wall.id === visibleSelectedWallId}
                  canDrag={tool === "select"}
                  showLength={wallGesture}
                  font={font}
                  onWallClick={() => {
                    if (tool === "select") selectWall(wall.id);
                  }}
                  onWallDragStart={({ extrude, duplicate }) => {
                    // Remember where the wall started, so every move is relative to that and
                    // the whole drag is one undo step.
                    // Pressing on a wall and dragging selects and moves it in one go.
                    selectWall(wall.id);
                    wallDragOriginRef.current = { start, end };
                    // ⌃ on a stretch of a longer run pulls just that stretch out of it.
                    extrudeRef.current =
                      extrude && wallInSeries(activeFloor, wall.id)
                        ? {
                            base: activeFloor,
                            ends: new Set([wall.startNodeId, wall.endNodeId]),
                            ids: { startNodeId: nanoid(), endNodeId: nanoid(), startWallId: nanoid(), endWallId: nanoid() },
                          }
                        : null;
                    setWallGesture(true);
                    beginBatch();
                    // ⌥ (and not pulling it out): a copy comes away, joined to nothing, and the
                    // wall stays.
                    wallCopyRef.current = null;
                    if (duplicate && !extrudeRef.current) {
                      const made = copiesForDrag({ ...EMPTY_SELECTION, walls: [wall.id] });
                      const copyId = made?.pasted.walls[0];
                      const state = usePlanStore.getState();
                      const copy = copyId && state.floors.find((f) => f.id === state.activeFloorId)?.walls.find((w) => w.id === copyId);
                      if (copy) {
                        wallCopyRef.current = { id: copy.id, startNodeId: copy.startNodeId, endNodeId: copy.endNodeId };
                        selectWall(copy.id);
                        setCopyDragging(true);
                      }
                    }
                  }}
                  onWallDragMove={(delta, shift, free) => {
                    const origin = wallDragOriginRef.current;
                    if (!origin) return;
                    const extruding = extrudeRef.current;
                    if (extruding) {
                      // Straight out from the wall, either way. ⌘ turns the grid and lining up off.
                      const len = distance(origin.start, origin.end) || 1;
                      const normal = { x: -(origin.end.y - origin.start.y) / len, y: (origin.end.x - origin.start.x) / len };
                      let out = delta.x * normal.x + delta.y * normal.y;
                      if (!free && showGrid) out = Math.round(out / gridSize) * gridSize;
                      let offset = { x: normal.x * out, y: normal.y * out };
                      const lockX = Math.abs(normal.x) < 1e-6;
                      const lockY = Math.abs(normal.y) < 1e-6;
                      if (!free && (lockX || lockY)) {
                        const aligned = snapWallMove(extruding.base, [origin.start, origin.end], wall.thickness, offset, {
                          exclude: extruding.ends,
                          lockX,
                          lockY,
                        });
                        offset = aligned.delta;
                        setDragGuides(aligned.guides);
                      } else {
                        setDragGuides([]);
                      }
                      extrudeWall(extruding.base, wall.id, offset, extruding.ids);
                      return;
                    }
                    // An ⌥-drag moves the copy's corners.
                    const moving = wallCopyRef.current ?? wall;
                    // Shift locks the move to whichever axis it's mostly along.
                    const locked = shift ? constrainToAxis({ x: 0, y: 0 }, delta) : delta;
                    // ⌘: exactly where it's dragged, no grid and no lining up.
                    if (free) {
                      setDragGuides([]);
                      moveNodes({
                        [moving.startNodeId]: { x: origin.start.x + locked.x, y: origin.start.y + locked.y },
                        [moving.endNodeId]: { x: origin.end.x + locked.x, y: origin.end.y + locked.y },
                      });
                      return;
                    }
                    // Snap the offset, not the corners, so the wall keeps its exact length and angle.
                    const gridded = showGrid ? snapToGrid(locked, gridSize) : locked;
                    // Line either end up with other corners; Shift keeps the locked axis locked.
                    // ...or a face flush with a stair's side.
                    const { delta: d, guides } = snapWallMove(activeFloor, [origin.start, origin.end], wall.thickness, gridded, {
                      exclude: new Set([moving.startNodeId, moving.endNodeId]),
                      lockX: shift && locked.x === 0,
                      lockY: shift && locked.y === 0,
                    });
                    setDragGuides(guides);
                    moveNodes({
                      [moving.startNodeId]: { x: origin.start.x + d.x, y: origin.start.y + d.y },
                      [moving.endNodeId]: { x: origin.end.x + d.x, y: origin.end.y + d.y },
                    });
                  }}
                  onWallDragEnd={() => {
                    wallDragOriginRef.current = null;
                    wallCopyRef.current = null;
                    islandCarry.current = null;
                    setCopyDragging(false);
                    extrudeRef.current = null;
                    setWallGesture(false);
                    setDragGuides([]);
                    endBatch();
                  }}
                  onNodeDragStart={() => {
                    setWallGesture(true);
                    beginBatch();
                  }}
                  onNodeDragEnd={() => {
                    setWallGesture(false);
                    setDragGuides([]);
                    // Dropped on a corner or a wall: join them (inside the drag's undo step).
                    const join = joinRef.current;
                    joinRef.current = null;
                    setJoinTarget(null);
                    if (join?.target) {
                      joinCorner(
                        join.nodeId,
                        "nodeId" in join.target ? { nodeId: join.target.nodeId } : join.target
                      );
                    }
                    endBatch();
                  }}
                  onMoveStartNode={(point, shift, free) =>
                    moveNode(wall.startNodeId, placeCorner(point, end, shift, wall.startNodeId, free))
                  }
                  onMoveEndNode={(point, shift, free) =>
                    moveNode(wall.endNodeId, placeCorner(point, start, shift, wall.endNodeId, free))
                  }
                />
              );
            })}

            {/* Counters, fixtures, and doors and windows: picked and dragged above the walls. */}
            {fixturesEditable && tool === "select" && (
              <CounterHits floor={activeFloor} zoom={zoom} pan={pan} onSelect={selectCounter} />
            )}

            {tool !== "wall" && tool !== "multiselect" && !drawingRuns && !drawingOutdoor && (
              <FixtureHits
                floor={{
                  ...activeFloor,
                  fixtures: activeFloor.fixtures.filter((f) => canEditKind(f.kind) && !(intoIslands && f.kind === "island")),
                }}
                zoom={zoom}
                pan={pan}
                onSelect={selectFixture}
                onMove={dragFixture}
                onMoveStart={() => {
                  setDraggingFixture(true);
                  beginBatch();
                  // ⌥: a copy comes away, and the one grabbed stays.
                  const id = usePlanStore.getState().selectedFixtureId;
                  fixtureDragStart.current = activeFloor.fixtures.find((f) => f.id === id)?.center ?? null;
                  const made = altRef.current && id ? copiesForDrag({ ...EMPTY_SELECTION, fixtures: [id] }) : null;
                  const copy = id && made?.ids.get(id);
                  if (id && copy) {
                    fixtureCopyRef.current = new Map([[id, copy]]);
                    selectFixture(copy);
                    setCopyDragging(true);
                  }
                }}
                onMoveEnd={() => {
                  // A fridge dropped on a counter run cuts the run for it (the copy, if ⌥-dragged:
                  // that's what's selected now).
                  const dropped = usePlanStore.getState().selectedFixtureId;
                  if (dropped) usePlanStore.getState().cutCountersUnder(dropped);
                  setDraggingFixture(false);
                  fixtureDragStart.current = null;
                  fixtureCopyRef.current = null;
                  islandCarry.current = null;
                  setCopyDragging(false);
                  endBatch();
                }}
              />
            )}

            {/* Furniture turns by a handle off its back. */}
            {selectedFixture &&
              fixtureLayer(selectedFixture.kind) === "furniture" &&
              canEditKind(selectedFixture.kind) &&
              tool !== "wall" &&
              tool !== "multiselect" &&
              !draggingFixture && (
                <RotateHandle
                  fixture={selectedFixture}
                  zoom={zoom}
                  pan={pan}
                  font={font}
                  onStart={() => {
                    setTurningFixture(true);
                    beginBatch();
                  }}
                  onRotate={(deg) => setFixtureAngle(selectedFixture, deg)}
                  onEnd={() => {
                    setTurningFixture(false);
                    endBatch();
                  }}
                />
              )}

            {/* A selected run's ends, to drag it longer or shorter. */}
            {selectedCounter && fixturesEditable && (tool === "select" || tool === "counter") && !counterDraft && (
              <CounterEndHandles
                counter={selectedCounter}
                zoom={zoom}
                pan={pan}
                onStart={(end) => startCounterEnd(selectedCounter, end)}
                onDrag={(pointer, free) => dragCounterEnd(selectedCounter, pointer, free)}
                onEnd={() => {
                  if (counterEndDrag.current) endBatch();
                  counterEndDrag.current = null;
                  setCounterEndPointer(null);
                }}
              />
            )}

            {/* A selected patio's or path's corners, to reshape it. */}
            {selectedOutdoor && outdoorsEditable && (tool === "select" || tool === "patio" || tool === "path" || tool === "bed") && !outdoorDraft && (
              <OutdoorHandles
                outdoor={selectedOutdoor}
                zoom={zoom}
                pan={pan}
                onStart={(index, insert) => startOutdoorCorner(selectedOutdoor, index, insert)}
                onDrag={dragOutdoorCorner}
                onEnd={endOutdoorCorner}
                onToggle={selectedOutdoor.kind === "bed" ? (index) => toggleOutdoorCorner(selectedOutdoor.id, index) : undefined}
                // Called once the second click's own (empty) drag has ended, so the undo inside lands cleanly.
                onPick={(index) => pickOutdoorCorner(selectedOutdoor.id, index)}
              />
            )}

            <OpeningLayer
              floor={activeFloor}
              zoom={zoom}
              pan={pan}
              tool={tool}
              locked={wallsLocked}
              selectedOpeningId={selectedOpeningId}
              selectedOpeningIds={highlighted.openings}
              onSelect={selectOpening}
              onMove={slideOpening}
              onMoveStart={() => {
                setDraggingOpening(true);
                beginBatch();
                // ⌥: one stays where it was, and the one dragged is the copy, sliding off.
                const state = usePlanStore.getState();
                const o = altRef.current && state.selectedOpeningId && activeFloor.openings.find((x) => x.id === state.selectedOpeningId);
                if (o) {
                  const { id: _id, ...rest } = o;
                  state.addOpening(rest);
                  setCopyDragging(true);
                }
              }}
              onMoveEnd={() => {
                setDraggingOpening(false);
                setOpeningGuides(NO_GUIDES);
                setCopyDragging(false);
                endBatch();
              }}
            />
            {/* Notes, on top of everything to grab: click to pick (Select) or change (Text). */}
            {textEditable && (tool === "select" || tool === "text") && (
              <NoteHits
                list={notes(activeFloor, false)}
                zoom={zoom}
                pan={pan}
                font={font}
                draggable={tool === "select"}
                onPick={(note) => selectNote(note.id)}
                onEdit={editNote}
                onStart={(note) => {
                  // ⌥: one stays where it was, and the one dragged is the copy.
                  if (!altRef.current) return;
                  beginBatch();
                  const { id: _id, ...rest } = note;
                  addNote(rest);
                  setCopyDragging(true);
                }}
                onDrag={(id, at) => setNoteDrag({ id, at })}
                onDrop={(id, at) => {
                  setNoteDrag(null);
                  updateNote(id, { at });
                }}
                onEnd={() => {
                  if (!copyDragging) return;
                  setCopyDragging(false);
                  endBatch();
                }}
              />
            )}

          </Layer>

          {/* Overlays: issue clouds, guides, and previews of what a click would add. */}
          <Layer listening={false}>
            {!sketchOnly && <IssueLayer zoom={zoom} pan={pan} />}
            {sketching && sketchMode === "eraser" && eraserAt && (
              <EraserRing at={eraserAt} radiusPx={ERASER_PX} zoom={zoom} pan={pan} />
            )}

            <Group>
              {draggingOpening && <SpacingGuides guides={openingGuides} zoom={zoom} pan={pan} />}
              {openingGhost && !openingGhost.blocked && (
                <SpacingGuides guides={openingGhost.guides} zoom={zoom} pan={pan} />
              )}
            </Group>

            {openingGhost && (
              <OpeningGhost
                opening={{ id: "ghost", ...openingGhost.input }}
                wallStart={openingGhost.wallStart}
                wallEnd={openingGhost.wallEnd}
                thickness={openingGhost.wall.thickness}
                inset={insetSide(activeFloor, { id: "ghost", ...openingGhost.input }, openingGhost.wall) ?? undefined}
                zoom={zoom}
                pan={pan}
                blocked={Boolean(openingGhost.blocked)}
              />
            )}
            {floatingGhost && (
              <OpeningGhost
                opening={{ id: "ghost", ...floatingGhost.input }}
                wallStart={floatingGhost.wallStart}
                wallEnd={floatingGhost.wallEnd}
                thickness={floatingGhost.thickness}
                zoom={zoom}
                pan={pan}
                blocked={false}
                floating
              />
            )}

            {fixtureGhost && (
              <FixtureGhost fixture={fixtureGhost.fixture} zoom={zoom} pan={pan} floating={fixtureGhost.floating} font={font} />
            )}

            {drawingOutdoor && outdoorKindNow && (outdoorDraft || outdoorRect || outdoorCursor) && (
              <Group>
                <SmartGuides guides={outdoorCursor?.guides ?? []} zoom={zoom} pan={pan} />
                <OutdoorDraft
                  floor={activeFloor}
                  kind={outdoorKindNow}
                  material={outdoorMaterial({ kind: outdoorKindNow, material: outdoorPreset.materials[outdoorKindNow] })}
                  width={outdoorPreset.pathWidthIn / 12}
                  points={outdoorRect ? rectCorners(outdoorRect) : (outdoorDraft ?? [])}
                  curved={outdoorKindNow === "bed" && outdoorPreset.bedCurved}
                  cursor={outdoorRect ? null : (outdoorCursor?.point ?? null)}
                  closes={!outdoorRect && Boolean(outdoorCursor?.closes)}
                  zoom={zoom}
                  pan={pan}
                  font={font}
                />
                {outdoorRect && (
                  <OutdoorSides outdoor={{ id: "rect", kind: outdoorKindNow, points: rectCorners(outdoorRect) }} zoom={zoom} pan={pan} font={font} />
                )}
              </Group>
            )}
            {selectedOutdoor && !outdoorDraft && (tool === "select" || tool === "patio" || tool === "path" || tool === "bed") && (
              <OutdoorSides outdoor={selectedOutdoor} zoom={zoom} pan={pan} font={font} />
            )}

            {jointAt && (
              <Group listening={false} {...worldToScreen(jointAt, zoom, pan)}>
                <Circle radius={9} stroke={BLUE_PENCIL} strokeWidth={1.5} fill={BLUE_PENCIL_FILL} opacity={0.9} />
                <Circle radius={3.5} fill={BLUE_PENCIL} />
              </Group>
            )}
            {drawingRuns && (counterDraftRun || counterStartMark) && (
              <CounterDraft run={counterDraftRun} start={counterStartMark} zoom={zoom} pan={pan} />
            )}
            {selectedCounter && counterEndPointer && (
              <Text
                x={counterEndPointer.x + 12}
                y={counterEndPointer.y - 24}
                text={formatFeetInches(counterLength(selectedCounter))}
                fontSize={15}
                fill={BLUE_PENCIL}
                fontFamily={font}
                letterSpacing={15 * LETTER_SPACING_EM}
                listening={false}
              />
            )}

            {counterDraftRun && placementPointer && counterLength(counterDraftRun) >= 0.05 && (
              <Group>
                <Text
                  x={placementPointer.pointer.x + 12}
                  y={placementPointer.pointer.y - 24}
                  text={formatFeetInches(counterLength(counterDraftRun))}
                  fontSize={15}
                  fill={BLUE_PENCIL}
                  fontFamily={font}
                  letterSpacing={15 * LETTER_SPACING_EM}
                />
              </Group>
            )}

            {tool === "wall" && !columnMode && canEditWalls && (drafting || hoverTarget) && (
              <Group>
                <SmartGuides guides={hoverTarget?.guides ?? []} zoom={zoom} pan={pan} />
                {/* The wall you're about to draw, exactly as it will look, at half strength. Before
                    the first click, a square of wall marks where it will start. */}
                <Shape
                  opacity={0.5}
                  sceneFunc={(context) => {
                    const ctx = context._context;
                    const toScreen = (p: Point) => worldToScreen(p, zoom, pan);
                    // Preview at the thickness it'll get: a wall inside a room is a partition.
                    const probe =
                      chainStart && previewEnd
                        ? { x: (chainStart.point.x + previewEnd.x) / 2, y: (chainStart.point.y + previewEnd.y) / 2 }
                        : (chainStart?.point ?? hoverTarget?.point);
                    const t =
                      wallPreset.kind === "column"
                        ? WALL_TYPES.exterior.thickness
                        : presetWallThicknessIn(wallPreset, probe && roomAt(activeFloor, probe) ? "interior" : "exterior") / 12;

                    let corners: Point[];
                    if (chainStart && previewEnd && previewLength >= 0.05) {
                      corners = wallPolygon(chainStart.point, previewEnd, t).map(toScreen);
                    } else {
                      const c = chainStart?.point ?? hoverTarget?.point;
                      if (!c) return;
                      corners = [
                        { x: c.x - t / 2, y: c.y - t / 2 },
                        { x: c.x + t / 2, y: c.y - t / 2 },
                        { x: c.x + t / 2, y: c.y + t / 2 },
                        { x: c.x - t / 2, y: c.y + t / 2 },
                      ].map(toScreen);
                    }
                    fillPolygon(ctx, corners, POCHE);
                    const face = { color: INK, width: 1.35, wobble: 0, overshootStart: 2, overshootEnd: 2 };
                    drawInkLine(ctx, corners[0], corners[1], { ...face, seed: "ghost-a" });
                    drawInkLine(ctx, corners[3], corners[2], { ...face, seed: "ghost-b" });
                    const cap = { color: INK, width: 1.35, wobble: 0 };
                    drawInkLine(ctx, corners[1], corners[2], { ...cap, seed: "ghost-c" });
                    drawInkLine(ctx, corners[0], corners[3], { ...cap, seed: "ghost-d" });
                  }}
                />
                <Shape
                  sceneFunc={(context) => {
                    const ctx = context._context;
                    // What the cursor will connect to: a circle on an existing corner, a square
                    // on a wall where it'll form a junction.
                    if (!snapIndicator) {
                      if (hoverTarget) drawCrosshair(ctx, worldToScreen(hoverTarget.point, zoom, pan));
                      return;
                    }
                    const c = worldToScreen(snapIndicator.point, zoom, pan);
                    ctx.save();
                    ctx.strokeStyle = BLUE_PENCIL;
                    ctx.fillStyle = PAPER;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    if (snapIndicator.nodeId) ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
                    else ctx.rect(c.x - 4.5, c.y - 4.5, 9, 9);
                    ctx.fill();
                    ctx.stroke();
                    ctx.restore();
                  }}
                />
                {drafting && previewScreenEnd && previewLength >= 0.05 && (
                  <Text
                    x={previewScreenEnd.x + 12}
                    y={previewScreenEnd.y - 24}
                    text={formatFeetInches(previewLength)}
                    fontSize={15}
                    fill={BLUE_PENCIL}
                    fontFamily={font}
                    letterSpacing={15 * LETTER_SPACING_EM}
                  />
                )}
              </Group>
            )}
            {marquee && (
              <Group>
                {/* Rightward (wholly inside) is a solid box; leftward (touching) is dashed, as in CAD. */}
                <Rect
                  x={Math.min(marquee.start.x, marquee.end.x)}
                  y={Math.min(marquee.start.y, marquee.end.y)}
                  width={Math.abs(marquee.end.x - marquee.start.x)}
                  height={Math.abs(marquee.end.y - marquee.start.y)}
                  stroke={BLUE_PENCIL}
                  strokeWidth={1}
                  dash={marquee.end.x >= marquee.start.x ? undefined : [5, 4]}
                  fill={BLUE_PENCIL_FILL}
                  opacity={marquee.end.x >= marquee.start.x ? 0.55 : 0.4}
                />
              </Group>
            )}

            {(dragGuides.length > 0 || joinTarget) && (
              <Group>
                <SmartGuides guides={dragGuides} zoom={zoom} pan={pan} />
                {joinTarget && (
                  <Shape
                    sceneFunc={(context) => {
                      // Same marks as when drawing: a circle joins a corner, a square makes a T.
                      const ctx = context._context;
                      const c = worldToScreen(joinTarget.point, zoom, pan);
                      ctx.save();
                      ctx.strokeStyle = BLUE_PENCIL;
                      ctx.fillStyle = PAPER;
                      ctx.lineWidth = 2;
                      ctx.beginPath();
                      if ("nodeId" in joinTarget) ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
                      else ctx.rect(c.x - 6.5, c.y - 6.5, 13, 13);
                      ctx.stroke();
                      ctx.restore();
                    }}
                  />
                )}
              </Group>
            )}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

/** How much of the plan shows in see-through: enough to work on, faint enough to see the sketch past it. */
const SEE_THROUGH_OPACITY = 0.75;

/**
 * A drawing layer that can be dimmed as a whole. The canvas itself is faded, rather than every
 * shape in it, so overlapping shapes (a floor and the walls round it) don't show through each other.
 */
function DimmableLayer({ dimmed, children }: { dimmed: boolean; children: React.ReactNode }) {
  const ref = useRef<Konva.Layer>(null);
  useEffect(() => {
    const canvas = ref.current?.getCanvas()._canvas;
    if (canvas) canvas.style.opacity = dimmed ? String(SEE_THROUGH_OPACITY) : "";
  }, [dimmed]);
  return (
    <Layer ref={ref} listening={false}>
      {children}
    </Layer>
  );
}
