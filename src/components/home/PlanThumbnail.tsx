"use client";

import { useId } from "react";
import type { Floor, Point } from "@/lib/types";
import type { PersistedPlan } from "@/lib/store";
import { LETTER_SPACING_EM, PALETTES } from "@/lib/drafting";

// Thumbnails are part of the app's chrome, so they stay ink on paper whatever the sheet style.
const { INK, PAPER } = PALETTES.paper;
import { polygonLabelPoint } from "@/lib/geometry";
import { roomPolygon } from "@/lib/rooms";
import { fixtureOutline } from "@/lib/fixtures";
import { counterOutline, standsOnFloor } from "@/lib/counters";

/** Feet between grid lines in a preview. */
const GRID_FT = 4;

/** The floor a preview shows: the ground floor if it has walls, else the lowest one that does. */
function previewFloor(plan: PersistedPlan): Floor | null {
  const drawn = plan.floors.filter((f) => f.walls.length > 0).sort((a, b) => Math.abs(a.level) - Math.abs(b.level));
  return drawn[0] ?? null;
}

/**
 * A small drawing of a plan for the home page: walls in solid ink, door swings and windows in
 * fine line, and room names lettered by hand, on gridded paper.
 */
export default function PlanThumbnail({
  plan,
  className = "",
  bare = false,
}: {
  plan: PersistedPlan | null;
  className?: string;
  /** With no plan, just the gridded paper, unlettered. */
  bare?: boolean;
}) {
  const gridId = useId();
  const floor = plan ? previewFloor(plan) : null;

  if (!floor) {
    return (
      <svg className={className} viewBox="0 0 40 30" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <Grid id={gridId} x={0} y={0} w={40} h={30} />
        {!bare && (
          <text x={20} y={16} textAnchor="middle" fontSize={2.4} fill="#a8a59e" style={{ fontFamily: "var(--font-lettering)", letterSpacing: `${LETTER_SPACING_EM}em` }}>
            EMPTY
          </text>
        )}
      </svg>
    );
  }

  const pt = (id: string): Point | undefined => floor.nodes[id]?.point;
  const walls = floor.walls.flatMap((w) => {
    const a = pt(w.startNodeId);
    const b = pt(w.endNodeId);
    return a && b ? [{ wall: w, a, b }] : [];
  });
  const xs = walls.flatMap(({ a, b }) => [a.x, b.x]);
  const ys = walls.flatMap(({ a, b }) => [a.y, b.y]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - x0);
  const h = Math.max(1, Math.max(...ys) - y0);
  // Frame it at the card's 4:3 with a margin all round.
  const pad = Math.max(w, h) * 0.14;
  let vw = w + pad * 2;
  let vh = h + pad * 2;
  if (vw / vh > 4 / 3) vh = (vw * 3) / 4;
  else vw = (vh * 4) / 3;
  const vx = x0 + w / 2 - vw / 2;
  const vy = y0 + h / 2 - vh / 2;
  const fine = Math.max(vw, vh) / 320;
  const lettering = Math.min(Math.max(vw / 34, 0.9), 2.2);

  const byWall = new Map(walls.map((x) => [x.wall.id, x]));
  const centerLines = walls.map(({ a, b }) => [a, b] as [Point, Point]);

  return (
    <svg className={className} viewBox={`${vx} ${vy} ${vw} ${vh}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Grid id={gridId} x={vx} y={vy} w={vw} h={vh} />

      {walls.map(({ wall, a, b }) => (
        <line
          key={wall.id}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={INK}
          strokeWidth={wall.thickness}
          strokeLinecap="square"
        />
      ))}

      {floor.openings.map((o) => {
        const host = byWall.get(o.wallId);
        if (!host) return null;
        const { a, b, wall } = host;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        const c = { x: a.x + u.x * o.offset, y: a.y + u.y * o.offset };
        const half = o.width / 2;
        const p = { x: c.x - u.x * half, y: c.y - u.y * half };
        const q = { x: c.x + u.x * half, y: c.y + u.y * half };
        return (
          <g key={o.id}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={PAPER} strokeWidth={wall.thickness + fine * 2} />
            {o.kind === "window" ? (
              <>
                <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={INK} strokeWidth={fine} />
                <Jambs p={p} q={q} u={u} t={wall.thickness} fine={fine} />
              </>
            ) : (
              <DoorSwing opening={o} p={p} q={q} u={u} fine={fine} />
            )}
          </g>
        );
      })}

      {/* Counters, then fixtures, as plain outlines: at this size, a tub or a toilet is just its footprint. */}
      {(floor.counters ?? [])
        .filter((c) => standsOnFloor(c.kind))
        .map((c) => (
          <polygon
            key={c.id}
            points={counterOutline(c).map((p) => `${p.x},${p.y}`).join(" ")}
            fill={PAPER}
            stroke={INK}
            strokeWidth={fine}
          />
        ))}
      {(floor.fixtures ?? []).map((f) => (
        <polygon
          key={f.id}
          points={fixtureOutline(f).map((p) => `${p.x},${p.y}`).join(" ")}
          fill={PAPER}
          stroke={INK}
          strokeWidth={fine}
        />
      ))}

      {floor.rooms.map((room) => {
        if (!room.name) return null;
        const points = roomPolygon(room, floor);
        if (points.length < 3) return null;
        const at = polygonLabelPoint(points, centerLines);
        return (
          <text
            key={room.id}
            x={at.x}
            y={at.y}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={lettering}
            fill={INK}
            style={{ fontFamily: "var(--font-lettering)", letterSpacing: `${LETTER_SPACING_EM}em` }}
          >
            {room.name.toUpperCase()}
          </text>
        );
      })}
    </svg>
  );
}

function Grid({ id, x, y, w, h }: { id: string; x: number; y: number; w: number; h: number }) {
  return (
    <>
      <defs>
        <pattern id={id} width={GRID_FT} height={GRID_FT} patternUnits="userSpaceOnUse">
          <path d={`M ${GRID_FT} 0 L 0 0 0 ${GRID_FT}`} fill="none" stroke="#e7e4dc" strokeWidth={0.06} />
        </pattern>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill={PAPER} />
      <rect x={x} y={y} width={w} height={h} fill={`url(#${id})`} />
    </>
  );
}

function Jambs({ p, q, u, t, fine }: { p: Point; q: Point; u: Point; t: number; fine: number }) {
  const n = { x: -u.y * (t / 2), y: u.x * (t / 2) };
  return (
    <>
      {[p, q].map((j, i) => (
        <line key={i} x1={j.x - n.x} y1={j.y - n.y} x2={j.x + n.x} y2={j.y + n.y} stroke={INK} strokeWidth={fine} />
      ))}
    </>
  );
}

/** A door's leaf and swing: one leaf, or two meeting in the middle for double and French doors. */
function DoorSwing({
  opening,
  p,
  q,
  u,
  fine,
}: {
  opening: PersistedPlan["floors"][number]["openings"][number];
  p: Point;
  q: Point;
  u: Point;
  fine: number;
}) {
  const style = opening.style ?? "single";
  if (style === "opening" || style === "pocket" || style === "slider" || style === "garage") return null;
  const side = opening.swing ?? 1;
  const n = { x: -u.y * side, y: u.x * side };
  if (style === "bifold") {
    // Each leaf half folded: a V out from its jamb.
    const width = Math.hypot(q.x - p.x, q.y - p.y);
    const pair = width >= 4 - 1e-6;
    const legs: [Point, number][] = pair ? [[p, 1], [q, -1]] : opening.hingeAtEnd ? [[q, -1]] : [[p, 1]];
    const panel = (pair ? width / 2 : width) / 2;
    const [c, s] = [Math.cos((55 * Math.PI) / 180), Math.sin((55 * Math.PI) / 180)];
    return (
      <>
        {legs.map(([hinge, toward], i) => {
          const crease = { x: hinge.x + u.x * toward * panel * c + n.x * panel * s, y: hinge.y + u.y * toward * panel * c + n.y * panel * s };
          const tip = { x: hinge.x + u.x * toward * 2 * panel * c, y: hinge.y + u.y * toward * 2 * panel * c };
          return <polyline key={i} points={`${hinge.x},${hinge.y} ${crease.x},${crease.y} ${tip.x},${tip.y}`} fill="none" stroke={INK} strokeWidth={fine} />;
        })}
      </>
    );
  }
  const leaves: [Point, Point][] =
    style === "double" || style === "french"
      ? [
          [p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }],
          [q, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }],
        ]
      : opening.hingeAtEnd
        ? [[q, p]]
        : [[p, q]];
  return (
    <>
      {leaves.map(([hinge, far], i) => {
        const r = Math.hypot(far.x - hinge.x, far.y - hinge.y);
        const open = { x: hinge.x + n.x * r, y: hinge.y + n.y * r };
        const toFar = { x: (far.x - hinge.x) / r, y: (far.y - hinge.y) / r };
        const sweep = n.x * toFar.y - n.y * toFar.x > 0 ? 1 : 0;
        return (
          <g key={i} fill="none" stroke={INK} strokeWidth={fine}>
            <line x1={hinge.x} y1={hinge.y} x2={open.x} y2={open.y} />
            <path d={`M ${open.x} ${open.y} A ${r} ${r} 0 0 ${sweep} ${far.x} ${far.y}`} strokeDasharray={`${fine * 3} ${fine * 2}`} />
          </g>
        );
      })}
    </>
  );
}
