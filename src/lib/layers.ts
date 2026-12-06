/**
 * The drawing is built up in layers, like sheets of tracing paper: each can be hidden, or
 * locked so it can't be changed by accident while you work on another.
 */
export type LayerId = "walls" | "floors" | "dimensions";

export type LayerState = { visible: boolean; locked: boolean };

export const LAYERS: { id: LayerId; label: string; description: string; canHide: boolean }[] = [
  {
    id: "walls",
    label: "Walls & openings",
    description: "The plan itself. Lock it to work on the rest without nudging a wall.",
    canHide: false,
  },
  {
    id: "floors",
    label: "Floors",
    description: "Floor finishes, drawn as a builder would hatch them.",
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
  floors: { visible: true, locked: false },
  dimensions: { visible: true, locked: false },
};
