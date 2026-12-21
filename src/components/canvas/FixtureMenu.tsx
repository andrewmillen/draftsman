"use client";

import { useEffect, useRef, useState } from "react";
import type { Fixture, FixtureKind, Point } from "@/lib/types";
import {
  fixtureInches,
  fixtureLayer,
  isPlant,
  kindsIn,
  fixtureName,
  fixtureNoun,
  fixtureSizeLabel,
  familyOf,
  sizeChoices,
  fixtureType,
  type FixtureSize,
  type FlipAxis,
} from "@/lib/fixtures";
import { STAIR_WELLS_IN, isStair, riserLimits, stairCeilingFt, stairRisers, stairSpanIn, stairTurn, turnsCorner } from "@/lib/stairs";
import { formatFeetInches } from "@/lib/units";
import type { Issue } from "@/lib/checks";
import IssueNotes from "../IssueNotes";
import { DOCK_MENUS, placePanel } from "./placePanel";
import { Chip, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";
import { FixtureKindIcon, FlipHorizontalIcon, FlipVerticalIcon, ReverseIcon, TrashIcon } from "../ui/Icons";

const MENU_WIDTH = 300;
const GAP_PX = 16;

/**
 * The floating panel for a selected fixture: what it is, its size, turning it, and delete. It
 * sits out in front of the fixture, where the room is, or beside it if there's no space there.
 */
export default function FixtureMenu({
  fixture,
  anchor,
  facing,
  halfDepthPx,
  halfWidthPx,
  issues,
  container,
  onKind,
  onSize,
  canFlip,
  onFlip,
  onReverse,
  onTurn,
  onSteps,
  onRails,
  flareRoom,
  onFlare,
  floorAbove,
  floorBelow,
  onMoveFloor,
  chimney,
  onChimney,
  onWell,
  onAngle,
  onAngleStart,
  onAngleEnd,
  onDelete,
}: {
  fixture: Fixture;
  /** Screen position of its center. */
  anchor: Point;
  /** Screen direction it faces (out of its front). */
  facing: Point;
  halfDepthPx: number;
  halfWidthPx: number;
  issues: Issue[];
  container: { width: number; height: number };
  onKind: (kind: FixtureKind) => void;
  /** A size chip: the size, and the kind it makes (a dining table's round sizes make a round one). */
  onSize: (size: FixtureSize, kind: FixtureKind) => void;
  /** Which flips make sense for it (none for a column; not round to face the wall it's against). */
  canFlip: Record<FlipAxis, boolean>;
  onFlip: (axis: FlipAxis) => void;
  /** A stair: climb it the other way, on the same footprint. */
  onReverse: () => void;
  /** An L or a winder: turn after a different tread, `upper` treads after the turn. */
  onTurn: (upper: number) => void;
  /** A stair: climb to the floor above in this many steps (risers). */
  onSteps: (risers: number) => void;
  /** A stair: railings down these sides, as you go up (null for none). */
  onRails: (rails: Fixture["rails"] | null) => void;
  /** A stair: whether walls leave room either side for its bottom steps to flare. */
  flareRoom: boolean;
  /** A stair: flare its bottom step, or not. */
  onFlare: (flare: boolean) => void;
  /** A stair: the name of the floor it climbs to, or null if there's none above yet. */
  floorAbove: string | null;
  /** The name of the floor below this one, or null if this is the lowest. */
  floorBelow: string | null;
  /** A stair: start it on the next floor down or up instead, in the same spot. */
  onMoveFloor: (direction: "below" | "above") => void;
  /** A U stair: the open well between its flights, in inches (0 for none). */
  onWell: (wellIn: number) => void;
  /** A masonry fireplace against a wall: where its chimney is now, or null for anything else. */
  chimney: "inside" | "outside" | null;
  onChimney: (chimney: "inside" | "outside") => void;
  /** Turns it to an exact angle, in degrees. */
  onAngle: (degrees: number) => void;
  /** A slider drag starts and ends: everything between is one undo step. */
  onAngleStart: () => void;
  onAngleEnd: () => void;
  onDelete: () => void;
}) {
  const type = fixtureType(fixture.kind);
  const size = fixtureInches(fixture);
  const stair = isStair(fixture.kind);
  const turn = turnsCorner(fixture.kind) ? stairTurn(fixture) : null;
  // A stair's size chips are its widths: one matches however its box is split round the turn.
  const sizeActive = (s: FixtureSize) =>
    stair
      ? stairSpanIn({ kind: fixture.kind, width: s.widthIn / 12, depth: s.depthIn / 12 }) === stairSpanIn(fixture)
      : s.widthIn === size.widthIn && s.depthIn === size.depthIn;
  // Swap for another of the same sort: a toilet for a tub, not for a fridge.
  const siblings = kindsIn(type.category);

  const panelRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState({ width: MENU_WIDTH, height: 200 });
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setPanelSize({ width: el.offsetWidth, height: el.offsetHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // While the angle slider is dragged, the panel holds still (it would otherwise chase the
  // fixture's front round as it turns, out from under the cursor). It stays put afterwards too,
  // so you can drag again, unless the fixture now reaches under it or has moved.
  const [held, setHeld] = useState<{ left: number; top: number; anchor: Point } | null>(null);
  const [sliding, setSliding] = useState(false);
  // Stepping a stair's landing reshapes its box, which would send the panel hopping out from
  // under the cursor: it stays where it was while only the landing changes.
  const shapeKey = `${fixture.kind}|${fixture.rotation}|${fixture.mirrored ? 1 : 0}`;
  const [pinned, setPinned] = useState<{ left: number; top: number; key: string } | null>(null);
  const side = { x: -facing.y, y: facing.x };
  // In front, then either side, then behind: each squared up to the screen and set clear of how
  // far the fixture reaches that way, so one turned at an angle doesn't end up under the panel.
  const clearOf = (dir: Point) => {
    const axis = Math.abs(dir.x) >= Math.abs(dir.y) ? { x: Math.sign(dir.x), y: 0 } : { x: 0, y: Math.sign(dir.y) };
    const reach =
      Math.abs(axis.x * side.x + axis.y * side.y) * halfWidthPx + Math.abs(axis.x * facing.x + axis.y * facing.y) * halfDepthPx;
    return { dir: axis, distance: reach + GAP_PX };
  };
  const placed = placePanel({
    anchor,
    container,
    size: panelSize,
    candidates: [facing, side, { x: -side.x, y: -side.y }, { x: -facing.x, y: -facing.y }].map(clearOf),
  });
  const reach = {
    x: Math.abs(side.x) * halfWidthPx + Math.abs(facing.x) * halfDepthPx,
    y: Math.abs(side.y) * halfWidthPx + Math.abs(facing.y) * halfDepthPx,
  };
  // After a slider drag: the same side of the fixture, pushed out just enough to clear it as
  // it's now turned. Dropped (back to the usual placement) if it has moved or there's no room.
  // (Docked, it stays in its corner anyway.)
  const heldSpot = (() => {
    if (DOCK_MENUS) return null;
    if (pinned && pinned.key === shapeKey) return pinned;
    if (!held) return null;
    if (sliding) return held;
    if (held.anchor.x !== anchor.x || held.anchor.y !== anchor.y) return null;
    const { width: w, height: h } = panelSize;
    const gaps = {
      below: held.top - anchor.y,
      above: anchor.y - (held.top + h),
      right: held.left - anchor.x,
      left: anchor.x - (held.left + w),
    };
    const sideOf = (Object.keys(gaps) as (keyof typeof gaps)[]).reduce((a, b) => (gaps[b] > gaps[a] ? b : a));
    let { left: l, top: t } = held;
    if (sideOf === "below") t = Math.max(t, anchor.y + reach.y + GAP_PX);
    if (sideOf === "above") t = Math.min(t, anchor.y - reach.y - GAP_PX - h);
    if (sideOf === "right") l = Math.max(l, anchor.x + reach.x + GAP_PX);
    if (sideOf === "left") l = Math.min(l, anchor.x - reach.x - GAP_PX - w);
    const fits = l >= 8 && t >= 68 && l + w <= container.width - 8 && t + h <= container.height - 8;
    return fits ? { left: l, top: t } : null;
  })();
  const { left, top } = heldSpot ?? placed;
  const turnTo = (upper: number) => {
    setPinned({ left, top, key: shapeKey });
    onTurn(upper);
  };
  const steps = stair ? { risers: stairRisers(fixture), ...riserLimits(fixture.kind) } : null;
  const stepTo = (risers: number) => {
    setPinned({ left, top, key: shapeKey });
    onSteps(risers);
  };

  return (
    <div
      ref={panelRef}
      className={`absolute z-20 p-3 text-slate-700 ${POPOVER_SURFACE}`}
      style={{ left, top, width: MENU_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <FixtureKindIcon kind={fixture.kind} size={24} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-sm font-semibold text-slate-900">{fixtureName(fixture)}</div>
          <div className="font-hand text-sm text-slate-500">
            {formatFeetInches(fixture.width)} × {formatFeetInches(fixture.depth)}
          </div>
        </div>
        <IconButton label={`Delete ${fixtureNoun(fixture)}`} shortcut="⌫ / X" onClick={onDelete} tone="danger">
          <TrashIcon size={18} />
        </IconButton>
      </div>

      {siblings.length > 1 && (
        <Row label="Type">
          {siblings.map((t) => (
            <Chip key={t.id} active={familyOf(fixture.kind) === t.id} onClick={() => onKind(t.id)} title={t.description}>
              {t.label}
            </Chip>
          ))}
        </Row>
      )}

      <Row label={stair && fixture.kind !== "stair-spiral" ? "Width" : "Size"}>
        {sizeChoices(fixture.kind).map(({ kind: k, size: s }) => (
          <Chip
            key={`${k}-${s.widthIn}x${s.depthIn}`}
            active={k === fixture.kind && sizeActive(s)}
            onClick={() => onSize(s, k)}
            title={`${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
          >
            {fixtureSizeLabel(k, s)}
          </Chip>
        ))}
      </Row>

      {(fixtureLayer(fixture.kind) === "furniture" || fixture.kind === "car") && (
        <div className="mb-1 flex items-center gap-2">
          <span className="w-11 shrink-0 text-[11px] font-medium text-slate-400">Angle</span>
          <AngleSlider
            degrees={fixture.rotation}
            onChange={onAngle}
            onStart={() => {
              setHeld({ left, top, anchor });
              setSliding(true);
              onAngleStart();
            }}
            onEnd={() => {
              setSliding(false);
              onAngleEnd();
            }}
          />
          <AngleField key={fixture.rotation} degrees={fixture.rotation} onChange={onAngle} />
        </div>
      )}

      {fixtureLayer(fixture.kind) !== "furniture" && fixture.kind !== "car" && !isPlant(fixture.kind) && (
        <Row label="Angle">
          <AngleField key={fixture.rotation} degrees={fixture.rotation} onChange={onAngle} />
        </Row>
      )}

      {chimney && (
        <Row label="Chimney">
          <Chip active={chimney === "inside"} onClick={() => onChimney("inside")} title="Rising inside, up through the floors above">
            Inside
          </Chip>
          <Chip
            active={chimney === "outside"}
            onClick={() => onChimney("outside")}
            title="Standing outside, past the wall behind it, as on an exterior wall"
          >
            Outside
          </Chip>
        </Row>
      )}

      {(canFlip.horizontal || canFlip.vertical) && (
        <Row label="Flip">
          <Chip disabled={!canFlip.horizontal} onClick={() => onFlip("horizontal")} title="Flip horizontally (⇧H)">
            <FlipHorizontalIcon size={14} /> Horizontal
          </Chip>
          <Chip disabled={!canFlip.vertical} onClick={() => onFlip("vertical")} title="Flip vertically (⇧V)">
            <FlipVerticalIcon size={14} /> Vertical
          </Chip>
        </Row>
      )}

      {turn && (
        <Row label={fixture.kind === "stair-winder" ? "Turn" : "Landing"}>
          <Chip
            disabled={turn.upper <= turn.min}
            onClick={() => turnTo(turn.upper - 1)}
            title={`Move the ${fixture.kind === "stair-winder" ? "turn" : "landing"} a step higher`}
          >
            −
          </Chip>
          <span className="px-1 pt-1 text-[12px] text-slate-600">
            {turn.upper + 1} steps to the top
          </span>
          <Chip
            disabled={turn.upper >= turn.max}
            onClick={() => turnTo(turn.upper + 1)}
            title={`Move the ${fixture.kind === "stair-winder" ? "turn" : "landing"} a step lower`}
          >
            +
          </Chip>
          {turn.upper !== turn.middle && (
            <Chip onClick={() => turnTo(turn.middle)} title="Turn halfway up">
              Halfway
            </Chip>
          )}
        </Row>
      )}

      {fixture.kind === "stair-u" && (
        <Row label="Gap">
          {STAIR_WELLS_IN.map((w) => (
            <Chip
              key={w}
              active={Math.round((fixture.well ?? 0) * 12) === w}
              onClick={() => onWell(w)}
              title={w === 0 ? "The two flights side by side, with one wall or rail between them" : `An open well ${w}" wide between the two flights`}
            >
              {w === 0 ? "None" : `${w}"`}
            </Chip>
          ))}
        </Row>
      )}

      {steps && (
        <Row label="Steps">
          <Chip disabled={steps.risers <= steps.min} onClick={() => stepTo(steps.risers - 1)} title="One step fewer, each a little taller">
            −
          </Chip>
          <span
            className="px-1 pt-1 text-[12px] text-slate-600"
            title="Steps up to the floor above, and the tallest ceilings they climb past with no step over code height"
          >
            {steps.risers}, for {stairCeilingFt(fixture)}&apos; ceilings
          </span>
          <Chip disabled={steps.risers >= steps.max} onClick={() => stepTo(steps.risers + 1)} title="One step more, each a little lower">
            +
          </Chip>
        </Row>
      )}

      {stair && fixture.kind !== "stair-spiral" && (
        <Row label="Railing">
          {(
            [
              [null, "None", "No railings drawn"],
              ["left", "Left", "Down its left side, as you go up"],
              ["right", "Right", "Down its right side, as you go up"],
              ["both", "Both", "Down both sides"],
            ] as const
          ).map(([rails, label, title]) => (
            <Chip key={label} active={(fixture.rails ?? null) === rails} onClick={() => onRails(rails)} title={title}>
              {label}
            </Chip>
          ))}
        </Row>
      )}

      {stair && fixture.kind !== "stair-spiral" && (
        <Row label="Foot">
          <Chip active={!fixture.flare} onClick={() => onFlare(false)} title="The bottom step as wide as the rest">
            Plain
          </Chip>
          <Chip
            active={!!fixture.flare}
            disabled={!flareRoom}
            onClick={() => onFlare(true)}
            title={flareRoom ? "The bottom step rounds out past the side, wherever there's no wall" : "Walls either side leave no room to flare"}
          >
            Flared
          </Chip>
        </Row>
      )}

      {stair && (
        <Row label="Climb">
          <Chip onClick={onReverse} title="Swap its foot and its head: climb it the other way">
            <ReverseIcon size={14} /> Reverse
          </Chip>
        </Row>
      )}

      {stair && (
        <Row label="Move">
          <Chip
            onClick={() => onMoveFloor("below")}
            title="Start it a floor down, in the same spot: it shows here as the way down (DN)"
          >
            ↓ {floorBelow ?? "A new basement"}
          </Chip>
          <Chip onClick={() => onMoveFloor("above")} title="Start it a floor up, in the same spot">
            ↑ {floorAbove ?? "A new floor"}
          </Chip>
        </Row>
      )}

      {stair && (
        <p className="mb-1 mt-2 rounded-xl bg-slate-50 px-2.5 py-2 text-[11.5px] leading-snug text-slate-500">
          {floorAbove
            ? `It climbs to ${floorAbove}, where it shows as the way down, in its opening.`
            : "There's no floor above this one yet. Add one, and the stair shows there as the way down, in its opening."}
        </p>
      )}

      <IssueNotes issues={issues} />

      {type.description && (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">{type.description}</p>
      )}
    </div>
  );
}

/** How close (degrees) the slider has to come to a multiple of 45° to settle on it. */
const ANGLE_DETENT = 2;

/**
 * Turns it through a full circle as you drag, settling on square and 45° turns when close to
 * them. Tick marks every quarter turn.
 */
function AngleSlider({
  degrees,
  onChange,
  onStart,
  onEnd,
}: {
  degrees: number;
  onChange: (degrees: number) => void;
  onStart: () => void;
  onEnd: () => void;
}) {
  // Mid-drag the thumb follows the pointer, so dragging to the far end shows 360°, not 0°.
  const [dragged, setDragged] = useState<number | null>(null);
  const value = dragged ?? ((degrees % 360) + 360) % 360;
  const settle = (v: number) => {
    const nearest = Math.round(v / 45) * 45;
    return Math.abs(v - nearest) <= ANGLE_DETENT ? nearest : v;
  };
  const start = () => {
    onStart();
    // The drag ends wherever the pointer is let go, on the slider or off it.
    const end = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDragged(null);
      onEnd();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  return (
    <div className="relative flex min-w-0 flex-1 flex-col justify-center">
      <input
        type="range"
        min={0}
        max={360}
        step={1}
        value={value}
        aria-label="Angle"
        onPointerDown={start}
        onBlur={() => setDragged(null)}
        onChange={(e) => {
          const next = settle(Number(e.target.value));
          if (Math.abs(next - value) < 1e-6) return;
          setDragged(next);
          onChange(next % 360);
        }}
        className="h-5 w-full cursor-pointer accent-brand-500"
      />
      <div className="pointer-events-none flex justify-between px-[7px]" aria-hidden>
        {[0, 90, 180, 270, 360].map((t) => (
          <span key={t} className="h-1 w-px bg-slate-300" />
        ))}
      </div>
    </div>
  );
}

/** The angle it's turned to, which you can type over: any angle, not just quarter turns. */
function AngleField({ degrees, onChange }: { degrees: number; onChange: (degrees: number) => void }) {
  const shownValue = String(Math.round(degrees) % 360);
  const [draft, setDraft] = useState<string | null>(null);
  // Whole degrees: finer than that doesn't show on a plan.
  const parsed = draft === null ? degrees : Math.round(Number.parseFloat(draft.replace("°", "")));
  const invalid = draft !== null && !Number.isFinite(parsed);
  const apply = () => {
    if (draft !== null && !invalid && Math.abs(parsed - degrees) > 1e-6) onChange(parsed);
    setDraft(null);
  };
  return (
    <label
      className="flex h-8 items-center rounded-full bg-slate-100 pl-2.5 pr-2 text-xs font-medium text-slate-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-200"
      title="Type any angle, in degrees clockwise"
    >
      <input
        value={draft ?? shownValue}
        inputMode="numeric"
        aria-label="Angle in degrees"
        aria-invalid={invalid}
        onFocus={(e) => {
          setDraft(shownValue);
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
        className="w-9 bg-transparent text-right font-hand text-[15px] text-slate-900 outline-none"
      />
      °
    </label>
  );
}
