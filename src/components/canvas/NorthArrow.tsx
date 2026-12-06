"use client";

import { useEffect, useRef, useState } from "react";
import { usePlanStore } from "@/lib/store";
import { INK, PAPER, WASH } from "@/lib/drafting";
import { CompassIcon } from "../ui/Icons";
import { Chip, POPOVER_SURFACE, Tooltip } from "../ui/primitives";

/** The symbol's box (px). It stays the same size at any zoom, like the scale bar. */
const SIZE = 92;
const R = SIZE / 2;
const RING_R = 24;
const TIP_R = 33;
const LETTER_R = 41;
/** Pointer travel before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD_PX = 3;
/** Without Shift, the arrow settles onto the nearest 45° when it gets this close. */
const SOFT_SNAP_DEG = 4;

const COMPASS_POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const COMPASS_NAMES: Record<string, string> = {
  N: "north",
  NE: "north-east",
  E: "east",
  SE: "south-east",
  S: "south",
  SW: "south-west",
  W: "west",
  NW: "north-west",
};

/** The way the top of the page faces, given where north points (degrees clockwise from up). */
function topFaces(northAngle: number): string {
  const bearing = (360 - northAngle) % 360;
  return COMPASS_POINTS[Math.round(bearing / 45) % 8];
}

function snapAngle(deg: number, shift: boolean): number {
  if (shift) return Math.round(deg / 90) * 90;
  const nearest45 = Math.round(deg / 45) * 45;
  return Math.abs(deg - nearest45) <= SOFT_SNAP_DEG ? nearest45 : Math.round(deg);
}

/** Angle of a screen point around a center, in degrees clockwise from straight up. */
function pointerAngle(center: { x: number; y: number }, x: number, y: number): number {
  return (Math.atan2(x - center.x, -(y - center.y)) * 180) / Math.PI;
}

const QUICK_ANGLES = [
  { label: "Up", angle: 0 },
  { label: "Right", angle: 90 },
  { label: "Down", angle: 180 },
  { label: "Left", angle: 270 },
];

/**
 * A drafted north arrow. Drag it around to point at true north for your lot; click it for
 * exact angles and a word on why orientation matters. Turning it is an undoable plan change.
 */
export default function NorthArrow() {
  const northAngle = usePlanStore((s) => s.northAngle);
  const setNorthAngle = usePlanStore((s) => s.setNorthAngle);
  const toggleNorthArrow = usePlanStore((s) => s.toggleNorthArrow);

  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const press = useRef<{
    x: number;
    y: number;
    center: { x: number; y: number };
    startAngle: number;
    grabAngle: number;
    dragging: boolean;
  } | null>(null);

  // Escape mid-drag puts it back where it was.
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !press.current) return;
      setNorthAngle(press.current.startAngle);
      press.current = null;
      setDragging(false);
      usePlanStore.getState().endBatch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging, setNorthAngle]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const box = svgRef.current!.getBoundingClientRect();
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    press.current = {
      x: e.clientX,
      y: e.clientY,
      center,
      startAngle: northAngle,
      grabAngle: pointerAngle(center, e.clientX, e.clientY),
      dragging: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = press.current;
    if (!p) return;
    if (!p.dragging) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD_PX) return;
      p.dragging = true;
      setDragging(true);
      setOpen(false);
      usePlanStore.getState().beginBatch();
    }
    // Turn by how far the pointer has swung around the center, so grabbing the tail works too.
    const swung = pointerAngle(p.center, e.clientX, e.clientY) - p.grabAngle;
    setNorthAngle(snapAngle(p.startAngle + swung, e.shiftKey));
  };

  const onPointerUp = () => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    if (p.dragging) {
      setDragging(false);
      usePlanStore.getState().endBatch();
    } else {
      setOpen((o) => !o);
    }
  };

  const faces = topFaces(northAngle);
  const rad = (northAngle * Math.PI) / 180;
  const letter = { x: R + Math.sin(rad) * LETTER_R, y: R - Math.cos(rad) * LETTER_R };

  return (
    <div ref={rootRef} className="pointer-events-auto relative" onMouseDown={(e) => e.stopPropagation()}>
      <Tooltip label="Drag to point it north · Click for options" side="right" hidden={dragging || open}>
        <svg
          ref={svgRef}
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="slider"
          aria-label="North arrow"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(northAngle)}
          aria-valuetext={`North is ${Math.round(northAngle)}° clockwise from up; the top of the plan faces ${COMPASS_NAMES[faces]}`}
          tabIndex={0}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 15 : 1;
            if (e.key === "ArrowRight" || e.key === "ArrowUp") setNorthAngle(northAngle + step);
            else if (e.key === "ArrowLeft" || e.key === "ArrowDown") setNorthAngle(northAngle - step);
            else if (e.key === "Enter" || e.key === " ") setOpen((o) => !o);
            else return;
            e.preventDefault();
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
          style={{ "--wash": WASH } as React.CSSProperties}
          className={`touch-none select-none rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
            dragging ? "cursor-grabbing bg-(--wash)" : open ? "cursor-grab bg-(--wash)" : "cursor-grab hover:bg-(--wash)"
          }`}
        >
          {/* The ring, gone over twice like a compass-drawn pencil circle. */}
          <circle cx={R} cy={R} r={RING_R} fill="none" stroke={INK} strokeWidth={1.1} />
          <circle cx={R + 0.4} cy={R - 0.3} r={RING_R + 0.5} fill="none" stroke={INK} strokeWidth={0.5} opacity={0.45} />

          <g transform={`rotate(${northAngle} ${R} ${R})`} strokeLinejoin="round">
            {/* Ticks at east, south and west. */}
            {[90, 180, 270].map((a) => (
              <line
                key={a}
                x1={R}
                y1={R - RING_R - 3}
                x2={R}
                y2={R - RING_R + 4}
                stroke={INK}
                strokeWidth={1}
                strokeLinecap="round"
                transform={`rotate(${a} ${R} ${R})`}
              />
            ))}
            {/* The needle: west half inked, east half left as paper. */}
            <path
              d={`M ${R} ${R - TIP_R} L ${R + 8} ${R + 14} L ${R} ${R + 8} Z`}
              fill={PAPER}
              stroke={INK}
              strokeWidth={1.1}
            />
            <path d={`M ${R} ${R - TIP_R} L ${R - 8} ${R + 14} L ${R} ${R + 8} Z`} fill={INK} stroke={INK} strokeWidth={1.1} />
          </g>

          {/* The N stays upright wherever the arrow points. */}
          <text
            x={letter.x}
            y={letter.y}
            textAnchor="middle"
            dominantBaseline="central"
            className="font-hand"
            fontSize={15}
            fill={INK}
          >
            N
          </text>
        </svg>
      </Tooltip>

      {dragging && (
        <div className="pointer-events-none absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow-pop">
          <span className="tabular-nums">{Math.round(northAngle)}°</span>
          <span className="text-white/60"> · top faces {faces}</span>
        </div>
      )}

      {open && (
        <NorthMenu
          northAngle={northAngle}
          faces={faces}
          onAngle={setNorthAngle}
          onHide={() => {
            setOpen(false);
            toggleNorthArrow();
          }}
        />
      )}
    </div>
  );
}

function NorthMenu({
  northAngle,
  faces,
  onAngle,
  onHide,
}: {
  northAngle: number;
  faces: string;
  onAngle: (deg: number) => void;
  onHide: () => void;
}) {
  const shown = String(Math.round(northAngle));
  const [draft, setDraft] = useState(shown);
  // Follow the arrow when it's turned from elsewhere (a chip, arrow keys, undo).
  const [lastShown, setLastShown] = useState(shown);
  if (shown !== lastShown) {
    setLastShown(shown);
    setDraft(shown);
  }

  const applyDraft = () => {
    const deg = Number.parseFloat(draft.replace("°", ""));
    if (Number.isFinite(deg)) onAngle(deg);
    else setDraft(shown);
  };

  return (
    <div className={`absolute bottom-0 left-full z-30 ml-2 w-72 p-3 text-slate-700 ${POPOVER_SURFACE}`}>
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <CompassIcon size={20} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-sm font-semibold text-slate-900">North arrow</div>
          <div className="text-xs text-slate-500">Top of the plan faces {COMPASS_NAMES[faces]}</div>
        </div>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <span className="w-14 shrink-0 text-[11px] font-medium text-slate-400">Points</span>
        <div className="flex flex-wrap gap-1">
          {QUICK_ANGLES.map((q) => (
            <Chip key={q.label} active={Math.round(northAngle) === q.angle} onClick={() => onAngle(q.angle)}>
              {q.label}
            </Chip>
          ))}
        </div>
      </div>

      <div className="mb-2.5 flex items-center gap-2">
        <span className="w-14 shrink-0 text-[11px] font-medium text-slate-400">Angle</span>
        <div className="relative">
          <input
            value={draft}
            inputMode="decimal"
            aria-label="North angle in degrees, clockwise from up"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={applyDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyDraft();
              if (e.key === "Escape") setDraft(shown);
            }}
            className="h-8 w-20 rounded-lg border border-slate-200 bg-slate-50 pl-2 pr-5 text-sm tabular-nums text-slate-900 focus:border-brand-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-sm text-slate-400">°</span>
        </div>
        <span className="text-[11px] text-slate-400">clockwise from up</span>
      </div>

      <p className="border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
        Match this to your lot. In the northern hemisphere, south-facing rooms get the most sun and
        north-facing rooms get soft, even light, which is good for studios and offices. Put living
        spaces south, and garages and closets north.
      </p>

      <button
        onClick={onHide}
        className="mt-2 rounded-lg px-1 py-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        Hide north arrow
      </button>
    </div>
  );
}
