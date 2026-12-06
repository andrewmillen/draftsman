"use client";

import { FitIcon, MinusIcon, PlusIcon } from "../ui/Icons";
import { FLOATING_SURFACE, IconButton, Tooltip } from "../ui/primitives";

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
const MOD = IS_MAC ? "⌘" : "Ctrl+";

/** Zoom out / in, the current zoom (click for 100%), and fit the plan to the window. */
export default function ZoomControls({
  zoom,
  onZoomBy,
  onReset,
  onFit,
}: {
  zoom: number;
  onZoomBy: (factor: number) => void;
  onReset: () => void;
  onFit: () => void;
}) {
  return (
    <div className={`absolute bottom-4 right-4 z-20 flex items-center gap-0.5 p-1 ${FLOATING_SURFACE}`}>
      <IconButton label="Zoom out" shortcut={`${MOD}−`} onClick={() => onZoomBy(1 / 1.25)} disabled={zoom <= 0.25} tooltipSide="top">
        <MinusIcon size={18} />
      </IconButton>
      <Tooltip label="Zoom to 100%" shortcut={`${MOD}0`} side="top">
        <button
          onClick={onReset}
          className="h-9 w-14 rounded-xl text-xs font-semibold tabular-nums text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
        >
          {Math.round(zoom * 100)}%
        </button>
      </Tooltip>
      <IconButton label="Zoom in" shortcut={`${MOD}+`} onClick={() => onZoomBy(1.25)} disabled={zoom >= 4} tooltipSide="top">
        <PlusIcon size={18} />
      </IconButton>
      <span className="mx-0.5 h-5 w-px bg-slate-200" />
      <IconButton label="Fit plan to window" shortcut="⇧1" onClick={onFit} tooltipSide="top">
        <FitIcon size={18} />
      </IconButton>
    </div>
  );
}
