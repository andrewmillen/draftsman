"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useDesignStore } from "@/lib/designs";
import { useActiveFloor, usePlanStore } from "@/lib/store";
import { LAYERS, type LayerId } from "@/lib/layers";
import { FLOOR_MATERIALS, floorTotals } from "@/lib/floors";
import { PALETTES, type SheetStyle } from "@/lib/drafting";
import { useSheetStore, type SheetSetting } from "@/lib/sheet";
import {
  ChevronDownIcon,
  CloudCheckIcon,
  CompassIcon,
  DimensionIcon,
  EyeIcon,
  EyeOffIcon,
  FloorIcon,
  GridIcon,
  LayersIcon,
  LockIcon,
  LogoMark,
  PlusIcon,
  RedoIcon,
  RoomLabelIcon,
  SlidersIcon,
  SunIcon,
  UndoIcon,
  UnlockIcon,
  WallIcon,
  FixtureIcon,
  FurnitureIcon,
  LandscapeIcon,
} from "./ui/Icons";
import { FLOATING_SURFACE, IconButton, POPOVER_SURFACE, SwitchRow, Tooltip } from "./ui/primitives";
import IssuesHub from "./IssuesHub";

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

/**
 * The header, as three floating islands over the drawing: the way home, the plan's name and
 * history on the left, floors in the middle, save state and view settings on the right. Drawing
 * tools live in the rail below (see ToolRail), close to where you work.
 */
export default function Toolbar({ designId }: { designId: string }) {
  const canUndo = usePlanStore((s) => s.past.length > 0);
  const canRedo = usePlanStore((s) => s.future.length > 0);
  const undo = usePlanStore((s) => s.undo);
  const redo = usePlanStore((s) => s.redo);

  const floors = usePlanStore((s) => s.floors);
  const activeFloorId = usePlanStore((s) => s.activeFloorId);
  const setActiveFloor = usePlanStore((s) => s.setActiveFloor);
  const addFloor = usePlanStore((s) => s.addFloor);
  const addFloorBelow = usePlanStore((s) => s.addFloorBelow);
  const sunOn = usePlanStore((s) => s.sunOn);
  const toggleSun = usePlanStore((s) => s.toggleSun);
  const sortedFloors = [...floors].sort((a, b) => a.level - b.level);

  return (
    <header className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-start justify-between gap-3">
      <div className={`pointer-events-auto flex h-12 items-center gap-1 py-1.5 pl-1.5 pr-1.5 ${FLOATING_SURFACE}`}>
        <Tooltip label="All plans">
          <Link
            href="/"
            aria-label="All plans"
            className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-white transition-colors hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
          >
            <LogoMark size={20} />
          </Link>
        </Tooltip>
        <PlanName designId={designId} />
        <span className="mx-0.5 h-5 w-px bg-slate-200" />
        <IconButton label="Undo" shortcut={IS_MAC ? "⌘Z" : "Ctrl+Z"} disabled={!canUndo} onClick={undo}>
          <UndoIcon />
        </IconButton>
        <IconButton label="Redo" shortcut={IS_MAC ? "⇧⌘Z" : "Ctrl+Y"} disabled={!canRedo} onClick={redo}>
          <RedoIcon />
        </IconButton>
      </div>

      {/* Floors, as a segmented control, lowest on the left: add one below on the left, above on the right. */}
      <div
        className={`pointer-events-auto absolute left-1/2 top-0 flex h-12 -translate-x-1/2 items-center gap-1 p-1.5 ${FLOATING_SURFACE}`}
      >
        <IconButton label="Add a floor below (a basement)" onClick={addFloorBelow}>
          <PlusIcon size={18} />
        </IconButton>
        <div className="flex items-center gap-0.5 rounded-xl bg-slate-100 p-0.5">
          {sortedFloors.map((floor) => {
            const active = floor.id === activeFloorId;
            return (
              <button
                key={floor.id}
                onClick={() => setActiveFloor(floor.id)}
                className={`whitespace-nowrap rounded-[10px] px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                  active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {floor.name}
              </button>
            );
          })}
        </div>
        <IconButton label="Add a floor above" onClick={addFloor}>
          <PlusIcon size={18} />
        </IconButton>
      </div>

      <div className={`pointer-events-auto flex h-12 items-center gap-1 p-1.5 ${FLOATING_SURFACE}`}>
        <IssuesHub />
        <Tooltip label="Your plan saves automatically in this browser">
          <span className="flex items-center gap-1.5 whitespace-nowrap px-2 text-xs font-medium text-slate-400">
            <CloudCheckIcon size={18} />
            Saved
          </span>
        </Tooltip>
        <span className="mx-0.5 h-5 w-px bg-slate-200" />
        <IconButton label={sunOn ? "Close the sun study" : "Sun study: where sunlight falls, any day and hour"} onClick={toggleSun} active={sunOn}>
          <SunIcon size={18} />
        </IconButton>
        <ViewMenu />
      </div>
    </header>
  );
}

/** The plan's name, renamed in place: click it, type, and press Return. */
function PlanName({ designId }: { designId: string }) {
  const name = useDesignStore((s) => s.designs.find((d) => d.id === designId)?.name ?? "");
  const rename = useDesignStore((s) => s.rename);
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    const finish = (save: boolean) => {
      if (save) rename(designId, draft);
      setDraft(null);
    };
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(true);
          if (e.key === "Escape") finish(false);
        }}
        aria-label="Plan name"
        maxLength={80}
        className="mx-1 h-8 w-56 rounded-lg bg-white px-2 text-sm font-semibold text-slate-900 outline-none ring-2 ring-brand-200"
      />
    );
  }
  return (
    <Tooltip label="Rename">
      <button
        onClick={() => setDraft(name)}
        className="mx-1 h-8 max-w-64 truncate rounded-lg px-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        {name || "Untitled plan"}
      </button>
    </Tooltip>
  );
}

const LAYER_ICONS: Record<LayerId, React.ReactNode> = {
  walls: <WallIcon size={18} />,
  fixtures: <FixtureIcon size={18} />,
  furniture: <FurnitureIcon size={18} />,
  outdoors: <LandscapeIcon size={18} />,
  floors: <FloorIcon size={18} />,
  rooms: <RoomLabelIcon size={18} />,
  dimensions: <DimensionIcon size={18} />,
};

/** One layer: what's on it, and buttons to hide and lock it. */
function LayerRow({ id }: { id: LayerId }) {
  const def = LAYERS.find((l) => l.id === id)!;
  const state = usePlanStore((s) => s.layers[id]);
  const setLayer = usePlanStore((s) => s.setLayer);
  const floor = useActiveFloor();
  const totals = id === "floors" ? floorTotals(floor) : [];
  const dimmed = !state.visible;

  return (
    <div className="flex items-center gap-3 rounded-xl px-2.5 py-1">
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors ${
          dimmed ? "bg-slate-50 text-slate-300" : "bg-slate-100 text-slate-600"
        }`}
      >
        {LAYER_ICONS[id]}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-medium ${dimmed ? "text-slate-400" : "text-slate-800"}`}>{def.label}</span>
        {totals.length > 0 && (
          <span className="mt-0.5 block text-[11px] leading-snug text-slate-600">
            {totals
              .map((t) => `${FLOOR_MATERIALS[t.material].label} ${t.order.toLocaleString()}`)
              .join(" · ")}{" "}
            sq ft to order
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center">
        {def.canHide ? (
          <IconButton
            label={state.visible ? `Hide ${def.label.toLowerCase()}` : `Show ${def.label.toLowerCase()}`}
            onClick={() => setLayer(id, { visible: !state.visible })}
            tooltipSide="top"
            tooltipAlign="end"
          >
            {state.visible ? <EyeIcon size={17} /> : <EyeOffIcon size={17} className="text-slate-400" />}
          </IconButton>
        ) : (
          <span className="w-9" />
        )}
        <IconButton
          label={state.locked ? `Unlock ${def.label.toLowerCase()}` : `Lock ${def.label.toLowerCase()}`}
          onClick={() => setLayer(id, { locked: !state.locked })}
          active={state.locked}
          tooltipSide="top"
          tooltipAlign="end"
        >
          {state.locked ? <LockIcon size={17} /> : <UnlockIcon size={17} className="text-slate-400" />}
        </IconButton>
      </span>
    </div>
  );
}

function MenuHeading({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{children}</div>;
}

const SHEET_OPTIONS: { id: SheetSetting; label: string }[] = [
  { id: "paper", label: "Paper" },
  { id: "blueprint", label: "Blueprint" },
  { id: "system", label: "Match system" },
];

/** A scrap of the sheet in a style: its paper, a grid line, and a corner of wall. */
function SheetSample({ style, clip }: { style: SheetStyle; clip?: string }) {
  const p = PALETTES[style];
  return (
    <g clipPath={clip}>
      <rect width="56" height="36" fill={p.PAPER} />
      <path d="M0 12H56M0 24H56M14 0V36M28 0V36M42 0V36" stroke={p.GRID_MAJOR} strokeWidth="1" />
      <path d="M10 36V10H56" fill="none" stroke={p.INK} strokeWidth="1.4" />
      <path d="M16 36V16H56" fill="none" stroke={p.INK} strokeWidth="1.4" />
    </g>
  );
}

function SheetSwatch({ setting }: { setting: SheetSetting }) {
  const clipId = "sheet-swatch-half";
  return (
    <svg width="56" height="36" viewBox="0 0 56 36" className="block" aria-hidden>
      {setting === "system" ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <path d="M56 0V36H0Z" />
            </clipPath>
          </defs>
          <SheetSample style="paper" />
          <SheetSample style="blueprint" clip={`url(#${clipId})`} />
        </>
      ) : (
        <SheetSample style={setting} />
      )}
    </svg>
  );
}

/** Paper, blueprint, or whichever matches the system's light or dark mode. Only the drawing changes. */
function SheetPicker() {
  const setting = useSheetStore((s) => s.setting);
  const setSetting = useSheetStore((s) => s.setSetting);
  return (
    <div role="radiogroup" aria-label="Sheet" className="grid grid-cols-3 gap-1.5 px-2.5 pb-2 pt-0.5">
      {SHEET_OPTIONS.map((o) => {
        const active = setting === o.id;
        return (
          <button
            key={o.id}
            role="radio"
            aria-checked={active}
            onClick={() => setSetting(o.id)}
            className={`flex flex-col items-center gap-1.5 rounded-xl p-1.5 pb-1 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              active ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500/40" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span className="overflow-hidden rounded-md ring-1 ring-slate-200">
              <SheetSwatch setting={o.id} />
            </span>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Layers (shown or hidden, locked or not), the sheet style, then display aids: grid, the floor below, north arrow. */
function ViewMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const showGrid = usePlanStore((s) => s.showGrid);
  const toggleGrid = usePlanStore((s) => s.toggleGrid);
  const showFloorBelow = usePlanStore((s) => s.showFloorBelow);
  const toggleFloorBelow = usePlanStore((s) => s.toggleFloorBelow);
  const showNorthArrow = usePlanStore((s) => s.showNorthArrow);
  const toggleNorthArrow = usePlanStore((s) => s.toggleNorthArrow);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
          open ? "bg-brand-50 text-brand-600" : "text-slate-700 hover:bg-slate-100"
        }`}
      >
        <SlidersIcon size={18} />
        View
        <ChevronDownIcon size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className={`absolute -right-1.5 top-full mt-3 w-[300px] p-1.5 text-slate-700 ${POPOVER_SURFACE}`}>
          <MenuHeading>Layers</MenuHeading>
          {LAYERS.map((l) => (
            <LayerRow key={l.id} id={l.id} />
          ))}
          <div className="mx-2.5 my-1.5 h-px bg-slate-100" />
          <MenuHeading>Sheet</MenuHeading>
          <SheetPicker />
          <div className="mx-2.5 my-1.5 h-px bg-slate-100" />
          <MenuHeading>Show</MenuHeading>
          <SwitchRow
            icon={<GridIcon size={18} />}
            label="Grid"
            checked={showGrid}
            onChange={toggleGrid}
          />
          <SwitchRow
            icon={<LayersIcon size={18} />}
            label="Floor below"
            checked={showFloorBelow}
            onChange={toggleFloorBelow}
          />
          <SwitchRow
            icon={<CompassIcon size={18} />}
            label="North arrow"
            checked={showNorthArrow}
            onChange={toggleNorthArrow}
          />
        </div>
      )}
    </div>
  );
}
