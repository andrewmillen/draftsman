"use client";

import { GRAPHITE, INK, PAPER } from "@/lib/drafting";
import { PIXELS_PER_FOOT } from "@/lib/units";

type ScaleLegendProps = {
  zoom: number;
};

const NICE_FOOT_COUNTS = [1, 2, 3, 5, 10, 20, 25, 50, 100, 200, 500];
/** Longest the bar may be; it picks the largest round number of feet that fits. */
const MAX_BAR_WIDTH_PX = 170;
const MIN_FOOT_WIDTH_FOR_INCH_TICKS_PX = 24;

/** A classic architect's scale bar: the first foot subdivided into 12 alternating inch ticks, then whole feet alternating black/white. */
export default function ScaleLegend({ zoom }: ScaleLegendProps) {
  const footPx = PIXELS_PER_FOOT * zoom;
  const feetCount = NICE_FOOT_COUNTS.findLast((n) => n * footPx <= MAX_BAR_WIDTH_PX) ?? NICE_FOOT_COUNTS[0];
  const showInchTicks = footPx >= MIN_FOOT_WIDTH_FOR_INCH_TICKS_PX;

  return (
    <div
      className="pointer-events-none select-none px-2 py-1.5 font-hand"
      style={{ background: `color-mix(in srgb, ${PAPER} 90%, transparent)`, color: INK }}
    >
      <div className="flex h-2 items-stretch border" style={{ borderColor: INK }}>
        {showInchTicks ? (
          <div className="flex" style={{ width: footPx }}>
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} style={{ width: footPx / 12, background: i % 2 === 0 ? INK : PAPER }} />
            ))}
          </div>
        ) : (
          <div style={{ width: footPx, background: INK }} />
        )}
        {Array.from({ length: feetCount - 1 }).map((_, i) => (
          <div key={i} style={{ width: footPx, background: i % 2 === 0 ? INK : PAPER }} />
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-[11px]" style={{ width: feetCount * footPx }}>
        <span>0</span>
        <span>{feetCount}&apos;</span>
      </div>
      {showInchTicks && (
        <div className="text-[10px]" style={{ color: GRAPHITE }}>
          1st foot = 12&quot;
        </div>
      )}
    </div>
  );
}
