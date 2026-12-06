"use client";

import { formatFeetInches } from "@/lib/units";
import { Chip } from "./primitives";

/**
 * The standard widths for a door or window style, as chips. One component for both picking a
 * width before placing and changing a placed one, so the two always offer and label the same
 * sizes. Labelled in inches, the way doors and windows are sold ("a 32-inch door"); hover for
 * feet and inches, as the drawing writes them.
 */
export default function WidthChips({
  options,
  value,
  onPick,
  maxIn = Infinity,
}: {
  options: number[];
  /** Current width in inches. */
  value: number;
  onPick: (inches: number) => void;
  /** Widest that fits where it is; wider ones are shown but can't be picked. */
  maxIn?: number;
}) {
  return (
    <>
      {options.map((w) => {
        const tooWide = w > maxIn;
        return (
          <Chip
            key={w}
            active={w === value}
            disabled={tooWide}
            onClick={() => onPick(w)}
            title={tooWide ? "Too wide for this wall" : formatFeetInches(w / 12)}
          >
            {w}&quot;
          </Chip>
        );
      })}
    </>
  );
}
