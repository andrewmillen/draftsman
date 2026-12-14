"use client";

import { useActiveFloor, usePlanStore } from "@/lib/store";
import type { Tool } from "@/lib/types";
import { EraserIcon, LockIcon, MultiSelectIcon, SelectIcon, SketchIcon, TrashIcon } from "./ui/Icons";
import { FLOATING_SURFACE, Tooltip } from "./ui/primitives";

export type RailTool = {
  id: Tool;
  label: string;
  shortcut: string;
  tip: string;
  Icon: (p: { size?: number }) => React.ReactNode;
};

/** One tool in a rail: icon over label, with a lock badge when its layer is locked. */
export function RailButton({
  tool,
  active,
  locked,
  lockedNote = "walls are locked",
  tooltipSide,
  onClick,
}: {
  tool: RailTool;
  active: boolean;
  locked: boolean;
  /** Why it's locked, for its tooltip. */
  lockedNote?: string;
  tooltipSide: "left" | "right";
  onClick: () => void;
}) {
  const { label, shortcut, tip, Icon } = tool;
  return (
    <Tooltip label={locked ? `${tip} (${lockedNote})` : tip} shortcut={shortcut} side={tooltipSide}>
      <button
        onClick={onClick}
        aria-pressed={active}
        className={`relative flex w-[60px] flex-col items-center gap-1 rounded-xl py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
          active ? "bg-brand-50 text-brand-600" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <span className={locked ? "opacity-40" : undefined}>
          <Icon size={22} />
        </span>
        {locked && (
          <span className="absolute right-2 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-white text-slate-500 shadow-sm">
            <LockIcon size={10} strokeWidth={2.25} />
          </span>
        )}
        <span className="text-[10.5px] font-semibold leading-none">{label}</span>
      </button>
    </Tooltip>
  );
}

const TOOLS: RailTool[] = [
  { id: "select", label: "Select", shortcut: "V", tip: "Select, move and name things", Icon: SelectIcon },
  { id: "multiselect", label: "Multi", shortcut: "⇧V", tip: "Drag a box to pick several things, then delete them", Icon: MultiSelectIcon },
];

const SKETCH_TOOL: RailTool = {
  id: "sketch",
  label: "Sketch",
  shortcut: "Q",
  tip: "Sketch a rough layout in red pencil, under the plan",
  Icon: SketchIcon,
};

/**
 * Picking things, and the sketching pencil: floating at the left edge of the canvas. There's no
 * Pan tool: drag the background (or hold Space, or scroll) to move around from any tool.
 */
export default function ToolRail() {
  const tool = usePlanStore((s) => s.tool);
  const setTool = usePlanStore((s) => s.setTool);
  const wallsLocked = usePlanStore((s) => s.layers.walls.locked);
  const sketchLocked = usePlanStore((s) => s.layers.sketch.locked);

  return (
    <div className="absolute left-3 top-[72px] z-20 flex items-start gap-2">
      <nav aria-label="Selection tools" className={`flex flex-col gap-0.5 p-1.5 ${FLOATING_SURFACE}`}>
        {TOOLS.map((t) => (
          <RailButton
            key={t.id}
            tool={t}
            active={tool === t.id}
            locked={wallsLocked && t.id === "multiselect"}
            tooltipSide="right"
            onClick={() => setTool(t.id)}
          />
        ))}
        <span role="separator" className="mx-2 my-1 h-px bg-slate-200" />
        <RailButton
          tool={SKETCH_TOOL}
          active={tool === "sketch"}
          locked={sketchLocked}
          lockedNote="the sketch is locked"
          tooltipSide="right"
          onClick={() => setTool("sketch")}
        />
      </nav>
      {tool === "sketch" && !sketchLocked && <SketchPanel />}
    </div>
  );
}

/** The pencil's options: draw or rub out, the sketch on its own, and starting over. */
function SketchPanel() {
  const mode = usePlanStore((s) => s.sketchMode);
  const setMode = usePlanStore((s) => s.setSketchMode);
  const view = usePlanStore((s) => s.sketchView);
  const setView = usePlanStore((s) => s.setSketchView);
  const clearSketch = usePlanStore((s) => s.clearSketch);
  const floor = useActiveFloor();
  const lines = floor.sketch?.length ?? 0;

  const modes = [
    { id: "pencil", label: "Pencil", Icon: SketchIcon },
    { id: "eraser", label: "Eraser", Icon: EraserIcon },
  ] as const;

  return (
    <section
      aria-label="Sketch"
      className={`w-[248px] p-3 text-slate-700 animate-pop-in ${FLOATING_SURFACE}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Sketch · {floor.name}</h2>
        <span className="flex items-center gap-1 text-[11px] text-slate-400">
          <kbd className="rounded bg-slate-100 px-1.5 font-sans text-[10px] font-semibold text-slate-500">Q</kbd>
          {mode === "pencil" ? "eraser" : "pencil"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {modes.map(({ id, label, Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              onClick={() => setMode(id)}
              aria-pressed={active}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 pb-1.5 pt-2 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                active ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500/40" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon size={24} />
              {label}
            </button>
          );
        })}
      </div>
      <div className="mb-1.5 mt-3 flex items-center justify-between text-[11px] font-medium text-slate-400">
        Show
        <span className="flex items-center gap-1 font-normal">
          <kbd className="rounded bg-slate-100 px-1.5 font-sans text-[10px] font-semibold text-slate-500">⇧Q</kbd>
          next
        </span>
      </div>
      <div className="flex gap-0.5 rounded-xl bg-slate-100 p-0.5">
        {SKETCH_VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            aria-pressed={view === v.id}
            title={v.tip}
            className={`flex-auto whitespace-nowrap rounded-[10px] px-2 py-1.5 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              view === v.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="mt-1 rounded-xl bg-slate-50 px-2.5 py-2 text-[11.5px] leading-snug text-slate-500">
        {mode === "pencil" ? (
          <>
            Draw freehand. Hold <Kbd>⇧</Kbd> to go straight: level, plumb or at 45°. Start on the end of a line to carry it on.
          </>
        ) : (
          <>Drag across lines to rub them out. Each line goes whole.</>
        )}
        <span className="mt-1.5 block">Each floor has its own, under the plan. Hide it under View → Layers.</span>
      </p>
      <button
        onClick={clearSketch}
        disabled={lines === 0}
        className="mt-2 flex h-8 w-full items-center justify-center gap-1.5 rounded-xl text-[12px] font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
      >
        <TrashIcon size={15} />
        Clear this floor&apos;s sketch
      </button>
    </section>
  );
}

const SKETCH_VIEWS = [
  { id: "plan", label: "Plan", tip: "The sketch under the plan" },
  { id: "through", label: "See-through", tip: "The plan dimmed, the sketch over it: trace it with any tool" },
  { id: "only", label: "Sketch", tip: "The sketch on its own, the rest of the plan hidden" },
] as const;

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded bg-slate-200/70 px-1 font-sans text-[10px] font-semibold text-slate-600">{children}</kbd>;
}
