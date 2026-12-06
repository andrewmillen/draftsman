"use client";

import { useState } from "react";
import type { Point, WallType } from "@/lib/types";
import { WALL_TYPES } from "@/lib/wallTypes";
import { formatFeetInches, parseFeetInches } from "@/lib/units";
import { TrashIcon } from "../ui/Icons";
import { FLOATING_SURFACE, IconButton, Tooltip } from "../ui/primitives";

/**
 * The floating toolbar over a selected wall: its length, which you can type over to resize the
 * wall; whether it's an exterior or interior wall; and delete. Sits above the wall so it never
 * covers what you're working on.
 */
export default function WallToolbar({
  anchor,
  length,
  type,
  typeLocked,
  container,
  onLength,
  onType,
  onDelete,
}: {
  /** Screen point just above the wall's midpoint. */
  anchor: Point;
  length: number;
  type: WallType;
  /** Picked by hand rather than worked out from the rooms. */
  typeLocked: boolean;
  container: { width: number; height: number };
  onLength: (feet: number) => void;
  onType: (type: WallType | "auto") => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? formatFeetInches(length);
  const parsed = draft === null ? length : parseFeetInches(draft);
  const invalid = draft !== null && (parsed === null || parsed < 0.5);

  const apply = () => {
    if (draft !== null && parsed !== null && !invalid) onLength(parsed);
    setDraft(null);
  };

  const width = 340;
  const left = Math.min(Math.max(anchor.x - width / 2, 8), container.width - width - 8);
  const top = Math.min(Math.max(anchor.y - 48, 68), container.height - 56); // clear of the header

  return (
    <div
      className={`absolute z-20 flex items-center gap-1 p-1 animate-pop-in ${FLOATING_SURFACE}`}
      style={{ left, top, width }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl pl-2.5 pr-1 text-xs font-medium text-slate-400">
        Length
        <input
          value={shown}
          onFocus={(e) => {
            setDraft(formatFeetInches(length));
            requestAnimationFrame(() => e.target.select());
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(null);
              requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
            }
          }}
          title={`Type a length like 12'6", 12 6 or 12.5`}
          aria-invalid={invalid}
          className={`h-8 w-full min-w-0 rounded-lg px-2 font-hand text-[15px] text-slate-900 outline-none transition-colors hover:bg-slate-100 focus:bg-white focus:ring-2 ${
            invalid ? "focus:ring-red-200" : "focus:ring-brand-200"
          }`}
        />
      </label>
      <span className="h-5 w-px bg-slate-200" />
      <div className="flex shrink-0 items-center gap-0.5 rounded-xl bg-slate-100 p-0.5" role="radiogroup" aria-label="Wall type">
        {(Object.keys(WALL_TYPES) as WallType[]).map((t) => {
          const active = type === t;
          return (
            <Tooltip
              key={t}
              side="top"
              label={
                active && !typeLocked
                  ? `${WALL_TYPES[t].label}: worked out from the rooms around it`
                  : `${WALL_TYPES[t].label}: ${WALL_TYPES[t].build.split(":")[0]}`
              }
            >
              <button
                role="radio"
                aria-checked={active}
                // Clicking the active, hand-picked type hands the wall back to automatic.
                onClick={() => onType(active && typeLocked ? "auto" : t)}
                className={`h-8 rounded-[10px] px-2.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                  active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {WALL_TYPES[t].label}
              </button>
            </Tooltip>
          );
        })}
      </div>
      <span className="h-5 w-px bg-slate-200" />
      <IconButton label="Delete wall" shortcut="⌫ / X" onClick={onDelete} tone="danger" tooltipSide="top">
        <TrashIcon size={18} />
      </IconButton>
    </div>
  );
}
