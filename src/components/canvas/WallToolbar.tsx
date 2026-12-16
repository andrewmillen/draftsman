"use client";

import { useState } from "react";
import type { Point, Wall, WallBuild, WallType } from "@/lib/types";
import { WALL_BUILDS, WALL_TYPES, wallBuild, wallLabel } from "@/lib/wallTypes";
import { arrowStepIn, formatFeetInches, parseFeetInches } from "@/lib/units";
import { JoinWallsIcon, TrashIcon } from "../ui/Icons";
import { DOCK_MENUS, dockedPanel } from "./placePanel";
import { Chip, FLOATING_SURFACE, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";

/**
 * The floating toolbar over a selected wall: its length, which you can type over to resize the
 * wall; what it's built of (framed exterior or interior, concrete, masonry, a half wall or a
 * fence), from a menu; and delete. Sits above the wall so it never
 * covers what you're working on.
 */
export default function WallToolbar({
  anchor,
  length,
  wall,
  container,
  onLength,
  onBuild,
  onJoin,
  joinBlocked,
  onDelete,
}: {
  /** Screen point just above the wall's midpoint. */
  anchor: Point;
  length: number;
  wall: Pick<Wall, "build" | "thickness" | "type" | "typeLocked">;
  container: { width: number; height: number };
  onLength: (feet: number) => void;
  onBuild: (build: WallBuild, opts?: { thicknessIn?: number; type?: WallType | "auto" }) => void;
  /** Set when another wall carries straight on from this one: takes out the joint between them. */
  onJoin?: () => void;
  /** Why the joint can't come out, when there's one that can't (a room line ends there). */
  joinBlocked?: string;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const build = wallBuild(wall);
  const pick = (b: WallBuild, opts?: { thicknessIn?: number; type?: WallType | "auto" }) => {
    onBuild(b, opts);
    setMenuOpen(false);
  };
  const shown = draft ?? formatFeetInches(length);
  const parsed = draft === null ? length : parseFeetInches(draft);
  const invalid = draft !== null && (parsed === null || parsed < 0.5);

  const apply = () => {
    if (draft !== null && parsed !== null && !invalid) onLength(parsed);
    setDraft(null);
  };

  const width = onJoin || joinBlocked ? 380 : 340;
  // Beside the wall, clear of the header (or docked in the bottom left corner, with DOCK_MENUS).
  const { left, top } = DOCK_MENUS
    ? dockedPanel(container, { width, height: 40 })
    : {
        left: Math.min(Math.max(anchor.x - width / 2, 8), container.width - width - 8),
        top: Math.min(Math.max(anchor.y - 48, 68), container.height - 56),
      };
  // The menu drops below the bar unless that would run off the bottom.
  const opensUp = top + 56 + 300 > container.height;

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
            // ↑ / ↓: an inch longer or shorter (⇧ a foot), straight away.
            const step = arrowStepIn(e);
            if (step !== null) {
              e.preventDefault();
              const next = Math.max(0.5, (parsed !== null && !invalid ? parsed : length) + step / 12);
              setDraft(formatFeetInches(next));
              onLength(next);
              return;
            }
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(null);
              requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
            }
          }}
          title={`Type a length like 12'6", 12 6 or 12.5 · ↑ / ↓ an inch, ⇧ a foot`}
          aria-invalid={invalid}
          className={`h-8 w-full min-w-0 rounded-lg px-2 font-hand text-[15px] text-slate-900 outline-none transition-colors hover:bg-slate-100 focus:bg-white focus:ring-2 ${
            invalid ? "focus:ring-red-200" : "focus:ring-brand-200"
          }`}
        />
      </label>
      <span className="h-5 w-px bg-slate-200" />
      {/* Docked in the corner, its menu lines up with the bar's left end (beside the button, it
          would run off the left of the screen); beside the wall, with the button's right. */}
      <div className={DOCK_MENUS ? "shrink-0" : "relative shrink-0"}>
        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="What it's built of (W for the next)"
          className={`flex h-8 items-center gap-1 rounded-[10px] px-2.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
            menuOpen ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          {wallLabel(wall)}
          <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {menuOpen && (
          <div
            role="menu"
            className={`absolute ${DOCK_MENUS ? "left-0" : "right-0"} z-30 w-[330px] p-3 text-slate-700 ${POPOVER_SURFACE} ${
              opensUp ? "bottom-full mb-2" : "top-full mt-2"
            }`}
          >
            <Row label="Framed">
              {(["auto", "exterior", "interior"] as const).map((t) => {
                const active = build === "framed" && (t === "auto" ? !wall.typeLocked : wall.typeLocked && wall.type === t);
                return (
                  <Chip
                    key={t}
                    active={active}
                    onClick={() => pick("framed", { type: t })}
                    title={t === "auto" ? "Exterior or interior, worked out from the rooms around it" : WALL_TYPES[t].build}
                  >
                    {t === "auto" ? "Automatic" : t === "exterior" ? "Exterior 2x6" : "Interior 2x4"}
                  </Chip>
                );
              })}
            </Row>
            {(["concrete", "brick", "stone"] as const).map((b) => (
              <Row key={b} label={WALL_BUILDS[b].label}>
                {WALL_BUILDS[b].thicknessesIn.map((t) => (
                  <Chip
                    key={t}
                    active={build === b && Math.abs(wall.thickness * 12 - t) < 0.01}
                    onClick={() => pick(b, { thicknessIn: t })}
                    title={WALL_BUILDS[b].description}
                  >
                    {t}&quot;
                  </Chip>
                ))}
              </Row>
            ))}
            <Row label="Other">
              {(["half", "fence", "line"] as const).map((b) => (
                <Chip key={b} active={build === b} onClick={() => pick(b)} title={WALL_BUILDS[b].description}>
                  {WALL_BUILDS[b].name}
                </Chip>
              ))}
            </Row>
            <p className="mt-1 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
              {WALL_BUILDS[build].description}
            </p>
          </div>
        )}
      </div>
      <span className="h-5 w-px bg-slate-200" />
      {(onJoin || joinBlocked) && (
        <IconButton
          label={onJoin ? "Remove the joint: one wall with the one in line with it" : joinBlocked!}
          onClick={() => onJoin?.()}
          disabled={!onJoin}
          tooltipSide="top"
          tooltipAlign="end"
        >
          <JoinWallsIcon size={18} />
        </IconButton>
      )}
      <IconButton label="Delete wall" shortcut="⌫ / X" onClick={onDelete} tone="danger" tooltipSide="top">
        <TrashIcon size={18} />
      </IconButton>
    </div>
  );
}
