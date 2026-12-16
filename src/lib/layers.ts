/**
 * The drawing is built up in layers, like sheets of tracing paper: each can be hidden, or
 * locked so it can't be changed by accident while you work on another.
 */
export type LayerId = "walls" | "fixtures" | "furniture" | "entourage" | "outdoors" | "floors" | "rooms" | "dimensions" | "text" | "sketch";

export type LayerState = { visible: boolean; locked: boolean };

export const LAYERS: { id: LayerId; label: string; canHide: boolean }[] = [
  {
    id: "walls",
    label: "Walls & openings",
    canHide: false,
  },
  {
    id: "fixtures",
    label: "Fixtures",
    canHide: true,
  },
  {
    id: "furniture",
    label: "Furniture",
    canHide: true,
  },
  {
    id: "entourage",
    label: "Entourage",
    canHide: true,
  },
  {
    id: "outdoors",
    label: "Outdoors",
    canHide: true,
  },
  {
    id: "floors",
    label: "Floors",
    canHide: true,
  },
  {
    id: "rooms",
    label: "Room labels",
    canHide: true,
  },
  {
    id: "dimensions",
    label: "Dimensions",
    canHide: true,
  },
  {
    id: "text",
    label: "Text",
    canHide: true,
  },
  {
    id: "sketch",
    label: "Sketch",
    canHide: true,
  },
];

export const DEFAULT_LAYERS: Record<LayerId, LayerState> = {
  walls: { visible: true, locked: false },
  fixtures: { visible: true, locked: false },
  furniture: { visible: true, locked: false },
  entourage: { visible: true, locked: false },
  outdoors: { visible: true, locked: false },
  floors: { visible: true, locked: false },
  rooms: { visible: true, locked: false },
  dimensions: { visible: true, locked: false },
  text: { visible: true, locked: false },
  sketch: { visible: true, locked: false },
};
