import { BAY_SPLAY, baySideLength } from "./catalog";

/**
 * A bay window's shape. A bay is the outside wall itself bent out from the house: three short
 * walls (two splayed at 45°, one parallel) at the main wall's thickness, each with a window set
 * in it, and a mitered post of wall at every bend.
 *
 * Coordinates are local to the opening: `u` runs along the wall from the start of the opening
 * (its width is measured along the wall's centerline), `v` runs from the wall's centerline out
 * toward the side the bay projects to.
 */
export type Local = { u: number; v: number };

/** The post of wall between neighbouring panes, measured on the inside of each bend. */
const BAY_POST_FT = 2.5 / 12;

export type BayGeometry = {
  /** The outdoor face of the bay's walls, from where it leaves the main wall to where it rejoins it. */
  outer: Local[];
  /** The room-side face, likewise. */
  inner: Local[];
  /** The window in each of the three faces, as its two jambs, each [outdoor face, room face]. */
  windows: { start: [Local, Local]; end: [Local, Local] }[];
};

/**
 * How far past each end of the opening the main wall's outdoor face is cut back where it bends
 * into the bay (and how far short of it the room face stops): the miter of a 45° bend.
 */
export function bayMiter(thickness: number): number {
  return (thickness / 2) * Math.tan(BAY_SPLAY / 2);
}

export function bayGeometry(width: number, thickness: number): BayGeometry {
  const half = thickness / 2;
  const side = baySideLength(width);
  const step = side * Math.cos(BAY_SPLAY);
  const rise = side * Math.sin(BAY_SPLAY);
  const centerline: Local[] = [
    { u: 0, v: 0 },
    { u: step, v: rise },
    { u: width - step, v: rise },
    { u: width, v: 0 },
  ];
  // The main wall either side, so the ends miter against it.
  const path = [{ u: -1, v: 0 }, ...centerline, { u: width + 1, v: 0 }];
  const dirs = path.slice(0, -1).map((a, i) => {
    const b = path[i + 1];
    const len = Math.hypot(b.u - a.u, b.v - a.v) || 1;
    return { u: (b.u - a.u) / len, v: (b.v - a.v) / len };
  });
  // Rotated +90°: the path runs along +u and bulges toward +v, so this is the outdoor side.
  const normals = dirs.map((d) => ({ u: -d.v, v: d.u }));

  // The face `d` out from the centerline at corner k, mitered between the walls meeting there.
  const face = (k: number, d: number): Local => {
    const n0 = normals[k];
    const n1 = normals[k + 1];
    const m = { u: n0.u + n1.u, v: n0.v + n1.v };
    const dot = m.u * n1.u + m.v * n1.v;
    return { u: centerline[k].u + (d * m.u) / dot, v: centerline[k].v + (d * m.v) / dot };
  };

  const post = bayMiter(thickness) + BAY_POST_FT;
  const windows = [0, 1, 2].map((i) => {
    const a = centerline[i];
    const b = centerline[i + 1];
    const d = dirs[i + 1];
    const n = normals[i + 1];
    const len = Math.hypot(b.u - a.u, b.v - a.v);
    const inset = Math.min(post, len * 0.3);
    const jamb = (x: number): [Local, Local] => [
      { u: a.u + d.u * x + n.u * half, v: a.v + d.v * x + n.v * half },
      { u: a.u + d.u * x - n.u * half, v: a.v + d.v * x - n.v * half },
    ];
    return { start: jamb(inset), end: jamb(len - inset) };
  });

  return {
    outer: centerline.map((_, k) => face(k, half)),
    inner: centerline.map((_, k) => face(k, -half)),
    windows,
  };
}

/**
 * The bay's walls as filled posts with their face lines, and the jamb lines of its windows:
 * one post where each end leaves the main wall, and one at each bend.
 */
export function bayWallParts(g: BayGeometry): {
  posts: Local[][];
  faces: [Local, Local][];
  jambs: [Local, Local][];
} {
  const posts: Local[][] = [];
  const faces: [Local, Local][] = [];
  for (let k = 0; k < 4; k++) {
    const before = k > 0 ? g.windows[k - 1].end : null;
    const after = k < 3 ? g.windows[k].start : null;
    const outer = [before?.[0], g.outer[k], after?.[0]].filter((p): p is Local => !!p);
    const inner = [before?.[1], g.inner[k], after?.[1]].filter((p): p is Local => !!p);
    posts.push([...outer, ...[...inner].reverse()]);
    for (const chain of [outer, inner]) {
      for (let i = 0; i < chain.length - 1; i++) faces.push([chain[i], chain[i + 1]]);
    }
  }
  const jambs = g.windows.flatMap((w) => [w.start, w.end]);
  return { posts, faces, jambs };
}
