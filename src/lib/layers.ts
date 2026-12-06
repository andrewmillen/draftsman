/**
 * The drawing is built up in layers, like sheets of tracing paper: each can be hidden, or
 * locked so it can't be changed by accident while you work on another.
 */
export type LayerId = "walls" | "fixtures" | "furniture" | "floors" | "rooms" | "dimensions";

export type LayerState = { visible: boolean; locked: boolean };

export const LAYERS: { id: LayerId; label: string; description: string; canHide: boolean }[] = [
  {
    id: "walls",
    label: "Walls & openings",
    description: "The plan itself. Lock it to work on the rest without nudging a wall.",
    canHide: false,
  },
  {
    id: "fixtures",
    label: "Fixtures",
    description: "Bath fixtures, counters and appliances. Lock them to work around them.",
    canHide: true,
  },
  {
    id: "furniture",
    label: "Furniture",
    description: "Beds, sofas, tables. Hide it for a clean plan to build from.",
    canHide: true,
  },
  {
    id: "floors",
    label: "Floors",
    description: "Floor finishes, drawn as a builder would hatch them.",
    canHide: true,
  },
  {
    id: "rooms",
    label: "Room labels",
    description: "Each room's name, size and area. Hide them for a clean sheet; lock them so a click doesn't open a room.",
    canHide: true,
  },
  {
    id: "dimensions",
    label: "Dimensions",
    description: "Strings around the outside, as a builder reads them.",
    canHide: true,
  },
];

export const DEFAULT_LAYERS: Record<LayerId, LayerState> = {
  walls: { visible: true, locked: false },
  fixtures: { visible: true, locked: false },
  furniture: { visible: true, locked: false },
  floors: { visible: true, locked: false },
  rooms: { visible: true, locked: false },
  dimensions: { visible: true, locked: false },
};
