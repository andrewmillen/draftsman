"use client";

import { usePlanStore } from "@/lib/store";
import {
  DOOR_STYLES,
  WINDOW_STYLES,
  doorCode,
  doorWidthOptions,
  isPair,
  nearestStandardWidth,
  nearestStandardWindowWidth,
  windowWidthOptions,
} from "@/lib/catalog";
import { formatFeetInches } from "@/lib/units";
import { DoorIcon, DoorStyleIcon, WallIcon, WindowIcon } from "./ui/Icons";
import { FLOATING_SURFACE } from "./ui/primitives";
import WidthChips from "./ui/WidthChips";
import { RailButton, type RailTool } from "./ToolRail";

const TOOLS: RailTool[] = [
  { id: "wall", label: "Wall", shortcut: "W", tip: "Draw walls", Icon: WallIcon },
  { id: "door", label: "Door", shortcut: "D", tip: "Add doors · press D again for the next type", Icon: DoorIcon },
  { id: "window", label: "Window", shortcut: "S", tip: "Add windows · press S again for the next type", Icon: WindowIcon },
];

/**
 * The building tools, floating at the right edge. Picking Door or Window opens a panel beside
 * the rail to choose what the next click places; it stays set until you change it. While a
 * placed one is selected, its own menu takes over, and changes made there carry to the next.
 */
export default function BuildRail() {
  const tool = usePlanStore((s) => s.tool);
  const setTool = usePlanStore((s) => s.setTool);
  const wallsLocked = usePlanStore((s) => s.layers.walls.locked);
  // A door or window you just placed has its own menu, which also sets the next one: step aside.
  const editingOne = usePlanStore((s) => s.selectedOpeningId !== null);

  return (
    <div className="absolute right-3 top-[72px] z-20 flex items-start gap-2">
      {tool === "door" && !editingOne && !wallsLocked && <DoorPanel />}
      {tool === "window" && !editingOne && !wallsLocked && <WindowPanel />}
      <nav aria-label="Building tools" className={`flex flex-col gap-0.5 p-1.5 ${FLOATING_SURFACE}`}>
        {TOOLS.map((t) => (
          <RailButton
            key={t.id}
            tool={t}
            active={tool === t.id}
            locked={wallsLocked}
            tooltipSide="left"
            onClick={() => setTool(t.id)}
          />
        ))}
      </nav>
    </div>
  );
}

function PanelShell({ title, cycleKey, children }: { title: string; cycleKey: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className={`w-[248px] p-3 text-slate-700 animate-pop-in ${FLOATING_SURFACE}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
        <span className="flex items-center gap-1 text-[11px] text-slate-400">
          <kbd className="rounded bg-slate-100 px-1.5 font-sans text-[10px] font-semibold text-slate-500">{cycleKey}</kbd>
          next type
        </span>
      </div>
      {children}
    </section>
  );
}

/** A grid of types to pick from, each drawn as its plan symbol. */
function TypeGrid<T extends string>({
  types,
  value,
  columns,
  onPick,
}: {
  types: { id: T; label: string; description: string }[];
  value: T;
  columns: 2 | 3;
  onPick: (id: T) => void;
}) {
  return (
    <div className={`grid gap-1 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {types.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            onClick={() => onPick(t.id)}
            aria-pressed={active}
            title={t.description}
            className={`flex flex-col items-center gap-0.5 rounded-xl px-1 pb-1.5 pt-1 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              active
                ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500/40"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <DoorStyleIcon style={t.id} size={34} />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** The "Width" heading, with its Tab shortcut. */
function WidthLabel() {
  return (
    <div className="mb-1.5 mt-3 flex items-center justify-between text-[11px] font-medium text-slate-400">
      Width
      <span className="flex items-center gap-1 font-normal">
        <kbd className="rounded bg-slate-100 px-1.5 font-sans text-[10px] font-semibold text-slate-500">Tab</kbd>
        next width
      </span>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 rounded-xl bg-slate-50 px-2.5 py-2 text-[11.5px] leading-snug text-slate-500">{children}</p>;
}

function DoorPanel() {
  const preset = usePlanStore((s) => s.openingPresets.door);
  const setDoorPreset = usePlanStore((s) => s.setDoorPreset);
  const style = DOOR_STYLES.find((s) => s.id === preset.style) ?? DOOR_STYLES[0];
  const cased = preset.style === "opening";
  const size = formatFeetInches(preset.widthIn / 12);

  return (
    <PanelShell title="Door to place" cycleKey="D">
      <TypeGrid
        types={DOOR_STYLES}
        value={preset.style}
        columns={3}
        onPick={(id) => setDoorPreset({ style: id, widthIn: nearestStandardWidth(id, preset.widthIn) })}
      />

      <WidthLabel />
      <div className="flex flex-wrap gap-1">
        <WidthChips options={doorWidthOptions(preset.style)} value={preset.widthIn} onPick={(w) => setDoorPreset({ widthIn: w })} />
      </div>

      <Note>
        {cased ? (
          <>
            <span className="font-semibold text-slate-700">{size} cased opening.</span> {style.description}
          </>
        ) : (
          <>
            <span className="font-semibold text-slate-700">
              {doorCode(preset.widthIn)} {style.label.toLowerCase()}
            </span>{" "}
            ({size} × 6&apos;-8&quot;). {style.description}
          </>
        )}
      </Note>
    </PanelShell>
  );
}

function WindowPanel() {
  const preset = usePlanStore((s) => s.openingPresets.window);
  const setWindowPreset = usePlanStore((s) => s.setWindowPreset);
  const style = WINDOW_STYLES.find((s) => s.id === preset.style) ?? WINDOW_STYLES[0];
  const pair = isPair({ kind: "window", windowStyle: preset.style, width: preset.widthIn / 12 });

  return (
    <PanelShell title="Window to place" cycleKey="S">
      <TypeGrid
        types={WINDOW_STYLES}
        value={preset.style}
        columns={3}
        onPick={(id) => setWindowPreset({ style: id, widthIn: nearestStandardWindowWidth(id, preset.widthIn) })}
      />

      <WidthLabel />
      <div className="flex flex-wrap gap-1">
        <WidthChips options={windowWidthOptions(preset.style)} value={preset.widthIn} onPick={(w) => setWindowPreset({ widthIn: w })} />
      </div>

      <Note>
        <span className="font-semibold text-slate-700">
          {formatFeetInches(preset.widthIn / 12)} {style.label.toLowerCase()}
          {pair ? " (a pair)" : ""}.
        </span>{" "}
        {style.description}
        <span className="mt-1.5 block">
          Every bedroom needs an <em>egress</em> window you could climb out of in a fire: 5.7 sq ft open, at least
          20&quot; wide, sill no higher than 44&quot;.
        </span>
      </Note>
    </PanelShell>
  );
}
