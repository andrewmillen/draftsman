"use client";

import { useEffect, useRef, useState } from "react";
import type { Counter, CounterKind, Point } from "@/lib/types";
import { formatFeetInches } from "@/lib/units";
import { counterLength } from "@/lib/counters";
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
];

export function counterKind(kind: CounterKind) {
  return COUNTER_KINDS.find((k) => k.id === kind) ?? COUNTER_KINDS[0];
}

/** The floating panel for a selected counter run: base or upper, and delete. */
export default function CounterMenu({
  counter,
  anchor,
  facing,
  container,
  onKind,
  onDelete,
}: {
  counter: Counter;
  /** Screen position of the middle of the run's front. */
  anchor: Point;
  /** Screen direction out of the run's front there. */
  facing: Point;
  container: { width: number; height: number };
  onKind: (kind: CounterKind) => void;
  onDelete: () => void;
}) {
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
        {COUNTER_KINDS.map((k) => (
          <Chip key={k.id} active={counter.kind === k.id} onClick={() => onKind(k.id)} title={k.description}>
            {k.label}
          </Chip>
        ))}
      </Row>

      <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">{info.description}</p>
    </div>
  );
}
