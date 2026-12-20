"use client";

import { useEffect, useRef, useState } from "react";
import type { Counter, CounterKind, Point } from "@/lib/types";
import { arrowStepIn, formatFeetInches, parseFeetInches } from "@/lib/units";
import { ANGLED_CORNER_SIZES_IN, RUN_DEPTHS_IN, angledCorners, counterLength, isClosetKind } from "@/lib/counters";
import { COUNTER_DEPTH_IN, UPPER_DEPTH_IN } from "@/lib/fixtures";
import { placePanel } from "./placePanel";
import { Chip, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";
import { CounterKindIcon, TrashIcon } from "../ui/Icons";

const MENU_WIDTH = 290;
const GAP_PX = 16;

export const COUNTER_KINDS: { id: CounterKind; label: string; name: string; description: string }[] = [
  {
    id: "base",
    label: "Base",
    name: "Counter",
    description: `Base cabinets under a countertop, ${COUNTER_DEPTH_IN}" deep (24" cabinets and a 1" overhang). Set the sink, range and dishwasher into it with the Appliance tool (A).`,
  },
  {
    id: "upper",
    label: "Upper",
    name: "Upper cabinets",
    description: `Wall cabinets, ${UPPER_DEPTH_IN}" deep. They hang above the height a plan is cut at, so they're drawn dashed.`,
  },
  {
    id: "rod",
    label: "Rod",
    name: "Closet rod",
    description: `Clothes on hangers need 24" from the wall. With a rod on both sides of a walk-in, leave a 36" aisle between them.`,
  },
  {
    id: "shelves",
    label: "Shelves",
    name: "Closet shelves",
    description: `16" deep holds towels, linens and folded clothes; 12" is enough for shoes or a pantry.`,
  },
  {
    id: "tall",
    label: "Built-in",
    name: "Built-in cabinets",
    description: `Full height, floor to ceiling. 24" deep hangs clothes, 18" holds linens, 12" books. Leave 36" in front to open the doors.`,
  },
];

/** The kinds one can be switched to, and C steps through: a kitchen's, or a closet's. */
export function counterSet(kind: CounterKind): CounterKind[] {
  return COUNTER_KINDS.map((k) => k.id).filter((k) => isClosetKind(k) === isClosetKind(kind));
}

export function counterKind(kind: CounterKind) {
  return COUNTER_KINDS.find((k) => k.id === kind) ?? COUNTER_KINDS[0];
}

/** The shallowest and deepest a run can be typed (feet). */
const MIN_DEPTH_FT = 6 / 12;
const MAX_DEPTH_FT = 10;

/** Inches, to the nearest ¼", for a chip. */
const inches = (feet: number) => `${Math.round(feet * 48) / 4}"`;

/** The depth box: shows the run's depth, and takes a typed one (inches unless it says feet). */
function DepthInput({ depth, onDepth }: { depth: number; onDepth: (feet: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const read = (text: string) => {
    const plain = /^\s*\d+(\.\d+)?\s*$/.test(text);
    const feet = plain ? Number(text) / 12 : parseFeetInches(text);
    return feet !== null && feet >= MIN_DEPTH_FT && feet <= MAX_DEPTH_FT ? feet : null;
  };
  const apply = () => {
    const feet = draft !== null ? read(draft) : null;
    if (feet !== null) onDepth(feet);
    setDraft(null);
  };
  return (
    <input
      value={draft ?? inches(depth)}
      onFocus={(e) => {
        setDraft(String(Math.round(depth * 48) / 4));
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        // ↑ / ↓: an inch deeper or shallower (⇧ a foot), straight away.
        const step = arrowStepIn(e);
        if (step !== null) {
          e.preventDefault();
          const from = (draft !== null ? read(draft) : null) ?? depth;
          const next = Math.min(MAX_DEPTH_FT, Math.max(MIN_DEPTH_FT, from + step / 12));
          setDraft(String(Math.round(next * 48) / 4));
          onDepth(next);
          return;
        }
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(null);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      title="Type a depth in inches, like 50 · ↑ / ↓ an inch, ⇧ a foot"
      aria-label="Depth"
      className="h-7 w-14 rounded-lg bg-slate-100 px-2 font-hand text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-brand-200"
    />
  );
}

/** The floating panel for a selected run: its type, depth and corners, and delete. */
export default function CounterMenu({
  counter,
  anchor,
  facing,
  container,
  onKind,
  onDepth,
  onCorner,
  onDelete,
}: {
  counter: Counter;
  /** Screen position of the middle of the run's front. */
  anchor: Point;
  /** Screen direction out of the run's front there. */
  facing: Point;
  container: { width: number; height: number };
  onKind: (kind: CounterKind) => void;
  /** Feet. */
  onDepth: (depth: number) => void;
  /** A diagonal corner cabinet's size in inches, or undefined for square corners. */
  onCorner: (size: number | undefined) => void;
  onDelete: () => void;
}) {
  const depths = RUN_DEPTHS_IN[counter.kind];
  // Only a run that turns into the room has a corner to angle.
  const hasInsideCorner = !isClosetKind(counter.kind) && angledCorners({ ...counter, angledCorner: ANGLED_CORNER_SIZES_IN[0] }).length > 0;
  const info = counterKind(counter.kind);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState({ width: MENU_WIDTH, height: 160 });
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setPanelSize({ width: el.offsetWidth, height: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { left, top } = placePanel({
    anchor,
    container,
    size: panelSize,
    candidates: [
      { dir: facing, distance: GAP_PX },
      { dir: { x: -facing.y, y: facing.x }, distance: GAP_PX },
      { dir: { x: facing.y, y: -facing.x }, distance: GAP_PX },
    ],
  });

  return (
    <div
      ref={panelRef}
      className={`absolute z-20 p-3 text-slate-700 ${POPOVER_SURFACE}`}
      style={{ left, top, width: MENU_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <CounterKindIcon kind={counter.kind} size={24} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-sm font-semibold text-slate-900">{info.name}</div>
          <div className="font-hand text-sm text-slate-500">
            {formatFeetInches(counterLength(counter))} long
          </div>
        </div>
        <IconButton label={`Delete ${info.name.toLowerCase()}`} shortcut="⌫ / X" onClick={onDelete} tone="danger">
          <TrashIcon size={18} />
        </IconButton>
      </div>

      <Row label="Type">
        {COUNTER_KINDS.filter((k) => counterSet(counter.kind).includes(k.id)).map((k) => (
          <Chip key={k.id} active={counter.kind === k.id} onClick={() => onKind(k.id)} title={k.description}>
            {k.label}
          </Chip>
        ))}
      </Row>

      <Row label="Depth">
        {depths.map((d) => (
          <Chip
            key={d}
            active={Math.abs(counter.depth * 12 - d) < 0.01}
            onClick={() => onDepth(d / 12)}
            title={
              isClosetKind(counter.kind)
                ? undefined
                : counter.kind === "upper"
                ? d === 24 ? "Over a fridge" : undefined
                : d === 25 ? "Standard: 24\" cabinets and a 1\" overhang" : "Deeper, for stools on the far side or a wider work surface"
            }
          >
            {d}&quot;
          </Chip>
        ))}
        <DepthInput depth={counter.depth} onDepth={onDepth} />
      </Row>

      {hasInsideCorner && (
        <Row label="Corner">
          <Chip active={!counter.angledCorner} onClick={() => onCorner(undefined)} title="Square: the two legs meet at a right angle">
            Square
          </Chip>
          {ANGLED_CORNER_SIZES_IN.map((s) => (
            <Chip
              key={s}
              active={counter.angledCorner === s}
              onClick={() => onCorner(s)}
              title={`A diagonal corner cabinet, ${s}" along each wall: its front cut across the corner, where a corner sink goes`}
            >
              Angled {s}&quot;
            </Chip>
          ))}
        </Row>
      )}

      <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">{info.description}</p>
    </div>
  );
}
