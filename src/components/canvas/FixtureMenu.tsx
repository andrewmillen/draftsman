"use client";

import { useEffect, useRef, useState } from "react";
import type { Fixture, FixtureKind, Point } from "@/lib/types";
import { fixtureInches, kindsIn, fixtureName, fixtureSizeLabel, fixtureType, type FixtureSize } from "@/lib/fixtures";
import { formatFeetInches } from "@/lib/units";
import type { Issue } from "@/lib/checks";
import IssueNotes from "../IssueNotes";
import { placePanel } from "./placePanel";
import { Chip, IconButton, POPOVER_SURFACE, Row } from "../ui/primitives";
import { FixtureKindIcon, FlipHorizontalIcon, TrashIcon } from "../ui/Icons";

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
  onRotate,
  onMirror,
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
  onSize: (size: FixtureSize) => void;
  onRotate: () => void;
  onMirror: () => void;
  onDelete: () => void;
}) {
  const type = fixtureType(fixture.kind);
  const size = fixtureInches(fixture);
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

  const side = { x: -facing.y, y: facing.x };
  const { left, top } = placePanel({
    anchor,
    container,
    size: panelSize,
    candidates: [
      { dir: facing, distance: halfDepthPx + GAP_PX },
      { dir: side, distance: halfWidthPx + GAP_PX },
      { dir: { x: -side.x, y: -side.y }, distance: halfWidthPx + GAP_PX },
      { dir: { x: -facing.x, y: -facing.y }, distance: halfDepthPx + GAP_PX },
    ],
  });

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
        <IconButton label={`Delete ${fixtureName(fixture).toLowerCase()}`} shortcut="⌫ / X" onClick={onDelete} tone="danger">
          <TrashIcon size={18} />
        </IconButton>
      </div>

      {siblings.length > 1 && (
        <Row label="Type">
          {siblings.map((t) => (
            <Chip key={t.id} active={fixture.kind === t.id} onClick={() => onKind(t.id)} title={t.description}>
              {t.label}
            </Chip>
          ))}
        </Row>
      )}

      <Row label="Size">
        {type.sizes.map((s) => (
          <Chip
            key={`${s.widthIn}x${s.depthIn}`}
            active={s.widthIn === size.widthIn && s.depthIn === size.depthIn}
            onClick={() => onSize(s)}
            title={`${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
          >
            {fixtureSizeLabel(fixture.kind, s)}
          </Chip>
        ))}
      </Row>

      <Row label="Turn">
        <Chip onClick={onRotate} title="Turn it a quarter turn clockwise (R)">
          <RotateIcon /> Rotate
        </Chip>
        {fixture.kind === "tub" && (
          <Chip onClick={onMirror} title="Put the drain at the other end (⇧H)">
            <FlipHorizontalIcon size={14} /> Drain end
          </Chip>
        )}
      </Row>

      <IssueNotes issues={issues} />

      <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">{type.description}</p>
    </div>
  );
}

function RotateIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </svg>
  );
}
