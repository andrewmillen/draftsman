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

export type FloorMaterial = "hardwood" | "vinyl" | "tile" | "herringbone" | "carpet" | "concrete";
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
export type DoorStyle = "single" | "double" | "french" | "pocket" | "opening";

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
};

/** "multiselect" drags a box to pick several things at once. */
export type Tool = "select" | "multiselect" | "wall" | "door" | "window";
