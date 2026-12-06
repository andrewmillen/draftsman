import { nanoid } from "nanoid";
import { create } from "zustand";
import type { DoorStyle, Floor, FloorFinish, Opening, Point, Tool, WallType, WindowStyle } from "./types";
import { DEFAULT_LAYERS, type LayerId, type LayerState } from "./layers";
import type { SnapTarget } from "./geometry";
import {
  deleteWall as deleteWallOp,
  deleteWalls as deleteWallsOp,
  joinCorner as joinCornerOp,
  moveNodes as moveNodesOp,
  placeWall as placeWallOp,
  stretchPlan as stretchPlanOp,
  weldFloor,
} from "./planOps";
import { WALL_TYPES, classifyWalls } from "./wallTypes";
import { DEFAULT_DOOR_WIDTH_IN, DEFAULT_WINDOW_WIDTH_IN } from "./catalog";
import { outwardSide } from "./openingPlacement";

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

function createFloor(name: string, level: number): Floor {
  return { id: nanoid(), name, level, nodes: {}, walls: [], rooms: [], openings: [] };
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

  past: Snapshot[];
  future: Snapshot[];

  tool: Tool;
  showGrid: boolean;
  gridSize: number; // feet
  showFloorBelow: boolean;
  /** Which parts of the drawing are shown, and which are locked against edits. */
  layers: Record<LayerId, LayerState>;
  showNorthArrow: boolean;
  /** Plan issues the user has said are fine as they are (see checks.ts), by issue id. */
  ignoredIssues: string[];
  /** Whether problems are marked on the drawing with revision clouds. */
  showIssueMarkers: boolean;

  zoom: number;
  pan: Point;

  selectedWallId: string | null;
  selectedOpeningId: string | null;
  selectedRoomId: string | null;
  /** What's picked with the Multi-select tool. */
  multiSelection: MultiSelection;
  /** The kind of door and window the Door and Window tools place next. */
  openingPresets: OpeningPresets;
  /** A plan was just opened without a saved view: frame it once the canvas knows its size. */
  fitPending: boolean;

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
  setActiveFloor: (id: string) => void;

  // Node graph actions
  moveNode: (nodeId: string, point: Point) => void;
  /** Moves several corners at once (e.g. both ends of a dragged wall). Openings stay put. */
  moveNodes: (moves: Record<string, Point>) => void;

  // Wall actions
  /**
   * Draws a wall between two snapped points, joining existing corners, splitting walls it meets
   * partway (T-junctions), and creating or dividing rooms. Returns null if nothing was drawn.
   */
  placeWall: (start: SnapTarget, end: SnapTarget) => { endNodeId: string; closedRoom: boolean } | null;
  deleteWall: (id: string) => void;
  /** Sets a wall's type by hand (it then stays that way), or hands it back to automatic. */
  setWallType: (id: string, type: WallType | "auto") => void;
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
  setMultiSelection: (selection: MultiSelection) => void;
  /** Deletes everything in the multi-selection, as one undo step. */
  deleteSelection: () => void;

  // Tool / view
  setTool: (tool: Tool) => void;
  toggleGrid: () => void;
  toggleFloorBelow: () => void;
  setLayer: (id: LayerId, patch: Partial<LayerState>) => void;
  setDoorPreset: (patch: Partial<OpeningPresets["door"]>) => void;
  setWindowPreset: (patch: Partial<OpeningPresets["window"]>) => void;
  toggleNorthArrow: () => void;
  setIssueIgnored: (id: string, ignored: boolean) => void;
  toggleIssueMarkers: () => void;
  setZoom: (zoom: number) => void;
  setPan: (pan: Point) => void;
};

/** The subset of state that's saved with a plan. Undo history and selection stay in memory. */
export type PersistedPlan = Pick<
  PlanState,
  | "floors"
  | "activeFloorId"
  | "northAngle"
  | "showGrid"
  | "showFloorBelow"
  | "layers"
  | "openingPresets"
  | "showNorthArrow"
  | "ignoredIssues"
  | "showIssueMarkers"
  | "zoom"
  | "pan"
>;

function pushCapped(stack: Snapshot[], snapshot: Snapshot): Snapshot[] {
  const next = [...stack, snapshot];
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
}

export type MultiSelection = { walls: string[]; openings: string[] };

export type OpeningPatch = Partial<Pick<Opening, "width" | "style" | "windowStyle" | "offset">>;

export type OpeningPresets = {
  door: { style: DoorStyle; widthIn: number };
  window: { style: WindowStyle; widthIn: number };
};
const DEFAULT_PRESETS: OpeningPresets = {
  door: { style: "single", widthIn: DEFAULT_DOOR_WIDTH_IN },
  window: { style: "double-hung", widthIn: DEFAULT_WINDOW_WIDTH_IN },
};
export const EMPTY_SELECTION: MultiSelection = { walls: [], openings: [] };

const NO_SELECTION = {
  selectedWallId: null,
  selectedOpeningId: null,
  selectedRoomId: null,
  multiSelection: EMPTY_SELECTION,
} as const;

/** Drops selections that point at things that no longer exist (e.g. after an undo). */
function validSelection(
  floors: Floor[],
  activeFloorId: string,
  selection: Pick<PlanState, "selectedWallId" | "selectedOpeningId" | "selectedRoomId" | "multiSelection">
) {
  const floor = floors.find((f) => f.id === activeFloorId);
  const { selectedWallId: w, selectedOpeningId: o, selectedRoomId: r, multiSelection: m } = selection;
  const walls = new Set(floor?.walls.map((x) => x.id));
  const openings = new Set(floor?.openings.map((x) => x.id));
  return {
    selectedWallId: w && walls.has(w) ? w : null,
    selectedOpeningId: o && openings.has(o) ? o : null,
    selectedRoomId: r && floor?.rooms.some((x) => x.id === r) ? r : null,
    multiSelection:
      m.walls.length + m.openings.length === 0
        ? m
        : { walls: m.walls.filter((id) => walls.has(id)), openings: m.openings.filter((id) => openings.has(id)) },
  };
}

// Batch bookkeeping lives outside React state: nothing renders from it.
let batchDepth = 0;
let batchStart: Snapshot | null = null;

export const usePlanStore = create<PlanState>()((set, get) => {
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

  return {
    ...initial,
    past: [],
    future: [],
    tool: "wall",
    gridSize: DEFAULT_GRID_SIZE,
    fitPending: false,
    ...NO_SELECTION,

    loadPlan: (plan, options) => {
      batchDepth = 0;
      batchStart = null;
      const empty = plan.floors.every((f) => f.walls.length === 0);
      set({
        ...plan,
        past: [],
        future: [],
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
        const floor = createFloor(`Floor ${nextLevel + 1}`, nextLevel);
        return {
          ...commit(state, [...state.floors, floor]),
          activeFloorId: floor.id,
          ...NO_SELECTION,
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

    placeWall: (start, end) => {
      const state = get();
      const floor = state.floors.find((f) => f.id === state.activeFloorId);
      if (!floor) return null;
      const result = placeWallOp(floor, start, end, DEFAULT_WALL_THICKNESS);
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

    setWallType: (id, type) =>
      set((state) =>
        commit(
          state,
          mapActiveFloor(state.floors, state.activeFloorId, (f) =>
            classifyWalls({
              ...f,
              walls: f.walls.map((w) =>
                w.id !== id
                  ? w
                  : type === "auto"
                    ? { ...w, typeLocked: false }
                    : { ...w, type, typeLocked: true, thickness: WALL_TYPES[type].thickness }
              ),
            })
          )
        )
      ),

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
    setMultiSelection: (selection) => set({ ...NO_SELECTION, multiSelection: selection }),

    deleteSelection: () =>
      set((state) => {
        const { walls, openings } = state.multiSelection;
        if (walls.length + openings.length === 0) return {};
        const floors = mapActiveFloor(state.floors, state.activeFloorId, (f) =>
          classifyWalls(deleteWallsOp({ ...f, openings: f.openings.filter((o) => !openings.includes(o.id)) }, walls))
        );
        return { ...commit(state, floors), ...NO_SELECTION };
      }),

    setTool: (tool) => set({ tool, ...NO_SELECTION }),
    toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
    toggleFloorBelow: () => set((state) => ({ showFloorBelow: !state.showFloorBelow })),
    setLayer: (id, patch) =>
      set((state) => {
        const layers = { ...state.layers, [id]: { ...state.layers[id], ...patch } };
        // Locking walls lets go of a wall or opening that was selected for editing.
        const releases = id === "walls" && layers.walls.locked;
        return releases ? { layers, selectedWallId: null, selectedOpeningId: null } : { layers };
      }),
    setDoorPreset: (patch) =>
      set((state) => ({
        openingPresets: { ...state.openingPresets, door: { ...state.openingPresets.door, ...patch } },
      })),
    setWindowPreset: (patch) =>
      set((state) => ({
        openingPresets: { ...state.openingPresets, window: { ...state.openingPresets.window, ...patch } },
      })),
    toggleNorthArrow: () => set((state) => ({ showNorthArrow: !state.showNorthArrow })),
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
});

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
    showNorthArrow: true,
    ignoredIssues: [],
    showIssueMarkers: true,
    zoom: 1,
    pan: { x: 0, y: 0 },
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
    showNorthArrow: state.showNorthArrow,
    ignoredIssues: state.ignoredIssues,
    showIssueMarkers: state.showIssueMarkers,
    zoom: state.zoom,
    pan: state.pan,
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
      walls: Array.isArray(f.walls) ? f.walls : [],
      rooms: Array.isArray(f.rooms) ? f.rooms : [],
      openings: Array.isArray(f.openings) ? f.openings : [],
    }))
    .map(weldFloor)
    .map(classifyWalls);
  const northAngle = typeof saved.northAngle === "number" ? normalizeDegrees(saved.northAngle) : 0;
  // Layers added since the plan was saved start out shown; the old dimensions switch carries over.
  const legacy = saved as { showDimensions?: boolean };
  const layers = { ...DEFAULT_LAYERS, ...(saved.layers ?? {}) };
  if (!saved.layers && legacy.showDimensions === false) layers.dimensions = { visible: false, locked: false };
  const openingPresets = {
    door: { ...DEFAULT_PRESETS.door, ...saved.openingPresets?.door },
    window: { ...DEFAULT_PRESETS.window, ...saved.openingPresets?.window },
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
    showNorthArrow: bool(saved.showNorthArrow, true),
    ignoredIssues,
    showIssueMarkers: bool(saved.showIssueMarkers, true),
    zoom,
    pan,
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
