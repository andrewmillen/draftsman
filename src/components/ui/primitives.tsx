"use client";

/**
 * Shared interface pieces: floating surfaces, tooltips, pill chips and icon buttons. Everything
 * that floats over the drawing uses the same white card, rounded corners and soft shadow.
 */

export const FLOATING_SURFACE = "rounded-2xl bg-white shadow-float";
export const POPOVER_SURFACE = "rounded-2xl bg-white shadow-pop animate-pop-in";

/** A dark tooltip with an optional keyboard shortcut, shown on hover or keyboard focus. */
export function Tooltip({
  label,
  shortcut,
  side = "bottom",
  align = "center",
  hidden = false,
  children,
}: {
  label: string;
  shortcut?: string;
  side?: "bottom" | "right" | "left" | "top";
  /** Above or below, "end" lines the tooltip up with its target's right edge: for targets near the edge of the window. */
  align?: "center" | "end";
  /** Keep the tooltip out of the way (e.g. while its target is being dragged). */
  hidden?: boolean;
  children: React.ReactNode;
}) {
  const across = align === "end" ? "right-0" : "left-1/2 -translate-x-1/2";
  const position =
    side === "right"
      ? "left-full top-1/2 ml-2.5 -translate-y-1/2"
      : side === "left"
        ? "right-full top-1/2 mr-2.5 -translate-y-1/2"
        : side === "top"
          ? `bottom-full mb-2 ${across}`
          : `top-full mt-2 ${across}`;
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        hidden={hidden}
        className={`pointer-events-none absolute z-50 flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-pop transition-opacity delay-0 group-hover/tip:opacity-100 group-hover/tip:delay-300 group-has-[:focus-visible]/tip:opacity-100 ${position}`}
      >
        {label}
        {shortcut && (
          <kbd className="rounded bg-white/15 px-1 font-sans text-[10px] font-semibold text-white/80">{shortcut}</kbd>
        )}
      </span>
    </span>
  );
}

/** A square icon button for toolbars. */
export function IconButton({
  label,
  shortcut,
  onClick,
  disabled,
  active,
  tone = "light",
  tooltipSide = "bottom",
  tooltipAlign = "center",
  children,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: "light" | "danger";
  tooltipSide?: "bottom" | "right" | "top";
  tooltipAlign?: "center" | "end";
  children: React.ReactNode;
}) {
  const tones = {
    light: active
      ? "bg-brand-50 text-brand-600"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:text-slate-300 disabled:hover:bg-transparent",
    danger: "text-slate-500 hover:bg-red-50 hover:text-red-600",
  };
  return (
    <Tooltip label={label} shortcut={shortcut} side={tooltipSide} align={tooltipAlign}>
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        className={`grid h-9 w-9 place-items-center rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${tones[tone]}`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** A rounded pill for picking one of a few options. */
export function Chip({
  active = false,
  disabled = false,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
        active
          ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500/40"
          : "bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:bg-transparent disabled:text-slate-300 disabled:ring-1 disabled:ring-slate-100"
      }`}
    >
      {children}
    </button>
  );
}

/** A labelled row inside a popover. */
export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-start gap-2">
      <span className="w-11 shrink-0 pt-1 text-[11px] font-medium text-slate-400">{label}</span>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

/** An on/off switch row, for menus. */
export function SwitchRow({
  icon,
  label,
  description,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-[11px] leading-snug text-slate-500">{description}</span>}
      </span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-brand-500" : "bg-slate-200"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-[18px]" : "translate-x-0.5"}`}
        />
      </span>
    </button>
  );
}
