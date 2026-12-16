"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useDesignStore } from "@/lib/designs";
import { toPersisted, useActiveFloor, usePlanStore } from "@/lib/store";
import { exportPlan } from "@/lib/planFiles";
import { LAYERS, type LayerId } from "@/lib/layers";
import { FLOOR_MATERIALS, floorTotals } from "@/lib/floors";
import type { Floor } from "@/lib/types";
import { PALETTES, type SheetStyle } from "@/lib/drafting";
import { useSheetStore, type SheetSetting } from "@/lib/sheet";
import {
  ChevronDownIcon,
  CloudCheckIcon,
  CompassIcon,
  DimensionIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FloorIcon,
  GridIcon,
  LayersIcon,
  LockIcon,
  LogoMark,
  PlusIcon,
  RedoIcon,
  TrashIcon,
  RoomLabelIcon,
  SlidersIcon,
  SunIcon,
  UndoIcon,
  UnlockIcon,
  WallIcon,
  FixtureIcon,
  FurnitureIcon,
  LandscapeIcon,
  PatioIcon,
  SketchIcon,
  IsolateIcon,
  TextIcon,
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
          {sortedFloors.map((floor) => (
            <FloorTab key={floor.id} floor={floor} active={floor.id === activeFloorId} only={floors.length === 1} onPick={() => setActiveFloor(floor.id)} />
          ))}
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
        <IconButton label="Export: save a copy of this plan as a file" onClick={() => exportPlan(designId, toPersisted(usePlanStore.getState()))}>
          <DownloadIcon size={18} />
        </IconButton>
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

/** What's drawn on a floor, in words ("12 walls, 3 doors and windows"), or null if nothing. */
function floorContents(floor: Floor): string | null {
  const parts = [
    [floor.walls.length, "wall", "walls"],
    [floor.openings.length, "door or window", "doors and windows"],
    [floor.fixtures.length + floor.counters.length, "fixture or piece of furniture", "fixtures and pieces of furniture"],
    [floor.outdoors?.length ?? 0, "patio or path", "patios and paths"],
    [floor.sketch?.length ?? 0, "sketch line", "sketch lines"],
    [floor.notes?.length ?? 0, "note", "notes"],
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (said.length === 0) return null;
  return said.length === 1 ? said[0] : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
}

/**
 * One floor's tab. The one you're on has a little menu (as does any, on a right-click) with
 * Delete floor; a floor with something drawn on it asks first.
 */
function FloorTab({ floor, active, only, onPick }: { floor: Floor; active: boolean; only: boolean; onPick: () => void }) {
  const deleteFloor = usePlanStore((s) => s.deleteFloor);
  const [menu, setMenu] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const contents = floorContents(floor);

  return (
    <div className="relative" ref={ref}>
      <div
        className={`flex items-center rounded-[10px] transition-colors ${
          active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
        }`}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu(true);
        }}
      >
        <button
          onClick={onPick}
          className={`whitespace-nowrap rounded-[10px] py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
            active ? "pl-3 pr-1" : "px-3"
          }`}
        >
          {floor.name}
        </button>
        {active && (
          <button
            onClick={() => setMenu((m) => !m)}
            aria-label={`More for ${floor.name}`}
            aria-expanded={menu}
            className="mr-1 grid h-5 w-5 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
          >
            <ChevronDownIcon size={14} />
          </button>
        )}
      </div>
      {menu && (
        <div className={`absolute left-1/2 top-full z-40 mt-2 w-48 -translate-x-1/2 p-1.5 ${POPOVER_SURFACE}`}>
          <button
            disabled={only}
            title={only ? "A plan needs at least one floor" : undefined}
            onClick={() => {
              setMenu(false);
              if (contents) setConfirming(true);
              else deleteFloor(floor.id);
            }}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
          >
            <TrashIcon size={17} />
            Delete floor
          </button>
        </div>
      )}
      {confirming && contents && (
        <DeleteFloorDialog
          name={floor.name}
          contents={contents}
          onCancel={() => setConfirming(false)}
          onDelete={() => {
            setConfirming(false);
            deleteFloor(floor.id);
          }}
        />
      )}
    </div>
  );
}

/** The warning before a floor with something on it is deleted. Cancel has the focus; Escape or a click outside does the same. */
function DeleteFloorDialog({
  name,
  contents,
  onCancel,
  onDelete,
}: {
  name: string;
  contents: string;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancelRef.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  // Into the page's body: the floor tabs sit in a moved box, which would hold a fixed overlay inside it.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-floor-title"
        aria-describedby="delete-floor-body"
        className="w-full max-w-sm animate-pop-in rounded-2xl bg-white p-5 text-left shadow-pop"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
            <TrashIcon size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="delete-floor-title" className="text-base font-semibold text-slate-900">
              Delete {name}?
            </h2>
            <p id="delete-floor-body" className="mt-1 text-sm font-normal leading-snug text-slate-500">
              Everything on it goes too: {contents}. The floors past it move in to close the gap. You can undo this.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            autoFocus
            onClick={onCancel}
            className="h-9 rounded-xl px-3.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
          >
            Cancel
          </button>
          <button
            onClick={onDelete}
            className="h-9 rounded-xl bg-red-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-200"
          >
            Delete floor
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const LAYER_ICONS: Record<LayerId, React.ReactNode> = {
  walls: <WallIcon size={18} />,
  fixtures: <FixtureIcon size={18} />,
  furniture: <FurnitureIcon size={18} />,
  entourage: <LandscapeIcon size={18} />,
  outdoors: <PatioIcon size={18} />,
  floors: <FloorIcon size={18} />,
  rooms: <RoomLabelIcon size={18} />,
  dimensions: <DimensionIcon size={18} />,
  text: <TextIcon size={18} />,
  sketch: <SketchIcon size={18} />,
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
  const sketchView = usePlanStore((s) => s.sketchView);
  const setSketchView = usePlanStore((s) => s.setSketchView);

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
          <SwitchRow
            icon={<IsolateIcon size={18} />}
            label="See-through"
            description="Dim the plan to trace the sketch (⇧Q)"
            checked={sketchView === "through"}
            onChange={() => setSketchView(sketchView === "through" ? "plan" : "through")}
          />
        </div>
      )}
    </div>
  );
}
