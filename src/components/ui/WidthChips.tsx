"use client";

import { useRef, useState } from "react";
import { arrowStepIn, formatFeetInches, parseFeetInches } from "@/lib/units";
import { Chip } from "./primitives";

/**
 * The standard widths for a door or window style, as chips, then a field for any other width.
 * One component for both picking a width before placing and changing a placed one, so the two
 * always offer and label the same sizes. Labelled in inches, the way doors and windows are sold
 * ("a 32-inch door"); hover for feet and inches, as the drawing writes them.
 */
export default function WidthChips({
  options,
  value,
  onPick,
  maxIn = Infinity,
  minIn = 12,
  names,
}: {
  options: number[];
  /** Current width in inches. */
  value: number;
  onPick: (inches: number) => void;
  /** Widest that fits where it is; wider ones are shown but can't be picked. */
  maxIn?: number;
  /** Narrowest a typed width can be. */
  minIn?: number;
  /** What a width is called, shown before it ("2 car"). */
  names?: Record<number, string>;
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
            {names?.[w] ? `${names[w]} · ${formatFeetInches(w / 12)}` : <>{w}&quot;</>}
          </Chip>
        );
      })}
      <CustomWidth value={value} custom={!options.includes(value)} onPick={onPick} minIn={minIn} maxIn={maxIn} />
    </>
  );
}

/**
 * Reads a typed width as whole inches. A bare number is inches here ("34"), since that's how
 * doors and windows are sized; feet work with a mark ("2'10", "3'").
 */
export function parseWidthIn(input: string): number | null {
  const s = input.trim();
  if (!s) return null;
  const feet = /['′’]|ft|feet|foot/i.test(s) ? parseFeetInches(s) : parseFeetInches(`${s.replace(/["″”]|in(ch(es)?)?$/i, "").trim()}"`);
  if (feet === null || !Number.isFinite(feet) || feet <= 0) return null;
  return Math.round(feet * 12);
}

/** Widest that can be typed with no wall to fit it to (before placing): 20'. */
const MAX_TYPED_IN = 240;

/** A chip you can type into: any width, in inches. Shows the width when it's not a standard one. */
function CustomWidth({
  value,
  custom,
  onPick,
  minIn,
  maxIn,
}: {
  value: number;
  custom: boolean;
  onPick: (inches: number) => void;
  minIn: number;
  maxIn: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // A click into it selects what's there, so typing replaces it (the click's mouseup would
  // otherwise drop the selection for a caret).
  const justFocused = useRef(false);
  const parsed = draft === null ? null : parseWidthIn(draft);
  const invalid = draft !== null && draft.trim() !== "" && parsed === null;
  const clamp = (inches: number) => Math.max(minIn, Math.min(Math.floor(Math.min(maxIn, MAX_TYPED_IN)), inches));
  const apply = () => {
    if (parsed !== null) {
      const inches = clamp(parsed);
      if (inches !== value) onPick(inches);
    }
    setDraft(null);
  };
  const shown = custom ? String(value) : "";
  const tooWide = Number.isFinite(maxIn) ? `, up to ${Math.floor(maxIn)}" on this wall` : `, up to ${MAX_TYPED_IN}"`;
  return (
    <label
      className={`inline-flex h-[26px] items-center rounded-full px-2.5 text-xs font-medium transition-colors focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-200 ${
        custom && draft === null ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500/40" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
      title={`Any width, in inches (or feet and inches, like 2'10")${tooWide} · ↑ / ↓ an inch, ⇧ a foot`}
    >
      <input
        value={draft ?? shown}
        placeholder="Other"
        inputMode="numeric"
        aria-label="Other width in inches"
        aria-invalid={invalid}
        onFocus={(e) => {
          setDraft(shown);
          justFocused.current = true;
          e.target.select();
        }}
        onMouseUp={(e) => {
          if (justFocused.current) e.preventDefault();
          justFocused.current = false;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          e.stopPropagation();
          // ↑ / ↓: an inch wider or narrower (⇧ a foot), straight away.
          const step = arrowStepIn(e);
          if (step !== null) {
            e.preventDefault();
            const next = clamp((parsed ?? value) + step);
            setDraft(String(next));
            if (next !== value) onPick(next);
            return;
          }
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setDraft(null);
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
          }
        }}
        className={`w-9 bg-transparent text-center outline-none placeholder:text-slate-500 ${invalid ? "text-red-600" : ""}`}
      />
      {(custom || draft !== null) && <span>&quot;</span>}
    </label>
  );
}
