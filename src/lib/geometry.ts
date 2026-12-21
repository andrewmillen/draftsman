import { alignPoint, type AlignGuide } from "./alignment";
import type { Floor, Point, Wall, WallNode } from "./types";

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Snaps a point to the nearest grid intersection at the given spacing (feet). */
export function snapToGrid(point: Point, gridSize: number): Point {
  return {
    x: Math.round(point.x / gridSize) * gridSize,
    y: Math.round(point.y / gridSize) * gridSize,
  };
}

/** Returns the nearest existing node within `tolerance` feet, if any. */
export function findNearbyNode(
  point: Point,
  nodes: WallNode[],
  tolerance: number,
  excludeNodeId?: string
): WallNode | null {
  let closest: WallNode | null = null;
  let closestDist = tolerance;

  for (const node of nodes) {
    if (node.id === excludeNodeId) continue;
    const d = distance(point, node.point);
    if (d < closestDist) {
      closestDist = d;
      closest = node;
    }
  }

  return closest;
}

/** Constrains `raw` to the nearest 15deg increment around `origin`, preserving distance. */
export function snapAngle(origin: Point, raw: Point, incrementDeg = 15): Point {
  const dx = raw.x - origin.x;
  const dy = raw.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return raw;

  const angle = Math.atan2(dy, dx);
  const incrementRad = (incrementDeg * Math.PI) / 180;
  const snappedAngle = Math.round(angle / incrementRad) * incrementRad;

  return {
    x: origin.x + Math.cos(snappedAngle) * dist,
    y: origin.y + Math.sin(snappedAngle) * dist,
  };
}

/**
 * Where a click lands once snapping is applied. `nodeId` means it lands on an existing corner;
 * `wallId` means it lands partway along a wall, which will be split there to form a junction.
 */
export type SnapTarget = {
  point: Point;
  nodeId: string | null;
  wallId: string | null;
  /** Smart guides to draw: the corners this point lines up with. */
  guides?: AlignGuide[];
};

/**
 * Resolves a raw cursor position to a drafting point, in priority order:
 * 1. an existing corner within `tolerance`,
 * 2. a point on an existing wall's centerline within `tolerance` (a T-junction). When drawing
 *    from `origin`, the angle-snapped ray is intersected with the wall, so a square partition
 *    meets it exactly,
 * 3. the angle-snapped, grid-snapped free point, lined up with other corners where one is near
 *    (smart guides; see alignment.ts).
 * Corners and junctions also line up with `anchors`: where a wall sits flush beside a stair.
 */
export function resolveSnap(
  raw: Point,
  floor: Floor,
  opts: {
    origin?: SnapTarget | null;
    tolerance: number;
    gridEnabled: boolean;
    gridSize: number;
    /** Shift held: lock the segment to a multiple of 45° (square, or on the diagonal). */
    orthogonal?: boolean;
    /** Points to line up with besides corners: where a wall sits flush beside a stair (see flushAnchors). */
    anchors?: Point[];
  }
): SnapTarget {
  const { origin, tolerance, gridEnabled, gridSize } = opts;
  if (origin && opts.orthogonal) return resolveOrthogonalSnap(raw, floor, origin, opts);

  const node = findNearbyNode(raw, Object.values(floor.nodes), tolerance, origin?.nodeId ?? undefined);
  if (node) return { point: node.point, nodeId: node.id, wallId: null };

  const angled = origin ? snapAngle(origin.point, raw) : raw;
  // The grid sets how long a wall is, never its angle: from a corner off the grid (one set flush
  // beside a stair, say), a grid point off the snapped line would leave the wall a hair askew.
  const gridded = gridEnabled ? snapToGrid(angled, gridSize) : angled;
  const snapped = origin && gridEnabled ? onRay(origin.point, angled, gridded) : gridded;

  let best: { point: Point; wallId: string; dist: number } | null = null;
  for (const wall of floor.walls) {
    // Never snap onto a wall the current segment starts from: that would just double it back.
    if (origin?.nodeId && (wall.startNodeId === origin.nodeId || wall.endNodeId === origin.nodeId)) continue;
    if (origin?.wallId === wall.id) continue;
    const start = floor.nodes[wall.startNodeId]?.point;
    const end = floor.nodes[wall.endNodeId]?.point;
    if (!start || !end) continue;
    const len = distance(start, end);
    const along = projectOntoSegment(raw, start, end);
    if (along <= tolerance || along >= len - tolerance) continue; // near a corner: handled above
    // A wall can't meet another in the middle of a door or window.
    const inOpening = (offset: number) =>
      floor.openings.some((o) => o.wallId === wall.id && Math.abs(offset - o.offset) < o.width / 2 + wall.thickness / 2);
    if (inOpening(along)) continue;
    const onWall = pointAlongSegment(start, end, along);
    const dist = distance(raw, onWall);
    if (dist > Math.max(tolerance, wall.thickness / 2) || (best && dist >= best.dist)) continue;

    // Prefer where the snapped ray from the origin crosses the wall, then where the grid-snapped
    // point projects onto it, so the junction lands on a clean measurement.
    let point = pointAlongSegment(start, end, projectOntoSegment(snapped, start, end));
    if (origin) {
      const hit = lineIntersection(origin.point, angled, start, end);
      if (hit && distance(hit, raw) <= Math.max(tolerance, wall.thickness)) {
        const hitAlong = projectOntoSegment(hit, start, end);
        if (hitAlong > tolerance && hitAlong < len - tolerance && !inOpening(hitAlong)) point = hit;
      }
    }
    if (inOpening(projectOntoSegment(point, start, end))) continue;
    // Starting a wall off this one, beside a stair: slide along to where it'll sit flush.
    if (!origin) {
      const flush = slideToAnchor(point, start, end, opts.anchors, tolerance);
      if (flush && !inOpening(projectOntoSegment(flush, start, end))) point = flush;
    }
    best = { point, wallId: wall.id, dist };
  }
  const exclude = origin?.nodeId ? new Set([origin.nodeId]) : undefined;
  if (best) {
    const { guides } = alignPoint(best.point, floor, { tolerance: 0, exclude, extra: opts.anchors });
    return { point: best.point, nodeId: null, wallId: best.wallId, guides };
  }

  const aligned = alignPoint(snapped, floor, {
    tolerance,
    exclude,
    ray: origin ? { origin: origin.point, through: angled } : undefined,
    extra: opts.anchors,
  });
  return { point: aligned.point, nodeId: null, wallId: null, guides: aligned.guides };
}

/** `p` moved square onto the line from `origin` through `through`. */
function onRay(origin: Point, through: Point, p: Point): Point {
  const d = { x: through.x - origin.x, y: through.y - origin.y };
  const len2 = d.x * d.x + d.y * d.y;
  if (len2 < 1e-12) return p;
  const t = ((p.x - origin.x) * d.x + (p.y - origin.y) * d.y) / len2;
  return { x: origin.x + d.x * t, y: origin.y + d.y * t };
}

/**
 * The point on the wall from `start` to `end` square across from the anchor nearest `point`
 * (within `tolerance`), lying within the wall: where a wall meeting it would sit flush with a stair.
 */
export function slideToAnchor(point: Point, start: Point, end: Point, anchors: Point[] | undefined, tolerance: number): Point | null {
  if (!anchors?.length) return null;
  const len = distance(start, end);
  let best: { p: Point; d: number } | null = null;
  for (const a of anchors) {
    const along = projectOntoSegment(a, start, end);
    if (along <= tolerance || along >= len - tolerance) continue;
    const p = pointAlongSegment(start, end, along);
    const d = distance(p, point);
    if (d < tolerance && (!best || d < best.d)) best = { p, d };
  }
  return best?.p ?? null;
}

/**
 * Locks `raw` to the horizontal or vertical line through `origin`, whichever it's nearer, and
 * grid-snaps only the free coordinate so the lock is never broken by rounding.
 */
export function constrainToAxis(origin: Point, raw: Point, gridSize?: number): Point {
  const snap = (v: number) => (gridSize ? Math.round(v / gridSize) * gridSize : v);
  return Math.abs(raw.x - origin.x) >= Math.abs(raw.y - origin.y)
    ? { x: snap(raw.x), y: origin.y }
    : { x: origin.x, y: snap(raw.y) };
}

/** The direction (a unit vector) from `origin` toward `raw`, turned to the nearest 45°. */
export function lockedDirection(origin: Point, raw: Point): Point {
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(raw.y - origin.y, raw.x - origin.x) / step) * step;
  const d = { x: Math.cos(angle), y: Math.sin(angle) };
  // Exactly on the axes, not a hair off them.
  return { x: Math.abs(d.x) < 1e-9 ? 0 : Math.round(d.x * 1e12) / 1e12, y: Math.abs(d.y) < 1e-9 ? 0 : Math.round(d.y * 1e12) / 1e12 };
}

/**
 * Locks `raw` to the nearest line through `origin` at a multiple of 45°: square (as
 * constrainToAxis) or on the diagonal. Along a diagonal the grid rounds how far it runs across
 * and down alike, so from a corner on the grid it ends on the grid.
 */
export function constrainToAngle(origin: Point, raw: Point, gridSize?: number): Point {
  const dir = lockedDirection(origin, raw);
  if (dir.x === 0 || dir.y === 0) return constrainToAxis(origin, raw, gridSize);
  const snap = (v: number) => (gridSize ? Math.round(v / gridSize) * gridSize : v);
  // How far across (and so down) it runs: the projection onto the diagonal, over √2.
  const along = (raw.x - origin.x) * dir.x + (raw.y - origin.y) * dir.y;
  const leg = Math.max(0, snap(along * Math.SQRT1_2));
  return { x: origin.x + Math.sign(dir.x) * leg, y: origin.y + Math.sign(dir.y) * leg };
}

/** Whether `p` lies on the line through `origin` running along `dir`. */
export function onLine(p: Point, origin: Point, dir: Point): boolean {
  return Math.abs((p.x - origin.x) * dir.y - (p.y - origin.y) * dir.x) < 1e-6;
}

/**
 * Snapping with the segment locked to a multiple of 45° (square, or on the diagonal). Corners
 * and wall junctions still snap, but only where they lie on the locked line, so holding Shift
 * always yields a wall at one of those angles.
 */
function resolveOrthogonalSnap(
  raw: Point,
  floor: Floor,
  origin: SnapTarget,
  opts: { tolerance: number; gridEnabled: boolean; gridSize: number; anchors?: Point[] }
): SnapTarget {
  const { tolerance } = opts;
  const locked = constrainToAngle(origin.point, raw, opts.gridEnabled ? opts.gridSize : undefined);
  const dir = lockedDirection(origin.point, raw);
  const onAxis = (p: Point) => onLine(p, origin.point, dir);

  for (const node of Object.values(floor.nodes)) {
    if (node.id === origin.nodeId) continue;
    if (onAxis(node.point) && distance(node.point, locked) < tolerance) {
      return { point: node.point, nodeId: node.id, wallId: null };
    }
  }

  const axisPoint = { x: origin.point.x + dir.x, y: origin.point.y + dir.y };
  let best: { point: Point; wallId: string; dist: number } | null = null;
  for (const wall of floor.walls) {
    if (origin.nodeId && (wall.startNodeId === origin.nodeId || wall.endNodeId === origin.nodeId)) continue;
    if (origin.wallId === wall.id) continue;
    const start = floor.nodes[wall.startNodeId]?.point;
    const end = floor.nodes[wall.endNodeId]?.point;
    if (!start || !end) continue;
    const hit = lineIntersection(origin.point, axisPoint, start, end);
    if (!hit) continue;
    const len = distance(start, end);
    const along = projectOntoSegment(hit, start, end);
    if (along <= tolerance || along >= len - tolerance) continue;
    if (distance(pointAlongSegment(start, end, along), hit) > 1e-6) continue; // beyond the wall's ends
    const inOpening = floor.openings.some(
      (o) => o.wallId === wall.id && Math.abs(along - o.offset) < o.width / 2 + wall.thickness / 2
    );
    if (inOpening) continue;
    const dist = distance(hit, locked);
    if (dist > Math.max(tolerance, wall.thickness / 2) || (best && dist >= best.dist)) continue;
    best = { point: hit, wallId: wall.id, dist };
  }
  const exclude = origin.nodeId ? new Set([origin.nodeId]) : undefined;
  if (best) {
    const { guides } = alignPoint(best.point, floor, { tolerance: 0, exclude, extra: opts.anchors });
    return { point: best.point, nodeId: null, wallId: best.wallId, guides };
  }

  const aligned = alignPoint(locked, floor, { tolerance, exclude, ray: { origin: origin.point, through: axisPoint }, extra: opts.anchors });
  return { point: aligned.point, nodeId: null, wallId: null, guides: aligned.guides };
}

/** Intersection of the infinite lines through a1-a2 and b1-b2, or null if parallel. */
export function lineIntersection(a1: Point, a2: Point, b1: Point, b2: Point): Point | null {
  const d1 = { x: a2.x - a1.x, y: a2.y - a1.y };
  const d2 = { x: b2.x - b1.x, y: b2.y - b1.y };
  const cross = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(cross) < 1e-9) return null;
  const t = ((b1.x - a1.x) * d2.y - (b1.y - a1.y) * d2.x) / cross;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

/** Even-odd point-in-polygon test. */
/**
 * Whether two convex polygons overlap (separating axis test). Only touching, along an edge or
 * at a corner, isn't overlapping.
 */
export function convexOverlap(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const axis = { x: -(q.y - p.y), y: q.x - p.x };
      const proj = (pts: Point[]) => pts.map((pt) => pt.x * axis.x + pt.y * axis.y);
      const pa = proj(a);
      const pb = proj(b);
      if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
    }
  }
  return true;
}

export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export type GraphPath = { nodeIds: string[]; wallIds: string[] };

/**
 * BFS shortest path (by edge count) between two nodes through the existing wall
 * graph. Used to detect when a newly-placed wall closes a loop: if the wall's two
 * endpoints were already connected some other way, that path plus the new wall is
 * a room boundary. Shortest-by-edge-count is a good proxy for "the immediate small
 * loop" rather than some larger outer loop, which is what we want for a room.
 */
export function findShortestPath(startNodeId: string, endNodeId: string, walls: Wall[]): GraphPath | null {
  if (startNodeId === endNodeId) return null;

  const adjacency = new Map<string, { neighborId: string; wallId: string }[]>();
  for (const wall of walls) {
    if (!adjacency.has(wall.startNodeId)) adjacency.set(wall.startNodeId, []);
    if (!adjacency.has(wall.endNodeId)) adjacency.set(wall.endNodeId, []);
    adjacency.get(wall.startNodeId)!.push({ neighborId: wall.endNodeId, wallId: wall.id });
    adjacency.get(wall.endNodeId)!.push({ neighborId: wall.startNodeId, wallId: wall.id });
  }

  const visited = new Set<string>([startNodeId]);
  const queue: string[] = [startNodeId];
  const cameFrom = new Map<string, { nodeId: string; wallId: string }>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === endNodeId) break;
    for (const { neighborId, wallId } of adjacency.get(current) ?? []) {
      if (visited.has(neighborId)) continue;
      visited.add(neighborId);
      cameFrom.set(neighborId, { nodeId: current, wallId });
      queue.push(neighborId);
    }
  }

  if (!visited.has(endNodeId)) return null;

  const nodeIds: string[] = [endNodeId];
  const wallIds: string[] = [];
  let cursor = endNodeId;
  while (cursor !== startNodeId) {
    const step = cameFrom.get(cursor);
    if (!step) return null;
    wallIds.unshift(step.wallId);
    nodeIds.unshift(step.nodeId);
    cursor = step.nodeId;
  }

  return { nodeIds, wallIds };
}

/** The four corners of a wall's rectangular footprint, centered on its centerline. */
export function wallPolygon(start: Point, end: Point, thickness: number): Point[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (thickness / 2);
  const ny = (dx / len) * (thickness / 2);

  return [
    { x: start.x + nx, y: start.y + ny },
    { x: end.x + nx, y: end.y + ny },
    { x: end.x - nx, y: end.y - ny },
    { x: start.x - nx, y: start.y - ny },
  ];
}

/** Returns the distance along `start`->`end` (clamped to the segment) of the point closest to `point`. */
export function projectOntoSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy || 1;
  const t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq;
  const clampedT = Math.max(0, Math.min(1, t));
  return clampedT * Math.sqrt(lengthSq);
}

/** A point at `distance` feet along `start`->`end`. */
export function pointAlongSegment(start: Point, end: Point, distance: number): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: start.x + (dx / len) * distance, y: start.y + (dy / len) * distance };
}

/**
 * Splits a wall's centerline into the segments that remain once its openings
 * (doors/windows) are cut out, so the wall body can be rendered with gaps.
 */
export function wallSegmentsWithOpenings(
  start: Point,
  end: Point,
  openings: { offset: number; width: number }[]
): { start: Point; end: Point }[] {
  const length = distance(start, end);
  const sorted = [...openings].sort((a, b) => a.offset - b.offset);

  const segments: { start: Point; end: Point }[] = [];
  let cursor = 0;

  for (const opening of sorted) {
    const gapStart = Math.max(0, opening.offset - opening.width / 2);
    const gapEnd = Math.min(length, opening.offset + opening.width / 2);
    if (gapStart > cursor) {
      segments.push({
        start: pointAlongSegment(start, end, cursor),
        end: pointAlongSegment(start, end, gapStart),
      });
    }
    cursor = Math.max(cursor, gapEnd);
  }

  if (cursor < length) {
    segments.push({ start: pointAlongSegment(start, end, cursor), end });
  }

  return segments;
}

/** Shoelace formula. `points` should be in consistent (e.g. real-world feet) units. */
export function polygonArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Feet off a straight line that a corner can be and still count as lying along it. */
const COLLINEAR_FT = 0.02;

/**
 * The polygon without the corners that just sit along a straight side. A room's outline has
 * one wherever another wall tees into its wall; they don't change its shape.
 */
export function simplifyPolygon(points: Point[]): Point[] {
  let out = points;
  for (let changed = true; changed && out.length > 3; ) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const c = out[(i + 1) % out.length];
      const len = distance(a, c);
      const off = len > 0 ? Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / len : distance(a, b);
      const between = (b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y) >= 0 && (b.x - c.x) * (a.x - c.x) + (b.y - c.y) * (a.y - c.y) >= 0;
      if (off < COLLINEAR_FT && between) {
        out = [...out.slice(0, i), ...out.slice(i + 1)];
        changed = true;
        break;
      }
    }
  }
  return out;
}

/** The center of a polygon's area (not the average of its corners, which extra corners pull off). */
export function polygonCentroid(points: Point[]): Point {
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    twiceArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(twiceArea) < 1e-9) {
    const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
    return { x: sum.x / points.length, y: sum.y / points.length };
  }
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

function isConvex(points: Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const c = points[(i + 2) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}

/** How far `p` is from the nearest of `segments`, counting sideways distance at half weight. */
function clearance(p: Point, segments: [Point, Point][]): number {
  let best = Infinity;
  for (const [a, b] of segments) {
    const q = pointAlongSegment(a, b, projectOntoSegment(p, a, b));
    // Lettering is wide and short, so a spot with room to the sides beats one with room above
    // and below: sideways distance counts half.
    best = Math.min(best, Math.hypot((q.x - p.x) / 2, q.y - p.y));
  }
  return best;
}

/**
 * Where to letter a room: the middle of a simple room, or for an L or other notched shape (or
 * one with a stub partition poking into it), the spot with the most clear room around it, so
 * the lettering never lands on a wall. `walls` are the plan's wall center lines; any of them
 * may be passed, since walls outside the room are never closer than its own edges.
 */
export function polygonLabelPoint(outline: Point[], walls: [Point, Point][] = []): Point {
  const points = simplifyPolygon(outline);
  const centroid = polygonCentroid(points);
  const edges: [Point, Point][] = points.map((p, i) => [p, points[(i + 1) % points.length]]);
  const deepInside = (p: Point) => pointInPolygon(p, points) && clearance(p, edges) > 1e-3;
  const intruders = walls.filter(([a, b]) => deepInside(a) || deepInside(b));
  if (isConvex(points) && intruders.length === 0) return centroid;

  const obstacles = [...edges, ...intruders];
  // Among equally good spots, stay near the middle.
  const score = (p: Point) => clearance(p, obstacles) - 0.01 * distance(p, centroid);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let lo = { x: Math.min(...xs), y: Math.min(...ys) };
  let hi = { x: Math.max(...xs), y: Math.max(...ys) };
  let best = { point: centroid, score: pointInPolygon(centroid, points) ? score(centroid) : -Infinity };

  // Coarse grid search, then zoom in around the best cell a few times.
  const N = 16;
  for (let pass = 0; pass < 4; pass++) {
    const step = { x: (hi.x - lo.x) / N, y: (hi.y - lo.y) / N };
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const p = { x: lo.x + i * step.x, y: lo.y + j * step.y };
        if (!pointInPolygon(p, points)) continue;
        const s = score(p);
        if (s > best.score) best = { point: p, score: s };
      }
    }
    lo = { x: best.point.x - step.x * 2, y: best.point.y - step.y * 2 };
    hi = { x: best.point.x + step.x * 2, y: best.point.y + step.y * 2 };
  }
  return best.point;
}
