// All real-world coordinates and lengths are in feet (floats) unless noted.

export type Point = {
  x: number;
  y: number;
};

/** A shared corner. Multiple walls can reference the same node, so moving it moves every attached wall. */
export type WallNode = {
  id: string;
  point: Point;
};

/** Outside walls are built heavier (2x6, sheathed, insulated) than partitions (2x4). */
export type WallType = "exterior" | "interior";

/**
 * What a wall is built of. Framed walls take their thickness from being exterior or interior;
 * the rest have their own (see wallTypes.ts). A half wall is a framed pony wall, 42" high. A
 * room line isn't built at all: it divides an open space into rooms (kitchen, dining, living).
 */
export type WallBuild = "framed" | "concrete" | "brick" | "stone" | "half" | "fence" | "line";

export type Wall = {
  id: string;
  startNodeId: string;
  endNodeId: string;
  /** Wall thickness in feet, from its type (see wallTypes.ts). */
  thickness: number;
  /** Worked out from the rooms on either side, unless set by hand (`typeLocked`). */
  type?: WallType;
  /** The type was picked by hand, so automatic classification leaves it alone. */
  typeLocked?: boolean;
  /** What it's built of; framed when not set. */
  build?: WallBuild;
};

/** An enclosed loop of walls, detected automatically when a drawn chain closes on itself. */
export type Room = {
  id: string;
  /** Wall ids forming the loop, in order. wallIds[i] connects nodeIds[i] -> nodeIds[i + 1]. */
  wallIds: string[];
  /** Node ids forming the loop, in order, wrapping back to nodeIds[0]. */
  nodeIds: string[];
  /** What the room is, e.g. "Kitchen". Lettered on the plan. */
  name?: string;
  /** What the floor is finished with (see floors.ts). */
  floor?: FloorFinish;
};

export type FloorMaterial = "hardwood" | "vinyl" | "tile" | "herringbone" | "flagstone" | "carpet" | "concrete" | "garage";
export type TileSize = "12x12" | "12x24" | "24x24";
/** Which way planks or tiles run: along the room's long side, across it, or at 45°. */
export type FloorLayout = "long" | "short" | "diagonal";

export type FloorFinish = {
  material: FloorMaterial;
  /** Tile only. */
  tileSize?: TileSize;
  /** For materials laid in a direction. Defaults to "long". */
  layout?: FloorLayout;
};

/** "opening" is a doorway with no door: a cased opening or archway. */
/** A bifold's panels are hinged to each other and fold back to the jamb; wide ones are a pair. */
/** A garage door is an overhead sectional door: it rolls up on tracks to lie under the ceiling. */
export type DoorStyle = "single" | "double" | "french" | "slider" | "pocket" | "bifold" | "garage" | "opening";

/**
 * How a window opens. Only casements swing (outward, hinged at a side), so only they draw a
 * swing. A bay projects outward from the wall on three faces instead of opening; it reuses
 * `swing` for which side it projects to, the same field a casement uses for its swing side.
 */
export type WindowStyle = "double-hung" | "sliding" | "casement" | "fixed" | "bay";

/** A door or window cut into a wall. */
export type Opening = {
  id: string;
  wallId: string;
  kind: "door" | "window";
  /** Distance in feet from the wall's start node to the CENTER of the opening. */
  offset: number;
  /** Opening width in feet. */
  width: number;
  /**
   * Doors and casement windows. Which side of the wall it swings into: 1 for the wall's +normal
   * side (normal = (-dy, dx) along start -> end), -1 for the other. Defaults to 1.
   */
  swing?: 1 | -1;
  /**
   * Doors and casement windows. Whether the hinge is at the end of the opening nearer the wall's
   * end node. For pocket doors, which side the pocket is on.
   */
  hingeAtEnd?: boolean;
  /** Doors only. Defaults to "single". */
  style?: DoorStyle;
  /** Windows only. Defaults to "double-hung". */
  windowStyle?: WindowStyle;
  /**
   * Fixed and double-hung windows. How many units are joined side by side in the opening
   * (mulled), splitting its width equally, with a mullion at each joint. Defaults to 1.
   */
  units?: number;
  /** Windows (not bays): a built-in seat under it, in the reveal of a deep wall and out into the room. */
  seat?: boolean;
};

/**
 * Fixtures, appliances, kitchen islands and furniture drawn in plan: all placed the same way, a
 * box of a standard size set against a wall or out in the room.
 */
export type FixtureKind =
  | "toilet"
  | "vanity"
  | "pedestal-sink"
  | "tub"
  | "freestanding"
  | "shower"
  | "sink"
  | "farmhouse-sink"
  | "range"
  | "range-cooker"
  | "fridge"
  | "dishwasher"
  | "bar-fridge"
  | "washer"
  | "dryer"
  | "island"
  | "bed"
  | "nightstand"
  | "dresser"
  | "sofa"
  | "armchair"
  | "coffee-table"
  | "dining-table"
  | "round-table"
  | "desk"
  | "desk-l"
  | "bookshelf"
  | "grand-piano"
  | "upright-piano"
  | "car"
  | "ev-charger"
  | "tree"
  | "shrub"
  | "post"
  | "steel-column"
  | "concrete-column"
  | "round-column"
  | "fireplace"
  | "corner-fireplace"
  | "inglenook"
  | "wood-stove"
  | "gas-fireplace"
  | "stair"
  | "stair-l"
  | "stair-u"
  | "stair-winder"
  | "stair-spiral";

/**
 * A fixture set on the floor: a rectangle of `width` by `depth` (feet) around `center`, turned by
 * `rotation`. Unturned (0°), its back is to the north (up the page) and it faces south: so its
 * back sits against a wall, and `rotation` says which way it faces into the room. Fixtures stand
 * on their own: they're snapped against walls when placed, but don't follow a wall that moves.
 */
export type Fixture = {
  id: string;
  kind: FixtureKind;
  center: Point;
  /** Degrees clockwise. */
  rotation: number;
  /** Feet across the back. */
  width: number;
  /** Feet from back to front. */
  depth: number;
  /** Mirrored left to right: which end a tub's drain is at, or which way a stair turns. */
  mirrored?: boolean;
  /**
   * A masonry fireplace: whether its chimney stands outside, past the wall behind it, or rises
   * inside. Unset, it's outside when that wall is an exterior one (see outsideChimney).
   */
  chimney?: "inside" | "outside";
  /** A U stair: the open well between its two flights (feet), its box that much wider. None when unset. */
  well?: number;
  /** A stair: the steps (risers) it climbs to the floor above. Unset, enough for 8' ceilings. */
  risers?: number;
  /** A stair: which sides of it, as you go up, have a railing. None when unset. */
  rails?: "left" | "right" | "both";
  /** A stair: its bottom step flares out past its sides, round-ended. */
  flare?: boolean;
};

/**
 * What's fitted along the walls: base cabinets with a countertop, wall (upper) cabinets above
 * them, or, for a closet, a rod with its shelf, open shelves, or full-height cabinets.
 */
export type CounterKind = "base" | "upper" | "rod" | "shelves" | "tall";

/**
 * A run of counter or cabinets along the walls. `points` trace its back, against the walls'
 * faces, turning where they turn; it reaches `depth` (feet) out to the +normal side of each
 * stretch (normal = (-dy, dx) along it), into the room.
 */
export type Counter = {
  id: string;
  kind: CounterKind;
  points: Point[];
  depth: number;
  /**
   * Its inside corners cut on the diagonal, as a diagonal corner cabinet (a corner sink's) is:
   * the cabinet's size along each wall, in inches (36 or 42). Square when not set.
   */
  angledCorner?: number;
};

export type Floor = {
  id: string;
  name: string;
  /** Stacking order: 0 = ground floor, 1 = second floor, -1 = basement, etc. */
  level: number;
  nodes: Record<string, WallNode>;
  walls: Wall[];
  rooms: Room[];
  openings: Opening[];
  fixtures: Fixture[];
  counters: Counter[];
  /** Patios, decks, porches, paths and planting beds, outside. (Trees and shrubs are fixtures.) */
  outdoors?: Outdoor[];
  /** A rough sketch in red pencil, to plan the floor over: just lines, nothing built. */
  sketch?: SketchStroke[];
  /** Free lettering: notes on the plan in ink, or on the sketch in red pencil. */
  notes?: Note[];
};

/** How big a note is lettered. */
export type NoteSize = "small" | "medium" | "large";

/**
 * A note lettered on the plan (in ink) or on its sketch (in red pencil, hidden and rubbed out
 * with the sketch). `at` is its top-left corner, in feet; the lettering scales with the plan.
 */
export type Note = { id: string; at: Point; text: string; size: NoteSize; sketch?: boolean };

/** One pencil stroke of a floor's sketch: the points it passes through, in feet. */
export type SketchStroke = { id: string; points: Point[] };

/**
 * What's laid out outside: a patio, deck, porch or planting bed (an outline) or a path (a line,
 * with a width).
 */
export type OutdoorKind = "patio" | "deck" | "porch" | "bed" | "path";
/** What it's paved, decked or laid with (a bed: what's spread between the plants). */
export type OutdoorMaterial = "concrete" | "pavers" | "gravel" | "boards" | "stones" | "mulch";

export type Outdoor = {
  id: string;
  kind: OutdoorKind;
  /** A patio, deck, porch or bed: its outline's corners, in order. A path: the points along its middle. */
  points: Point[];
  /**
   * A planting bed's corners that are rounded off into a flowing edge, one for each of `points`
   * (see outdoorOutline). All square when not set.
   */
  curves?: boolean[];
  material?: OutdoorMaterial;
  /** A path's width (feet). */
  width?: number;
};

/** "multiselect" drags a box to pick several things at once. */
export type Tool =
  | "select"
  | "multiselect"
  | "wall"
  | "door"
  | "window"
  | "bath"
  | "counter"
  | "appliance"
  | "fireplace"
  | "furniture"
  | "stair"
  | "patio"
  | "landscape"
  | "path"
  | "bed"
  | "garage"
  | "sketch"
  | "text";
