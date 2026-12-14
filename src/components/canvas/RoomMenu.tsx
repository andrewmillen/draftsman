"use client";

import { useEffect, useRef, useState } from "react";
import type { FloorFinish, FloorMaterial, Point, Room } from "@/lib/types";
import type { LayerState } from "@/lib/layers";
import { ROOM_PRESETS, presetFor, type RoomMeasurements } from "@/lib/rooms";
import type { Issue } from "@/lib/checks";
import IssueNotes from "../IssueNotes";
import { DEFAULT_TILE_SIZE, FLOOR_MATERIALS, LAYOUTS, MATERIAL_ORDER, TILE_SIZES, orderQuantity } from "@/lib/floors";
import { formatFeetInches } from "@/lib/units";
import { placePanel } from "./placePanel";
import FloorSwatch from "./FloorSwatch";
import { Chip, POPOVER_SURFACE } from "../ui/primitives";
import { RoomIcon } from "../ui/Icons";

type RoomMenuProps = {
  room: Room;
  measurements: RoomMeasurements;
  /** Screen position of the room's label. */
  anchor: Point;
  container: { width: number; height: number };
  floorsLayer: LayerState;
  onRename: (name: string) => void;
  onFloor: (finish: FloorFinish | null) => void;
  onFloorsLayer: (patch: Partial<LayerState>) => void;
  onClose: () => void;
  /** The plan's issues with this room, if it were named `name` (so advice follows the typing). */
  issuesFor: (name: string | undefined) => Issue[];
};

type Tab = "room" | "floor";

const MENU_WIDTH = 320;
/** Clears the room's own lettering (name, size, area) under the anchor. */
const LABEL_CLEARANCE_PX = 34;

/**
 * A room's details, in two tabs. Room: type a name or pick a common one (each comes with a rule
 * of thumb, and rooms you live in are checked against code minimums). Floor: pick a finish and
 * which way it runs, with how much to order.
 */
export default function RoomMenu({
  room,
  measurements,
  anchor,
  container,
  floorsLayer,
  onRename,
  onFloor,
  onFloorsLayer,
  onClose,
  issuesFor,
}: RoomMenuProps) {
  // A named room is usually opened to work on its floor; an unnamed one is waiting for a name.
  const [tab, setTab] = useState<Tab>(room.name ? "floor" : "room");
  const [draft, setDraft] = useState(room.name ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  // Not when the menu opens (a click on a room shouldn't grab the keyboard), only when you
  // switch to the Room tab yourself, to name it.
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    if (tab === "room" && !room.name) inputRef.current?.focus();
    // Only when switching tabs: re-focusing as the name changes would fight the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const panelRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState({ width: MENU_WIDTH, height: 200 });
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
    candidates: [
      { dir: { x: 0, y: 1 }, distance: LABEL_CLEARANCE_PX },
      { dir: { x: 0, y: -1 }, distance: LABEL_CLEARANCE_PX },
    ],
  });

  const { interior, area } = measurements;
  const finish = room.floor;

  return (
    <div
      className={`absolute z-20 p-3 text-slate-700 ${POPOVER_SURFACE}`}
      ref={panelRef}
      style={{ left, top, width: MENU_WIDTH }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <RoomIcon size={20} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold text-slate-900">{room.name || "Room"}</div>
          <div className="font-hand text-sm text-slate-500">
            {interior ? `${formatFeetInches(interior.width)} × ${formatFeetInches(interior.depth)} · ` : ""}
            {Math.round(area).toLocaleString()} sq ft
          </div>
        </div>
      </div>

      <div role="tablist" className="mb-3 grid grid-cols-2 gap-0.5 rounded-xl bg-slate-100 p-0.5">
        {(["room", "floor"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`flex h-7 items-center justify-center gap-1.5 rounded-[10px] text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {t === "room" ? "Name" : "Floor"}
            {t === "floor" && finish && (
              <span className="font-normal text-slate-400">· {FLOOR_MATERIALS[finish.material].label}</span>
            )}
          </button>
        ))}
      </div>

      {tab === "room" ? (
        <NameTab
          room={room}
          draft={draft}
          setDraft={setDraft}
          inputRef={inputRef}
          onRename={onRename}
          onClose={onClose}
        />
      ) : (
        <FloorTab
          finish={finish}
          area={area}
          layer={floorsLayer}
          onFloor={(next) => {
            // Picking a floor while the layer's hidden would look like nothing happened.
            if (next && !floorsLayer.visible) onFloorsLayer({ visible: true });
            onFloor(next);
          }}
          onLayer={onFloorsLayer}
        />
      )}

      <IssueNotes issues={issuesFor(draft.trim() || room.name)} />
    </div>
  );
}

function NameTab({
  room,
  draft,
  setDraft,
  inputRef,
  onRename,
  onClose,
}: {
  room: Room;
  draft: string;
  setDraft: (name: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onRename: (name: string) => void;
  onClose: () => void;
}) {
  // Show advice for what's being typed, so picking a name teaches something right away.
  const preset = presetFor(draft) ?? presetFor(room.name);
  const commit = (name: string) => {
    setDraft(name);
    onRename(name);
  };
  return (
    <>
      <input
        ref={inputRef}
        value={draft}
        placeholder="Name this room"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onRename(draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            onRename(draft);
            onClose();
          } else if (e.key === "Escape") {
            setDraft(room.name ?? "");
            onClose();
          }
        }}
        className="mb-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-hand text-base uppercase text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-brand-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
      />

      {/* Keep focus in the name field while clicking a chip, so it doesn't blur and save twice. */}
      <div className="flex flex-wrap gap-1" onMouseDown={(e) => e.preventDefault()}>
        {ROOM_PRESETS.map((p) => (
          <Chip key={p.name} active={presetFor(draft)?.name === p.name} onClick={() => commit(p.name)} title={p.tip}>
            {p.name}
          </Chip>
        ))}
      </div>

      {preset && (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">{preset.tip}</p>
      )}
    </>
  );
}

function FloorTab({
  finish,
  area,
  layer,
  onFloor,
  onLayer,
}: {
  finish: FloorFinish | undefined;
  area: number;
  layer: LayerState;
  onFloor: (finish: FloorFinish | null) => void;
  onLayer: (patch: Partial<LayerState>) => void;
}) {
  const info = finish ? FLOOR_MATERIALS[finish.material] : null;
  const pick = (material: FloorMaterial | null) => {
    if (!material) return onFloor(null);
    if (material === finish?.material) return;
    // Keep the layout when switching between materials that have one.
    onFloor({
      material,
      layout: FLOOR_MATERIALS[material].directional ? finish?.layout : undefined,
      tileSize: material === "tile" ? DEFAULT_TILE_SIZE : undefined,
    });
  };
  const qty = finish ? orderQuantity(finish, area) : null;

  return (
    <>
      {layer.locked && (
        <LayerNote text="Floors are locked." action="Unlock" onAction={() => onLayer({ locked: false })} />
      )}
      {!layer.locked && !layer.visible && (
        <LayerNote text="Floors are hidden on the plan." action="Show" onAction={() => onLayer({ visible: true })} />
      )}

      <div className={`grid grid-cols-4 gap-1.5 ${layer.locked ? "pointer-events-none opacity-50" : ""}`}>
        {([null, ...MATERIAL_ORDER] as (FloorMaterial | null)[]).map((m) => {
          const active = (finish?.material ?? null) === m;
          return (
            <button
              key={m ?? "none"}
              onClick={() => pick(m)}
              disabled={layer.locked}
              title={m ? FLOOR_MATERIALS[m].blurb : "No floor finish"}
              aria-pressed={active}
              className={`group flex flex-col items-stretch gap-1 rounded-xl p-1 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                active ? "bg-brand-50 ring-1 ring-brand-500/40" : "hover:bg-slate-50"
              }`}
            >
              <FloorSwatch
                material={m}
                className={`h-8 w-full rounded-lg border bg-paper ${
                  active ? "border-brand-200 text-slate-700" : "border-slate-200 text-slate-400 group-hover:text-slate-600"
                }`}
              />
              <span className={`text-[10.5px] font-medium leading-tight ${active ? "text-brand-700" : "text-slate-600"}`}>
                {m ? FLOOR_MATERIALS[m].label : "None"}
              </span>
            </button>
          );
        })}
      </div>

      {finish && info && !layer.locked && (
        <div className="mt-3 space-y-2">
          {finish.material === "tile" && (
            <OptionRow label="Size">
              {TILE_SIZES.map((t) => (
                <Chip
                  key={t.id}
                  active={(finish.tileSize ?? DEFAULT_TILE_SIZE) === t.id}
                  onClick={() => onFloor({ ...finish, tileSize: t.id })}
                >
                  {t.label}
                </Chip>
              ))}
            </OptionRow>
          )}
          {info.directional && (
            <OptionRow label="Runs">
              {LAYOUTS.map((l) => (
                <Chip
                  key={l.id}
                  active={(finish.layout ?? "long") === l.id}
                  onClick={() => onFloor({ ...finish, layout: l.id })}
                  title={l.title}
                >
                  {l.label}
                </Chip>
              ))}
            </OptionRow>
          )}
        </div>
      )}

      {qty && finish && (
        <div className="mt-3 flex items-baseline justify-between rounded-xl bg-slate-50 px-2.5 py-2 text-xs">
          <span className="text-slate-500">
            {Math.round(qty.area).toLocaleString()} sq ft
            {qty.waste > 0 ? ` + ${Math.round(qty.waste * 100)}% for cuts` : ", poured to fit"}
          </span>
          {qty.waste > 0 && (
            <span className="font-semibold text-slate-800">Order {qty.order.toLocaleString()} sq ft</span>
          )}
        </div>
      )}

      <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-500">
        {info
          ? info.tip
          : "Pick what this floor is finished with. It's drawn the way a builder hatches it, and you'll get how much to order."}
      </p>
    </>
  );
}

function OptionRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 shrink-0 text-[11px] font-medium text-slate-400">{label}</span>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function LayerNote({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="mb-2.5 flex items-center justify-between rounded-xl bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
      {text}
      <button
        onClick={onAction}
        className="rounded-md px-1.5 py-0.5 font-semibold text-brand-600 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        {action}
      </button>
    </div>
  );
}
