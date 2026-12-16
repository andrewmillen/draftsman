import type { Floor, FloorFinish, FloorLayout, FloorMaterial, Point, TileSize } from "./types";
import { measureRoom } from "./rooms";
import { distance } from "./geometry";

type MaterialInfo = {
  label: string;
  /** Shown under the label in pickers. */
  blurb: string;
  /** A rule of thumb for choosing or laying it. */
  tip: string;
  /** Laid in a direction (planks, tile), so the layout can be turned. */
  directional: boolean;
  /** Extra to order for cuts and breakage, as a fraction of the floor area. */
  waste: (layout: FloorLayout) => number;
};

export const FLOOR_MATERIALS: Record<FloorMaterial, MaterialInfo> = {
  hardwood: {
    label: "Hardwood",
    blurb: "Oak, maple, walnut",
    tip: "Real wood that can be sanded and refinished for decades. Keep it out of bathrooms and basements, where moisture makes boards cup.",
    directional: true,
    waste: (layout) => (layout === "diagonal" ? 0.15 : 0.1),
  },
  vinyl: {
    label: "Vinyl plank",
    blurb: "LVP, waterproof",
    tip: "Waterproof and tough: a good pick for kitchens, baths, mudrooms and basements. It clicks together and floats over the subfloor, so it's an easy install.",
    directional: true,
    waste: (layout) => (layout === "diagonal" ? 0.15 : 0.1),
  },
  tile: {
    label: "Tile",
    blurb: "Porcelain or stone",
    tip: "Porcelain is the go-to for wet rooms. Bigger tiles mean fewer grout lines. Offset long 12×24 tiles by a third, not half, so their slight bow doesn't leave lips.",
    directional: true,
    waste: (layout) => (layout === "diagonal" ? 0.15 : 0.1),
  },
  herringbone: {
    label: "Herringbone",
    blurb: "Wood slats in a zigzag",
    tip: "Short slats laid in a zigzag: classic in entries and dining rooms. The zigzag points down the room, so it draws the eye along it. Takes more labor, and about 15% extra for cuts.",
    directional: true,
    waste: () => 0.15,
  },
  flagstone: {
    label: "Flagstone",
    blurb: "Stone slabs, cottage style",
    tip: "Big slabs of limestone or slate laid in courses of mixed sizes: the old cottage floor for kitchens, halls and boot rooms. Nearly indestructible, and it holds the warmth of a range or underfloor heat. Cold and hard without one.",
    directional: true,
    waste: () => 0.15,
  },
  carpet: {
    label: "Carpet",
    blurb: "Soft and quiet",
    tip: "Soft and quiet underfoot, good for bedrooms. It comes on 12' rolls, so rooms wider than 12' need a seam. Plan it away from doors and walkways.",
    directional: false,
    waste: () => 0.1,
  },
  concrete: {
    label: "Concrete",
    blurb: "Polished slab",
    tip: "A sealed or polished slab is nearly indestructible, and it soaks up winter sun and gives the heat back at night (thermal mass). Hard and cold underfoot without radiant heat.",
    directional: false,
    waste: () => 0,
  },
  garage: {
    label: "Garage slab",
    blurb: "Concrete, control joints",
    tip: "A 4\" slab, broom-finished for grip and sloped about 1/8\" per foot toward the door so rain and snowmelt run out. Saw-cut joints every 10' or so let it crack along straight lines instead of anywhere. Seal it, or coat it in epoxy, against oil and road salt.",
    directional: false,
    waste: () => 0,
  },
};

export const MATERIAL_ORDER: FloorMaterial[] = ["hardwood", "vinyl", "tile", "herringbone", "flagstone", "carpet", "concrete", "garage"];

export const TILE_SIZES: { id: TileSize; label: string; along: number; across: number; offset: number }[] = [
  { id: "12x12", label: "12×12", along: 1, across: 1, offset: 0 },
  { id: "12x24", label: "12×24", along: 2, across: 1, offset: 1 / 3 },
  { id: "24x24", label: "24×24", along: 2, across: 2, offset: 0 },
];
export const DEFAULT_TILE_SIZE: TileSize = "12x24";

export const LAYOUTS: { id: FloorLayout; label: string; title: string }[] = [
  { id: "long", label: "Long way", title: "Run along the room's longest wall. Makes the room feel longer, and is the usual choice." },
  { id: "short", label: "Across", title: "Run across the room. Can make a narrow room feel wider." },
  { id: "diagonal", label: "Diagonal", title: "Run at 45°. Lively, and hides walls that aren't quite square, but costs more in cuts." },
];

/**
 * The direction (radians, in plan coordinates) planks or tiles run in a room: along its longest
 * wall, turned for the chosen layout.
 */
export function floorDirection(points: Point[], layout: FloorLayout = "long"): number {
  let best = 0;
  let angle = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const len = distance(p, q);
    if (len > best + 1e-6) {
      best = len;
      angle = Math.atan2(q.y - p.y, q.x - p.x);
    }
  });
  return angle + (layout === "short" ? Math.PI / 2 : layout === "diagonal" ? Math.PI / 4 : 0);
}

/** Floor area to order for a room: its area plus waste for cuts, rounded up to a whole sq ft. */
export function orderQuantity(finish: FloorFinish, area: number): { area: number; waste: number; order: number } {
  const waste = FLOOR_MATERIALS[finish.material].waste(finish.layout ?? "long");
  return { area, waste, order: Math.ceil(area * (1 + waste)) };
}

/** Square feet of each floor finish on a floor, to order with. */
export function floorTotals(floor: Floor): { material: FloorMaterial; area: number; order: number }[] {
  const totals = new Map<FloorMaterial, { area: number; order: number }>();
  for (const room of floor.rooms) {
    if (!room.floor) continue;
    const { area } = measureRoom(room, floor);
    const q = orderQuantity(room.floor, area);
    const t = totals.get(room.floor.material) ?? { area: 0, order: 0 };
    totals.set(room.floor.material, { area: t.area + q.area, order: t.order + q.order });
  }
  return MATERIAL_ORDER.filter((m) => totals.has(m)).map((m) => ({ material: m, ...totals.get(m)! }));
}
