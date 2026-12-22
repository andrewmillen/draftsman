"use client";

import { useEffect, useState } from "react";
import type { Floor, Point } from "@/lib/types";
import type { MultiSelection } from "@/lib/store";
import { worldToScreen } from "@/lib/units";
import { swingReach } from "@/lib/catalog";
import { fixtureCorners } from "@/lib/fixtures";
import { counterOutline, isClosetKind } from "@/lib/counters";
import { wallLabel, type WallPick } from "@/lib/wallTypes";
import { CopyIcon, ScissorsIcon, TrashIcon } from "../ui/Icons";
import { FLOATING_SURFACE, POPOVER_SURFACE, Tooltip } from "../ui/primitives";
import WallMenu from "./WallMenu";

const BUTTON =
  "flex h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200";

/** Keeps the bar below the header islands. */
const MIN_TOP_PX = 68;

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The floating bar over a multi-selection: what's picked, and buttons to copy, cut or delete it
 * all. Doors and windows in a picked wall are counted, since they go with it. With walls picked,
 * a menu switches them all to another kind or material at once.
 */
export default function SelectionBar({
  floor,
  selection,
  zoom,
  pan,
  onCopy,
  onCut,
  onDelete,
  onRestyle,
}: {
  floor: Floor;
  selection: MultiSelection;
  zoom: number;
  pan: Point;
  onCopy: () => void;
  onCut: () => void;
  onDelete: () => void;
  onRestyle: (pick: WallPick) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // "Copied" for a moment after copying, since nothing on the plan changes to show it.
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  // A new pick is a new thing to copy.
  const [picked, setPicked] = useState(selection);
  if (picked !== selection) {
    setPicked(selection);
    setCopied(false);
    setMenuOpen(false);
  }
  const walls = new Set(selection.walls);
  const pickedWalls = floor.walls.filter((w) => walls.has(w.id));
  const openings = floor.openings.filter((o) => selection.openings.includes(o.id) || walls.has(o.wallId));
  const fixtures = floor.fixtures.filter((f) => selection.fixtures.includes(f.id));
  const counters = floor.counters.filter((c) => selection.counters.includes(c.id));
  if (walls.size + openings.length + fixtures.length + counters.length === 0) return null;

  // Over the top middle of everything picked.
  const points: Point[] = [];
  for (const w of floor.walls) {
    if (!walls.has(w.id)) continue;
    for (const id of [w.startNodeId, w.endNodeId]) {
      const p = floor.nodes[id]?.point;
      if (p) points.push(worldToScreen(p, zoom, pan));
    }
  }
  for (const o of openings) {
    const w = floor.walls.find((x) => x.id === o.wallId);
    const a = w && floor.nodes[w.startNodeId]?.point;
    const b = w && floor.nodes[w.endNodeId]?.point;
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const center = { x: a.x + dir.x * o.offset, y: a.y + dir.y * o.offset };
    points.push(worldToScreen(center, zoom, pan));
    // Keep clear of a door's (or casement's) swing, so the bar doesn't hide what's being deleted.
    const reach = swingReach(o);
    if (reach > 0) {
      const side = o.swing ?? 1;
      points.push(worldToScreen({ x: center.x - dir.y * side * reach, y: center.y + dir.x * side * reach }, zoom, pan));
    }
  }
  for (const f of fixtures) points.push(...fixtureCorners(f).map((p) => worldToScreen(p, zoom, pan)));
  for (const c of counters) points.push(...counterOutline(c).map((p) => worldToScreen(p, zoom, pan)));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = (Math.min(...xs) + Math.max(...xs)) / 2;
  const top = Math.max(MIN_TOP_PX + 44, Math.min(...ys) - 18);

  const doors = openings.filter((o) => o.kind === "door").length;
  const windows = openings.length - doors;
  const summary = [
    walls.size > 0 && plural(walls.size, "wall"),
    doors > 0 && plural(doors, "door"),
    windows > 0 && plural(windows, "window"),
    fixtures.length > 0 && plural(fixtures.length, "fixture"),
    counters.length > 0 && plural(counters.length, counters.some((c) => isClosetKind(c.kind)) ? "built-in" : "counter"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`absolute z-20 flex -translate-x-1/2 -translate-y-full items-center gap-1 py-1 pl-3 pr-1 animate-pop-in ${FLOATING_SURFACE}`}
      style={{ left, top }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span className="whitespace-nowrap text-xs font-semibold text-slate-700">{summary}</span>
      <span className="mx-1.5 h-5 w-px bg-slate-200" />
      {pickedWalls.length > 0 && (
        <div className="relative">
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="What the walls are, and what they're built of"
            className={`${BUTTON} ${menuOpen ? "bg-slate-100 text-slate-900" : ""}`}
          >
            {new Set(pickedWalls.map(wallLabel)).size === 1 ? wallLabel(pickedWalls[0]) : "Mixed walls"}
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {menuOpen && (
            <div role="menu" className={`absolute left-0 top-full z-30 mt-2 w-[330px] p-3 text-slate-700 ${POPOVER_SURFACE}`}>
              <WallMenu
                walls={pickedWalls}
                onPick={(pick) => {
                  onRestyle(pick);
                  setMenuOpen(false);
                }}
              />
            </div>
          )}
        </div>
      )}
      <Tooltip label="Copy, to paste on any floor" shortcut="⌘C">
        <button
          onClick={() => {
            onCopy();
            setCopied(true);
          }}
          className={BUTTON}
        >
          <CopyIcon size={16} />
          {copied ? "Copied" : "Copy"}
        </button>
      </Tooltip>
      <Tooltip label="Cut, to paste on another floor" shortcut="⌘X">
        <button onClick={onCut} className={BUTTON}>
          <ScissorsIcon size={16} />
          Cut
        </button>
      </Tooltip>
      <Tooltip label="Delete" shortcut="⌫ / X">
        <button
          onClick={onDelete}
          className="flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
        >
          <TrashIcon size={16} />
          Delete
        </button>
      </Tooltip>
    </div>
  );
}
