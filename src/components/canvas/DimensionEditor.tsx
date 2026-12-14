"use client";

import { useEffect, useRef, useState } from "react";
import type { Point } from "@/lib/types";
import { arrowStepIn, formatFeetInches, parseFeetInches } from "@/lib/units";
import { FLOATING_SURFACE } from "../ui/primitives";

/** Shortest run a dimension can be set to (feet). */
const MIN_RUN_FT = 0.25;

/**
 * A small field over a dimension, opened by clicking it: type a new length and press Enter,
 * and the plan stretches to match. Escape (or clicking away without a change) leaves it be.
 */
export default function DimensionEditor({
  anchor,
  length,
  vertical,
  onApply,
  onClose,
}: {
  /** Screen point at the middle of the dimension's lettering. */
  anchor: Point;
  length: number;
  /** The string runs up and down (the far side moved is then the bottom). */
  vertical: boolean;
  onApply: (feet: number) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(formatFeetInches(length));
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const parsed = parseFeetInches(draft);
  const invalid = parsed === null || parsed < MIN_RUN_FT;

  // Enter closes the field, which can blur it on the way out: apply only once.
  const doneRef = useRef(false);
  const finish = (apply: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (apply && !invalid && Math.abs(parsed - length) > 1e-6) onApply(parsed);
    onClose();
  };

  return (
    <div
      className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 p-1 animate-pop-in ${FLOATING_SURFACE}`}
      style={{ left: anchor.x, top: anchor.y }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          // ↑ / ↓: an inch more or less (⇧ a foot). Enter applies it, as with a typed one.
          const step = arrowStepIn(e);
          if (step !== null) {
            e.preventDefault();
            setDraft(formatFeetInches(Math.max(MIN_RUN_FT, (invalid ? length : parsed) + step / 12)));
            return;
          }
          if (e.key === "Enter") finish(true);
          if (e.key === "Escape") finish(false);
        }}
        aria-label="Dimension"
        aria-invalid={invalid}
        title={`Type a length like 12'6", 12 6 or 12.5 (↑ / ↓ an inch, ⇧ a foot), then Enter. Everything ${vertical ? "below" : "to the right of"} this run moves to fit.`}
        className={`h-8 w-28 rounded-lg px-2 text-center font-hand text-[15px] text-slate-900 outline-none ring-2 ${
          invalid ? "ring-red-200" : "ring-brand-200"
        }`}
      />
    </div>
  );
}
