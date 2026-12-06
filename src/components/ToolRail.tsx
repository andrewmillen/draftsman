"use client";

import { usePlanStore } from "@/lib/store";
import type { Tool } from "@/lib/types";
import { LockIcon, MultiSelectIcon, SelectIcon } from "./ui/Icons";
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

/**
 * Picking things: floating at the left edge of the canvas. There's no Pan tool: drag the
 * background (or hold Space, or scroll) to move around from any tool.
 */
export default function ToolRail() {
  const tool = usePlanStore((s) => s.tool);
  const setTool = usePlanStore((s) => s.setTool);
  const wallsLocked = usePlanStore((s) => s.layers.walls.locked);

  return (
    <nav aria-label="Selection tools" className={`absolute left-3 top-[72px] z-20 flex flex-col gap-0.5 p-1.5 ${FLOATING_SURFACE}`}>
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
    </nav>
  );
}
