import { buildPlan, type PersistedPlan } from "./store";
import { DEFAULT_FIXTURE_SIZES, placeFixture } from "./fixtures";
import { faceNear, traceRun, unwrapLoop, loopLength } from "./counters";
import { roomAt } from "./rooms";
import { wallEnds } from "./wallAxis";
import type { DoorStyle, FixtureKind, FloorFinish, Point, WindowStyle } from "./types";

/**
 * The plan a newcomer can start from instead of a blank sheet: a small one-floor, two-bedroom
 * house, finished enough to look around, pull about and learn the tools on. It's drawn here the
 * way a person would draw it (walls, then doors and windows, then what stands in the rooms), on
 * a store of its own, so it's built by the editor's own rules.
 *
 * North is up. Feet, measured to the middle of each wall, from the house's north-west corner.
 */
export const STARTER_NAME = "Two-bedroom house";

const W = 34; // across the front
const D = 26; // front to back
const BEDS = 12; // the bedrooms' depth: the bedroom wing's south wall
const BED1 = 13; // bedroom 1's east wall
const BED2 = 21; // bedroom 2's west wall
const BATH = 8; // the bath's south wall, with the hall below it
const KITCHEN = 20; // the wall between living room and kitchen

export function starterPlan(): PersistedPlan {
  return buildPlan((plan) => {
    const act = () => plan.getState();
    const floor = () => {
      const state = act();
      return state.floors.find((f) => f.id === state.activeFloorId)!;
    };

    /** The wall that runs through a point, and where along it the point is. */
    const wallAt = (p: Point) => {
      for (const wall of floor().walls) {
        const [a, b] = wallEnds(floor(), wall);
        if (!a || !b) continue;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        const along = (p.x - a.x) * dir.x + (p.y - a.y) * dir.y;
        const off = Math.abs((p.x - a.x) * dir.y - (p.y - a.y) * dir.x);
        if (off < 1e-6 && along > 1e-6 && along < len - 1e-6) return { wall, along, dir, normal: { x: -dir.y, y: dir.x } };
      }
      return null;
    };

    /** Walls drawn from point to point, joining whatever corners and walls they meet. */
    const walls = (...points: [number, number][]) => {
      let from: { point: Point; nodeId: string | null; wallId: string | null } | null = null;
      for (const [x, y] of points) {
        const point = { x, y };
        const node = Object.values(floor().nodes).find((n) => Math.hypot(n.point.x - x, n.point.y - y) < 1e-6);
        const to = { point, nodeId: node?.id ?? null, wallId: node ? null : (wallAt(point)?.wall.id ?? null) };
        if (from) {
          const placed = act().placeWall(from, to);
          from = { point, nodeId: placed?.endNodeId ?? to.nodeId, wallId: null };
        } else {
          from = to;
        }
      }
    };

    const window = (x: number, y: number, widthIn: number, windowStyle: WindowStyle = "double-hung") => {
      const at = wallAt({ x, y });
      if (at) act().addOpening({ wallId: at.wall.id, kind: "window", offset: at.along, width: widthIn / 12, windowStyle });
    };

    /** A door at a point on a wall, swinging toward `into`, hinged at the end nearer `hinge`. */
    const door = (x: number, y: number, widthIn: number, into: [number, number], hinge: [number, number], style: DoorStyle = "single") => {
      const at = wallAt({ x, y });
      if (!at) return;
      const side = (into[0] - x) * at.normal.x + (into[1] - y) * at.normal.y;
      const end = (hinge[0] - x) * at.dir.x + (hinge[1] - y) * at.dir.y;
      act().addOpening({ wallId: at.wall.id, kind: "door", offset: at.along, width: widthIn / 12, style, swing: side >= 0 ? 1 : -1, hingeAtEnd: end > 0 });
    };

    const room = (x: number, y: number, name: string, finish?: FloorFinish) => {
      const found = roomAt(floor(), { x, y });
      if (!found) return;
      act().renameRoom(found.id, name);
      if (finish) act().setRoomFloor(found.id, finish);
    };

    /** Something set down with its middle wanted at a point: by a wall, it backs onto it and tucks in, as when placed by hand. */
    const put = (kind: FixtureKind, x: number, y: number, rotation = 0) => {
      const size = DEFAULT_FIXTURE_SIZES[kind];
      const spec = { kind, width: size.widthIn / 12, depth: size.depthIn / 12, rotation };
      const placed = placeFixture(floor(), spec, { x, y }, { tolerance: 0.4 });
      act().addFixture({ ...spec, center: placed.center, rotation: placed.rotation, ...(placed.mirrored ? { mirrored: true } : {}) });
    };

    /** Base cabinets along a room's walls, from near one point round to near another. */
    const counter = (from: [number, number], to: [number, number]) => {
      const a = faceNear(floor(), { x: from[0], y: from[1] }, 1.5);
      const b = faceNear(floor(), { x: to[0], y: to[1] }, 1.5);
      if (!a || !b) return;
      const points = traceRun(a.loop, a.s, unwrapLoop(b.s, a.s, loopLength(a.loop)));
      act().addCounter({ kind: "base", points, depth: DEFAULT_FIXTURE_SIZES.sink.depthIn / 12 });
    };

    // The shell, then the walls inside it.
    walls([0, 0], [W, 0], [W, D], [0, D], [0, 0]);
    walls([0, BEDS], [W, BEDS]);
    walls([BED1, 0], [BED1, BEDS]);
    walls([BED2, 0], [BED2, BEDS]);
    walls([BED1, BATH], [BED2, BATH]);
    // The living room and kitchen are one open space, split by a room line.
    act().setWallPreset({ build: "line" });
    walls([KITCHEN, BEDS], [KITCHEN, D]);
    act().setWallPreset({ build: "framed" });

    const wood: FloorFinish = { material: "hardwood" };
    const tile: FloorFinish = { material: "tile", tileSize: "12x12" };
    room(6, 6, "Bedroom 1", wood);
    room(28, 6, "Bedroom 2", wood);
    room(17, 4, "Bath", tile);
    room(17, 10, "Hall", wood);
    room(10, 19, "Living room", wood);
    room(27, 19, "Kitchen", tile);

    // Doors: the front door, a back door from the kitchen, and one to each room off the hall.
    door(3.5, D, 36, [3.5, D - 1], [0, D]);
    door(31, D, 32, [31, D - 1], [W, D]);
    door(BED1, 10, 30, [BED1 - 1, 10], [BED1, BEDS]);
    door(BED2, 10, 30, [BED2 + 1, 10], [BED2, BEDS]);
    door(17, BATH, 30, [17, BATH - 1], [BED2, BATH]);
    // And an open doorway from the hall to the living room.
    door(16.5, BEDS, 36, [16.5, BEDS + 1], [BED1, BEDS], "opening");

    window(6.5, 0, 48);
    window(27.5, 0, 48);
    window(17, 0, 24);
    window(11, D, 72, "fixed");
    window(0, 20, 48);
    window(W, 18, 48);
    window(25, D, 36);

    // Bath: the tub across the end, the toilet and the vanity facing each other.
    put("tub", 18.2, 1.5);
    put("toilet", 14.5, 5);
    put("vanity", 20, 5.4);

    // Kitchen: fridge in the corner, then cabinets along the back wall and down the window wall.
    put("fridge", 21.8, 13.6);
    counter([23.6, 12.5], [W - 0.5, 22]);
    put("range", 28, 13.3);
    put("sink", W - 1.3, 18);
    put("dishwasher", W - 1.3, 20.7);
    put("dining-table", 26, 22.5);

    // Bedrooms: a bed with its head to the outside wall, and somewhere to put things.
    put("bed", 3.6, 5.5);
    put("nightstand", 1, 1.6);
    put("nightstand", 1, 9.4);
    put("dresser", BED1 - 1.1, 4);
    put("bed", W - 3.6, 5.5);
    put("nightstand", W - 1, 1.6);
    put("desk", BED2 + 1.3, 4);

    // Living room: a sofa on the long wall and two chairs facing it. (The room's name is lettered
    // in the middle, so the middle is left clear.)
    put("sofa", 8, BEDS + 1.8);
    put("armchair", 7.6, 22.2, 180);
    put("armchair", 11.2, 22.2, 180);
  });
}
