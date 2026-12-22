"use client";

import { useEffect, useRef, useState } from "react";
import type { Outdoor, OutdoorMaterial, Point } from "@/lib/types";
import { formatFeetInches } from "@/lib/units";
import {
  OUTDOOR_KINDS,
  OUTDOOR_MATERIALS,
  PATH_WIDTHS_IN,
  SURFACE_KINDS,
  isCurved,
  isPatioKind,
  isSurface,
  outdoorArea,
  outdoorExtent,
  outdoorMaterial,
  outdoorWidth,
  pathLength,
  type SurfaceKind,
} from "@/lib/outdoors";
import { placePanel } from "./placePanel";
import { Chip, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";
import { OutdoorKindIcon, TrashIcon } from "../ui/Icons";

const MENU_WIDTH = 310;
const GAP_PX = 16;

/** The floating panel for a selected patio, deck, porch or path. */
export default function OutdoorMenu({
  outdoor,
  anchor,
  facing,
  container,
  onKind,
  onMaterial,
  onWidth,
  onCurved,
  onDelete,
}: {
  outdoor: Outdoor;
  /** Screen position of the middle of its side away from the house. */
  anchor: Point;
  /** Screen direction away from the house there. */
  facing: Point;
  container: { width: number; height: number };
  onKind: (kind: SurfaceKind) => void;
  onMaterial: (material: OutdoorMaterial) => void;
  /** Feet. */
  onWidth: (width: number) => void;
  /** A bed's edges: curved, or straight. */
  onCurved: (curved: boolean) => void;
  onDelete: () => void;
}) {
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
  const info = OUTDOOR_KINDS[outdoor.kind];
  const material = outdoorMaterial(outdoor);
  const surface = isSurface(outdoor.kind);
  const extent = outdoorExtent(outdoor);
  const summary = surface
    ? `${formatFeetInches(extent.width)} × ${formatFeetInches(extent.depth)}, ${Math.round(outdoorArea(outdoor))} sq ft`
    : `${formatFeetInches(pathLength(outdoor.points))} long`;

  return (
    <div
      ref={panelRef}
      className={`absolute z-20 p-3 text-slate-700 ${POPOVER_SURFACE}`}
      style={{ left, top, width: MENU_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <OutdoorKindIcon kind={outdoor.kind} size={24} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-sm font-semibold text-slate-900">{info.label}</div>
          <div className="whitespace-nowrap font-hand text-[13px] tracking-tight text-slate-500">{summary}</div>
        </div>
        <IconButton label={`Delete ${info.label.toLowerCase()}`} shortcut="⌫ / X" onClick={onDelete} tone="danger">
          <TrashIcon size={18} />
        </IconButton>
      </div>

      {isPatioKind(outdoor.kind) && (
        <Row label="Type">
          {SURFACE_KINDS.map((k) => (
            <Chip key={k} active={outdoor.kind === k} onClick={() => onKind(k)} title={OUTDOOR_KINDS[k].description}>
              {OUTDOOR_KINDS[k].label}
            </Chip>
          ))}
        </Row>
      )}

      {!surface && (
        <Row label="Width">
          {PATH_WIDTHS_IN.map((w) => (
            <Chip key={w} active={Math.abs(outdoorWidth(outdoor) * 12 - w) < 0.01} onClick={() => onWidth(w / 12)}>
              {formatFeetInches(w / 12)}
            </Chip>
          ))}
        </Row>
      )}

      {outdoor.kind === "bed" && (
        <Row label="Edges">
          <Chip active={!isCurved(outdoor)} onClick={() => onCurved(false)}>
            Straight
          </Chip>
          <Chip active={isCurved(outdoor)} onClick={() => onCurved(true)} title="Curves every corner that isn't against the house">
            Curved
          </Chip>
        </Row>
      )}

      {info.materials.length > 1 && (
        <Row label="Made of">
          {info.materials.map((m) => (
            <Chip key={m} active={m === material} onClick={() => onMaterial(m)}>
              {OUTDOOR_MATERIALS[m].label}
            </Chip>
          ))}
        </Row>
      )}

      <p className="mt-2 text-[11.5px] leading-snug text-slate-400">
        {outdoor.kind === "bed" && "Click a corner to switch just that one between square and curved. "}
        Drag a corner to reshape it, or the small knob on a side for a new corner. Double-click a corner to nudge it with the arrow keys, or X to take it out.
      </p>
    </div>
  );
}
