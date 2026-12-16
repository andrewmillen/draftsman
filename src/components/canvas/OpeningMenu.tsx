"use client";

import { useEffect, useRef, useState } from "react";
import type { DoorStyle, Opening, Point, WindowStyle } from "@/lib/types";
import {
  DOOR_STYLES,
  GARAGE_DOOR_NAMES,
  WINDOW_STYLES,
  doorSizeName,
  doorWidthOptions,
  isPair,
  nearestStandardWidth,
  nearestStandardWindowWidth,
  openingWidthInches,
  swings,
  windowWidthOptions,
  MAX_WINDOW_UNITS,
  MIN_UNIT_WIDTH_IN,
  MULLED_STYLES,
  windowUnits,
} from "@/lib/catalog";
import { formatFeetInches } from "@/lib/units";
import { clampOpeningOffset } from "@/lib/openingPlacement";
import type { OpeningPatch } from "@/lib/store";
import type { Issue } from "@/lib/checks";
import IssueNotes from "../IssueNotes";
import type { OpeningFrame } from "./OpeningLayer";
import { placePanel } from "./placePanel";
import { Chip, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";
import WidthChips from "../ui/WidthChips";
import { DoorIcon, FlipHorizontalIcon, FlipVerticalIcon, TrashIcon, WindowIcon } from "../ui/Icons";

export type FlipAxis = "horizontal" | "vertical";

/**
 * Maps a screen-space flip onto the door: on a wall that runs left-right, flipping horizontally
 * moves the hinge to the other jamb and flipping vertically swings it to the other side of the
 * wall. On a wall that runs up-down, it's the other way around.
 */
export function flipPart(axis: FlipAxis, frame: Pick<OpeningFrame, "dir">): "hinge" | "swing" {
  const wallRunsHorizontally = Math.abs(frame.dir.x) >= Math.abs(frame.dir.y);
  return (axis === "horizontal") === wallRunsHorizontally ? "hinge" : "swing";
}

/**
 * Whether a flip does anything: pairs are symmetric, pocket doors don't swing, a cased opening
 * has no door to flip, and of windows only casements swing.
 */
export function canFlip(part: "hinge" | "swing", opening: Opening): boolean {
  if (opening.kind === "window") {
    // A bay is symmetric lite-for-lite, so only which side it projects to (its "swing") matters.
    if (opening.windowStyle === "bay") return part === "swing";
    if (opening.windowStyle !== "casement") return false;
    return part === "swing" || !isPair(opening);
  }
  if (opening.style === "opening") return false;
  // A garage door flips to roll up into the other side; it has no hinge to move.
  if (opening.style === "garage") return part === "swing";
  if (part === "hinge") return !isPair(opening);
  // A slider doesn't swing, but which side its sliding panel runs on does flip.
  return swings(opening.style) || opening.style === "slider";
}

type OpeningMenuProps = {
  opening: Opening;
  frame: OpeningFrame;
  /** Screen position of the opening's center. */
  anchor: Point;
  /** Screen-space direction to place the menu in, away from the door's swing. */
  away: Point;
  /** Half the wall's thickness in screen px, so the menu clears the wall. */
  clearancePx: number;
  /** How far (px) the door's swing reaches on the other side, so a fallback placement clears it. */
  swingReachPx: number;
  /** Problems with this door or window (see checks.ts), shown with their fixes. */
  issues: Issue[];
  container: { width: number; height: number };
  /** How many doors and windows share this wall (this one included). */
  wallOpeningCount: number;
  /** Centers this one, or spaces all of them on the wall evenly. */
  onSpaceEvenly: () => void;
  onUpdate: (patch: OpeningPatch) => void;
  onFlip: (part: "hinge" | "swing") => void;
  onDelete: () => void;
};

const MENU_WIDTH = 300;
const GAP_PX = 16;

/**
 * The floating panel for a selected door or window: style, standard sizes, flips, delete.
 * It sits beside the opening on the side away from the swing, so it never covers the door.
 */
export default function OpeningMenu({
  opening,
  frame,
  anchor,
  away,
  clearancePx,
  swingReachPx,
  issues,
  container,
  wallOpeningCount,
  onSpaceEvenly,
  onUpdate,
  onFlip,
  onDelete,
}: OpeningMenuProps) {
  const widthIn = openingWidthInches(opening);
  const isDoor = opening.kind === "door";
  const style = opening.style ?? "single";
  // A doorway with no door: sized by width alone, nothing to flip.
  const isCased = isDoor && style === "opening";
  const windowStyle = opening.windowStyle ?? "double-hung";
  const isCasement = !isDoor && windowStyle === "casement";
  const isBay = !isDoor && windowStyle === "bay";
  const windowInfo = WINDOW_STYLES.find((s) => s.id === windowStyle);
  const canMull = !isDoor && MULLED_STYLES.includes(windowStyle);
  const units = windowUnits(opening);
  const widths = isDoor ? doorWidthOptions(style) : windowWidthOptions(windowStyle);
  // Leave room for the wall's own thickness at each end; wider than that won't fit.
  const maxFitIn = Math.floor(frame.wallLength * 12);

  const setWidth = (inches: number) =>
    onUpdate({
      width: inches / 12,
      offset: clampOpeningOffset(opening.offset, inches / 12, frame.wallLength),
      // Too narrow now to split so many ways: as many units as still fit.
      ...(units > 1 && inches / units < MIN_UNIT_WIDTH_IN && { units: Math.max(1, Math.floor(inches / MIN_UNIT_WIDTH_IN)) }),
    });

  const setStyle = (next: DoorStyle) => {
    const inches = nearestStandardWidth(next, widthIn, style);
    onUpdate({ style: next, width: inches / 12, offset: clampOpeningOffset(opening.offset, inches / 12, frame.wallLength) });
  };

  const setWindowStyle = (next: WindowStyle) => {
    const inches = nearestStandardWindowWidth(next, widthIn, windowStyle);
    onUpdate({ windowStyle: next, width: inches / 12, offset: clampOpeningOffset(opening.offset, inches / 12, frame.wallLength) });
  };

  // Measure the panel so it can be placed wholly on screen.
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState({ width: MENU_WIDTH, height: 170 });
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
    // First choice: beside the wall on the side the door doesn't swing into. Otherwise past the
    // swing arc on the other side.
    candidates: [
      { dir: away, distance: clearancePx + GAP_PX },
      { dir: { x: -away.x, y: -away.y }, distance: Math.max(clearancePx, swingReachPx) + GAP_PX },
    ],
  });

  const horizontalPart = flipPart("horizontal", frame);
  const verticalPart = flipPart("vertical", frame);
  const styleInfo = DOOR_STYLES.find((s) => s.id === style);

  return (
    <div
      className={`absolute z-20 p-3 text-slate-700 ${POPOVER_SURFACE}`}
      ref={panelRef}
      style={{ left, top, width: MENU_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          {isDoor ? <DoorIcon size={20} /> : <WindowIcon size={20} />}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-sm font-semibold text-slate-900">
            {isCased ? "Cased opening" : isDoor ? `${styleInfo?.label} door` : `${windowInfo?.label} window`}
          </div>
          <div
            className="font-hand text-sm text-slate-500"
            title={isDoor && !isCased && style !== "garage" ? "Trade size: width then height, in feet and inches" : undefined}
          >
            {isDoor && !isCased
              ? doorSizeName(style, widthIn)
              : `${formatFeetInches(widthIn / 12)} wide${units > 1 ? ` · ${units} × ${formatFeetInches(widthIn / 12 / units)}` : ""}`}
          </div>
        </div>
        <IconButton
          label={isCased ? "Delete opening" : isDoor ? "Delete door" : "Delete window"}
          shortcut="⌫ / X"
          onClick={onDelete}
          tone="danger"
        >
          <TrashIcon size={18} />
        </IconButton>
      </div>

      {isDoor && (
        <Row label="Style">
          {DOOR_STYLES.map((s) => (
            <Chip key={s.id} active={style === s.id} onClick={() => setStyle(s.id)} title={s.description}>
              {s.label}
            </Chip>
          ))}
        </Row>
      )}

      {!isDoor && (
        <Row label="Type">
          {WINDOW_STYLES.map((s) => (
            <Chip key={s.id} active={windowStyle === s.id} onClick={() => setWindowStyle(s.id)} title={s.description}>
              {s.label}
            </Chip>
          ))}
        </Row>
      )}

      <Row label="Width">
        <WidthChips options={widths} value={widthIn} onPick={setWidth} maxIn={maxFitIn} names={style === "garage" && isDoor ? GARAGE_DOOR_NAMES : undefined} />
      </Row>

      {canMull && (
        <Row label="Units">
          {Array.from({ length: MAX_WINDOW_UNITS }, (_, i) => i + 1).map((n) => (
            <Chip
              key={n}
              active={units === n}
              disabled={n > 1 && widthIn / n < MIN_UNIT_WIDTH_IN}
              onClick={() => onUpdate({ units: n })}
              title={
                n === 1
                  ? "One window filling the opening"
                  : `${n} windows joined side by side, ${formatFeetInches(widthIn / 12 / n)} each, with a mullion between`
              }
            >
              {n === 1 ? "Single" : n === 2 ? "Pair" : "Three"}
            </Chip>
          ))}
        </Row>
      )}

      {!isDoor && !isBay && (
        <Row label="Seat">
          <Chip active={!opening.seat} onClick={() => onUpdate({ seat: undefined })}>
            None
          </Chip>
          <Chip
            active={Boolean(opening.seat)}
            onClick={() => onUpdate({ seat: true })}
            title="A built-in seat under the window, 18&quot; deep: in a thick stone wall it sits in the window's reveal"
          >
            Window seat
          </Chip>
        </Row>
      )}

      <Row label="Place">
        <Chip
          onClick={onSpaceEvenly}
          title={
            wallOpeningCount > 1
              ? "Equal gaps between every door and window on this wall, and to the corners"
              : "Center it between the corners"
          }
        >
          {wallOpeningCount > 1 ? `Space all ${wallOpeningCount} evenly` : "Center on wall"}
        </Chip>
      </Row>

      {((isDoor && !isCased) || isCasement || isBay) && (
        <Row label="Flip">
          <Chip disabled={!canFlip(horizontalPart, opening)} onClick={() => onFlip(horizontalPart)} title="Flip horizontally (⇧H)">
            <FlipHorizontalIcon size={14} /> Horizontal
          </Chip>
          <Chip disabled={!canFlip(verticalPart, opening)} onClick={() => onFlip(verticalPart)} title="Flip vertically (⇧V)">
            <FlipVerticalIcon size={14} /> Vertical
          </Chip>
        </Row>
      )}

      <IssueNotes issues={issues} />

      {isCased && (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
          A doorway with no door, trimmed like one (a cased opening) or curved over the top (an archway). The
          dashed lines are the header or arch overhead: a plan is drawn as if sliced about 4&apos; above the floor,
          and anything above the slice is dashed. Wider than 4&apos;, it starts to feel like one open space.
        </p>
      )}

      {!isDoor && windowInfo && (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
          {windowInfo.description}
          {isCasement && " It's drawn swung open outdoors, with its swing dashed, so you can check it clears a path or deck."}
          {isBay && " Flip it to project the other way if it's drawn into the room instead of outdoors."}
          {units > 1 && " Joined side by side (mulled), the units share a frame, with a mullion at each joint."}
          {opening.seat && " Its seat is built in under it, about 18\" deep from the glass, with a cushion on top."}
        </p>
      )}

      {isDoor && !isCased && styleInfo && (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
          {styleInfo.description}
          {style !== "garage" && (
            <>
              {" "}
              A {doorSizeName(style, widthIn)} is {formatFeetInches(widthIn / 12)} wide by 6&apos;-8&quot; tall.
            </>
          )}
        </p>
      )}
    </div>
  );
}
