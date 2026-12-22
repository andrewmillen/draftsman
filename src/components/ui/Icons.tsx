/**
 * Line icons for the interface: 24px grid, 1.75 stroke, rounded ends. The tool icons are drawn
 * as the plan symbols themselves (a hatched wall, a door swing, a window), so the toolbar
 * teaches the notation.
 */

type IconProps = { size?: number; className?: string; strokeWidth?: number };

function Svg({ size = 20, className, strokeWidth = 1.75, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const SelectIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 3.5 18 10.4l-5.4 1.6-2.5 5.5L5.5 3.5Z" />
  </Svg>
);

export const WallIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="8.5" width="19" height="7" rx="1" />
    <path d="M7 8.5 4.5 15.5M11.5 8.5 9 15.5M16 8.5l-2.5 7M20.5 8.5 18 15.5" strokeWidth={1.25} />
  </Svg>
);

/** A flight of steps from the side: the Stair tool. */
export const StairIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 20.5H7V16h4.5v-4.5H16V7h5.5" />
  </Svg>
);

export const DoorIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 19.5h4M19.5 19.5h2" />
    <path d="M6.5 19.5v-14" strokeWidth={2.25} />
    <path d="M6.5 5.5a14 14 0 0 1 13 14" strokeWidth={1.25} strokeDasharray="0" />
  </Svg>
);

export const WindowIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="8.5" width="19" height="7" rx="1" />
    <path d="M2.5 11h19M2.5 13h19" strokeWidth={1.25} />
  </Svg>
);

export const UndoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Svg>
);

export const RedoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Svg>
);

export const GridIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17" strokeWidth={1.25} />
  </Svg>
);

export const LayersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m12 3.5 8.5 4.75L12 13 3.5 8.25 12 3.5Z" />
    <path d="m3.5 12.5 8.5 4.75 8.5-4.75M3.5 16.25 12 21l8.5-4.75" />
  </Svg>
);

export const DimensionIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 12h17M3.5 8v8M20.5 8v8" />
    <path d="m2 13.5 3-3M19 13.5l3-3" strokeWidth={2} />
  </Svg>
);

/** A room with its name lettered in it: room labels. */
export const RoomLabelIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1" />
    <path d="M8.5 10.5h7M10 14h4" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const MinusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);

export const FitIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Svg>
);

/** A wall in two stretches, the joint between them dotted out, arrows closing it up. */
export const JoinWallsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 9.5h18v5H3z" />
    <path d="M12 9.5v5" strokeDasharray="1.5 2" />
    <path d="M6 5.5h4m-1.5-1.5L10 5.5 8.5 7M18 5.5h-4m1.5-1.5L14 5.5l1.5 1.5" />
  </Svg>
);

export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6.5h16M9.5 6.5V4.5h5v2M6 6.5l1 13h10l1-13M10 10.5v5.5M14 10.5v5.5" />
  </Svg>
);

export const FlipHorizontalIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v18" strokeDasharray="2 2.5" />
    <path d="M8.5 7 3.5 17h5V7ZM15.5 7l5 10h-5V7Z" />
  </Svg>
);

export const FlipVerticalIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12h18" strokeDasharray="2 2.5" />
    <path d="M7 8.5 17 3.5v5H7ZM7 15.5l10 5v-5H7Z" />
  </Svg>
);

/** The sun: the sun study. */
export const SunIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" />
  </Svg>
);

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const PlayIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />
  </Svg>
);

export const PauseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8.5 5.5v13M15.5 5.5v13" />
  </Svg>
);

/** Two arrows passing each other: turn a stair round, to climb the other way. */
export const ReverseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19" />
  </Svg>
);

export const CloudCheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.5 4.5 0 0 1-.5 9H7Z" />
    <path d="m9.5 13.5 2 2 3.5-3.5" />
  </Svg>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const SlidersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Svg>
);

export const BulbIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 18h5M10.5 21h3" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1v.1h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3Z" />
  </Svg>
);

export const RoomIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
    <path d="M3.5 13h7.5M11 13v7.5" />
  </Svg>
);

export const LogoMark = (p: IconProps) => (
  <Svg {...p}>
    {/* A drafting triangle. */}
    <path d="M4 20 20 4v16H4Z" />
    <path d="M11 16.5h5.5V11" />
  </Svg>
);

export const CompassIcon = (p: IconProps) => (
  <Svg {...p}>
    {/* A north arrow: a circle with a half-filled needle. */}
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 4.5 15 15l-3-2-3 2 3-10.5Z" />
    <path d="M12 4.5 9 15l3-2V4.5Z" fill="currentColor" />
  </Svg>
);

export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.75" />
  </Svg>
);

export const EyeOffIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.9 5.8A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.3 7.5A16.5 16.5 0 0 0 2.5 12s3.5 6.5 9.5 6.5c1.6 0 3-.4 4.3-1" />
    <path d="M10 10.1a2.75 2.75 0 0 0 3.9 3.9" />
    <path d="M3.5 3.5l17 17" />
  </Svg>
);

export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </Svg>
);

export const UnlockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7" />
  </Svg>
);

export const FloorIcon = (p: IconProps) => (
  <Svg {...p}>
    {/* Floorboards with staggered joints. */}
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v5M15 9.5v5M7 14.5v5" />
  </Svg>
);

export const MultiSelectIcon = (p: IconProps) => (
  <Svg {...p}>
    {/* A dashed selection box with the pointer at its corner. */}
    <path d="M3.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2M10.5 3.5h3M17 3.5h2A1.5 1.5 0 0 1 20.5 5v2M3.5 10.5v3M3.5 17v2A1.5 1.5 0 0 0 5 20.5h2M20.5 10.5v1" />
    <path d="M12 12l8.5 3.2-3.6 1.1-1.5 3.7L12 12Z" />
  </Svg>
);

/** Each door style or window type as it's drawn on a plan: what you'll get, in miniature. */
export function DoorStyleIcon({ style, size = 28, className }: { style: string; size?: number; className?: string }) {
  const thin = { strokeWidth: 1.1 };
  const arc = { strokeWidth: 1.1, opacity: 0.55 };
  const wall = { strokeWidth: 2.6 };
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" className={className} aria-hidden>
      {style === "single" && (
        <>
          <path d="M0.5 25h5M27.5 25h4" {...wall} />
          <path d="M5.5 25V3.5" />
          <path d="M5.5 3.5a21.5 21.5 0 0 1 21.5 21.5" {...arc} />
        </>
      )}
      {(style === "double" || style === "french") && (
        <>
          <path d="M0 25h2M30 25h2" {...wall} />
          <path d="M2 25V11M30 25V11" />
          <path d="M2 11a14 14 0 0 1 14 14M30 11a14 14 0 0 0-14 14" {...arc} />
          {style === "french" && <path d="M4 23.5v-11M28 23.5v-11" {...thin} />}
        </>
      )}
      {style === "pocket" && (
        <>
          <path d="M0.5 25h4M27.5 25h4" {...wall} />
          <path d="M4.5 23.2h14v3.6h-14Z" strokeDasharray="2 1.6" {...thin} />
          <path d="M15 25h12.5" strokeWidth={2.2} />
        </>
      )}
      {style === "slider" && (
        <>
          <path d="M0.5 25h3M28.5 25h3" {...wall} />
          <path d="M3.5 22.6h14.5v2.2H3.5ZM14 25.2h14.5v2.2H14Z" {...thin} />
          <path d="M6 18.5h7M11 16.5l2 2-2 2" {...arc} />
        </>
      )}
      {style === "opening" && (
        <>
          <path d="M0.5 25h5M26.5 25h5" {...wall} />
          <path d="M5.5 22v6M26.5 22v6" {...thin} />
          <path d="M5.5 22.5h21M5.5 27.5h21" strokeDasharray="2.2 1.8" {...thin} />
        </>
      )}
      {style === "garage" && (
        <>
          <path d="M0.5 25h2.5M29 25h2.5" {...wall} />
          <path d="M3 23.2h26v1.8H3Z" {...thin} />
          <path d="M3 21.5V6.5h26v15" strokeDasharray="2.2 1.8" {...arc} />
          <path d="M16 6.5V2.5" strokeDasharray="1.6 1.4" {...arc} />
        </>
      )}
      {style === "bifold" && (
        <>
          <path d="M0.5 25h3M28.5 25h3" {...wall} />
          <path d="M3.5 25l5.5-8.5L14.5 25M28.5 25L23 16.5 17.5 25" />
        </>
      )}
      {style !== "single" && style !== "double" && style !== "french" && style !== "slider" && style !== "pocket" && style !== "bifold" && style !== "garage" && style !== "opening" && (
        <>
          <path d="M0.5 25h5M26.5 25h5" {...wall} />
          <path d="M5.5 22.5h21M5.5 27.5h21M5.5 22.5v5M26.5 22.5v5" {...thin} />
        </>
      )}
      {style === "double-hung" && <path d="M5.5 24.4h21M5.5 25.6h21" {...thin} />}
      {style === "fixed" && <path d="M5.5 25h21" strokeWidth={1.4} />}
      {style === "sliding" && (
        <>
          <path d="M5.5 24h12M14.5 26h12" strokeWidth={1.4} />
        </>
      )}
      {style === "casement" && (
        <>
          <path d="M5.5 25h21" {...thin} />
          <path d="M5.5 22.5V1.5" strokeWidth={1.4} />
          <path d="M5.5 1.5a21 21 0 0 1 21 21" {...arc} strokeDasharray="2.4 2" />
        </>
      )}
      {style === "bay" && <path d="M5.5 25h4l4-8h5l4 8h4" strokeWidth={1.4} />}
    </svg>
  );
}

/** A bathtub seen from above: the Bath tool. */
export const FixtureIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="6.5" width="19" height="11" rx="1" />
    <rect x="4.75" y="8.5" width="14.5" height="7" rx="3.25" strokeWidth={1.25} />
    <circle cx="7.6" cy="12" r="0.9" strokeWidth={1.1} />
  </Svg>
);

/** A range's cooktop from above: the Appliances tool. */
export const ApplianceIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
    <path d="M3.5 7h17" strokeWidth={1.25} />
    <circle cx="8.5" cy="11.5" r="2" strokeWidth={1.25} />
    <circle cx="15.5" cy="11.5" r="2" strokeWidth={1.25} />
    <circle cx="8.5" cy="17" r="1.5" strokeWidth={1.25} />
    <circle cx="15.5" cy="17" r="1.5" strokeWidth={1.25} />
  </Svg>
);

/** A fireplace from the front: mantel, arched opening, a flame. The Fireplace tool. */
export const FireplaceIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 6.5h19" />
    <path d="M4.5 6.5v14M19.5 6.5v14M3 20.5h18" />
    <path d="M8 20.5v-6a4 4 0 0 1 8 0v6" strokeWidth={1.25} />
    <path d="M12 19.5c-1.6 0-2.2-1.1-2-2.2.2-.9 1-1.4 1.2-2.5.9.6 1.2 1.3 1.1 2 .5-.2.8-.6.9-1.1.6.6.9 1.3.8 2-.2 1.1-1 1.8-2 1.8z" strokeWidth={1.1} />
  </Svg>
);

/** An armchair from above: the Furniture tool. */
export const FurnitureIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5.5h16v13.5H4Z" />
    <path d="M4 5.5h16v3.5H4ZM4 9h3v10M20 9h-3v10" strokeWidth={1.25} />
  </Svg>
);

/** Each fixture as its plan symbol, for picking one. */
export function FixtureKindIcon({ kind, size = 28, className }: { kind: string; size?: number; className?: string }) {
  const thin = { strokeWidth: 1.1 };
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {kind === "toilet" && (
        <>
          <rect x="8" y="2.5" width="16" height="6" rx="1.2" />
          <path d="M11 8.5c-1.6 2.2-2.6 5.4-2.6 9 0 6.2 3.4 11.5 7.6 11.5s7.6-5.3 7.6-11.5c0-3.6-1-6.8-2.6-9" />
          <ellipse cx="16" cy="18.5" rx="4.6" ry="7.2" {...thin} />
        </>
      )}
      {kind === "vanity" && (
        <>
          <rect x="2.5" y="7.5" width="27" height="16" rx="1" />
          <ellipse cx="16" cy="16.5" rx="7.5" ry="4.8" {...thin} />
          <path d="M16 9.5v2.6" {...thin} />
        </>
      )}
      {kind === "pedestal-sink" && (
        <>
          <path d="M5.5 6.5h21v8.5c0 6.5-4.2 10.5-10.5 10.5S5.5 21.5 5.5 15Z" />
          <ellipse cx="16" cy="16.8" rx="7.6" ry="5.6" {...thin} />
          <path d="M16 8.5v4" {...thin} />
        </>
      )}
      {kind === "tub" && (
        <>
          <rect x="2" y="7.5" width="28" height="17" rx="1" />
          <rect x="4.5" y="10" width="23" height="12" rx="5" {...thin} />
          <circle cx="8" cy="16" r="1.2" {...thin} />
        </>
      )}
      {kind === "freestanding" && (
        <>
          <rect x="1.5" y="8" width="29" height="16" rx="7.5" />
          <rect x="4" y="10.5" width="24" height="11" rx="5.5" {...thin} />
          <circle cx="16" cy="16" r="1.1" {...thin} />
        </>
      )}
      {kind === "shower" && (
        <>
          <rect x="4.5" y="4.5" width="23" height="23" rx="1" />
          <path d="M4.5 4.5l23 23M27.5 4.5l-23 23" {...thin} opacity={0.55} />
          <circle cx="16" cy="16" r="1.8" {...thin} />
        </>
      )}
      {kind === "sink" && (
        <>
          <path d="M1.5 6.5h29M1.5 25.5h29" {...thin} opacity={0.55} />
          <rect x="3.5" y="10" width="11.5" height="12.5" rx="2" />
          <rect x="17" y="10" width="11.5" height="12.5" rx="2" />
          <circle cx="9.25" cy="16.25" r="1" {...thin} />
          <circle cx="22.75" cy="16.25" r="1" {...thin} />
          <path d="M16 6.5v2.5" {...thin} />
        </>
      )}
      {kind === "farmhouse-sink" && (
        <>
          <path d="M1.5 6.5h29" {...thin} opacity={0.55} />
          <rect x="4" y="9" width="24" height="17" rx="1" />
          <rect x="6.5" y="11" width="19" height="11.5" rx="2" {...thin} />
          <circle cx="16" cy="16.75" r="1" {...thin} />
        </>
      )}
      {kind === "range-cooker" && (
        <>
          <rect x="2.5" y="5" width="27" height="20" rx="1" />
          <path d="M2.5 8.5h27M5 28h22M5 25v3M27 25v3" {...thin} />
          <circle cx="10" cy="16.5" r="4.5" {...thin} />
          <circle cx="22" cy="16.5" r="4.5" {...thin} />
        </>
      )}
      {kind === "range" && (
        <>
          <rect x="3.5" y="3.5" width="25" height="25" rx="1" />
          <path d="M3.5 7.5h25" {...thin} />
          <circle cx="10" cy="13.5" r="3.2" {...thin} />
          <circle cx="22" cy="13.5" r="3.2" {...thin} />
          <circle cx="10" cy="23" r="3.2" {...thin} />
          <circle cx="22" cy="23" r="3.2" {...thin} />
        </>
      )}
      {kind === "fridge" && (
        <>
          <rect x="4.5" y="3.5" width="23" height="25" rx="1" />
          <path d="M4.5 24.5h23" {...thin} />
          <path d="M11 14.5h10" {...thin} />
        </>
      )}
      {kind === "bar-fridge" && (
        <>
          <rect x="7.5" y="8.5" width="17" height="19" rx="1" strokeDasharray="3 2.2" />
          <path d="M7.5 12.5h17" {...thin} />
          <path d="M20.5 15.5v6" {...thin} />
        </>
      )}
      {kind === "dishwasher" && (
        <>
          <rect x="5.5" y="4.5" width="21" height="23" rx="1" strokeDasharray="3 2.2" />
          <path d="M5.5 23.5h21" {...thin} />
        </>
      )}
      {kind === "island" && (
        <>
          <rect x="2" y="8" width="28" height="16" rx="1" />
          <rect x="4.5" y="10.5" width="23" height="11" {...thin} strokeDasharray="2.4 1.8" />
        </>
      )}
      {(kind === "washer" || kind === "dryer") && (
        <>
          <rect x="4.5" y="4.5" width="23" height="23" rx="1" />
          <path d="M4.5 9h23" {...thin} />
          {kind === "washer" ? <circle cx="16" cy="18.25" r="6" {...thin} /> : <rect x="10" y="12.5" width="12" height="11.5" rx="1.5" {...thin} />}
        </>
      )}
      {kind === "bed" && (
        <>
          <rect x="5.5" y="2.5" width="21" height="27" rx="1" />
          <rect x="7.5" y="4.5" width="7.5" height="4.5" rx="1.5" {...thin} />
          <rect x="17" y="4.5" width="7.5" height="4.5" rx="1.5" {...thin} />
          <path d="M5.5 12.5h21M5.5 15.5l21-3" {...thin} />
        </>
      )}
      {kind === "nightstand" && (
        <>
          <rect x="7.5" y="8.5" width="17" height="15" rx="1" />
          <circle cx="16" cy="16" r="3.5" {...thin} />
        </>
      )}
      {kind === "dresser" && (
        <>
          <rect x="2.5" y="10" width="27" height="12" rx="1" />
          <path d="M16 10v12" {...thin} />
        </>
      )}
      {kind === "sofa" && (
        <>
          <rect x="1.5" y="8" width="29" height="16" rx="2" />
          <path d="M1.5 12.5h29M5.5 12.5V24M26.5 12.5V24M16 12.5V24" {...thin} />
        </>
      )}
      {kind === "armchair" && (
        <>
          <rect x="6" y="6.5" width="20" height="19" rx="2" />
          <path d="M6 11h20M10 11v14.5M22 11v14.5" {...thin} />
        </>
      )}
      {kind === "coffee-table" && <rect x="3.5" y="10.5" width="25" height="11" rx="1" />}
      {kind === "dining-table" && (
        <>
          <rect x="6.5" y="9" width="19" height="14" rx="1" />
          <path d="M9.5 9V5.5h5V9M17.5 9V5.5h5V9M9.5 23v3.5h5V23M17.5 23v3.5h5V23" {...thin} />
        </>
      )}
      {kind === "round-table" && (
        <>
          <circle cx="16" cy="16" r="8" />
          <path d="M13.5 8V4.5h5V8M13.5 24v3.5h5V24M8 13.5H4.5v5H8M24 13.5h3.5v5H24" {...thin} />
        </>
      )}
      {kind === "car" && (
        <>
          <path d="M11.5 29.5h9a3 3 0 0 0 3-3V8.5c0-3.5-2.5-6-7.5-6s-7.5 2.5-7.5 6v18a3 3 0 0 0 3 3Z" />
          <path d="M10.5 10.5h11l-1.8 4.5v8l1.3 3H11l1.3-3v-8Z" {...thin} />
          <path d="M8.5 11.5 6.5 12.5v1.5l2-.5M23.5 11.5l2 1v1.5l-2-.5" {...thin} />
        </>
      )}
      {kind === "ev-charger" && (
        <>
          <path d="M2 4.5h28" strokeWidth={2.6} opacity={0.35} />
          <rect x="9.5" y="6" width="13" height="8" rx="1.5" />
          <path d="M16.8 7.4 14.4 10.4h3.2l-2.4 3" {...thin} />
          <path d="M22.5 11c3.5 0 5 2.5 5 5.5 0 4-3 6-6.5 6s-5.5 1.5-5.5 4 2 3.5 4.5 3.5" {...thin} />
          <rect x="18" y="26.5" width="4" height="4" rx="1" {...thin} />
        </>
      )}
      {kind === "desk" && (
        <>
          <rect x="3.5" y="4.5" width="25" height="12" rx="1" />
          <rect x="11.5" y="14.5" width="9" height="9" rx="2" {...thin} />
        </>
      )}
      {(kind === "grand-piano" || kind === "upright-piano") && (
        <>
          <path d="M7 27.5h18V21c0-3.6-5.6-4.6-7.2-8.4C16.6 9.6 15.6 4.5 11 4.5c-2.6 0-4 1.6-4 4Z" />
          <path d="M7 24h18M10 24v3.5M13 24v3.5M16 24v3.5M19 24v3.5M22 24v3.5" {...thin} />
        </>
      )}
      {kind === "desk-l" && (
        <>
          <path d="M3.5 4.5h25v10h-15v13h-10z" />
          <rect x="16" y="15" width="8" height="8" rx="2" {...thin} />
        </>
      )}
      {kind === "tree" && (
        <>
          <path d={scallopPath(16, 16, 12.5, 10)} />
          <circle cx="16" cy="16" r="1.6" {...thin} />
          <path d="M16 14.4V8.5M17.5 16.8l4.6 3M14.5 16.8l-4.6 3M17.4 15.2l4.6-2.6" {...thin} />
        </>
      )}
      {kind === "shrub" && (
        <>
          <path d={scallopPath(16, 16, 9.5, 12)} />
          <path d={scallopPath(16, 16, 5, 7)} {...thin} opacity={0.6} />
        </>
      )}
      {kind === "bookshelf" && (
        <>
          <rect x="2.5" y="11" width="27" height="10" rx="0.5" />
          <path d="M11.5 11v10M20.5 11v10" {...thin} />
        </>
      )}
      {kind === "fireplace" && (
        <>
          <rect x="3" y="4" width="26" height="12" fill="currentColor" fillOpacity={0.12} />
          <path d="M9.5 16l2.5-7h8l2.5 7" {...thin} fill="white" />
          <path d="M6 16v10h20V16" {...thin} />
        </>
      )}
      {kind === "inglenook" && (
        <>
          <path d="M2 4h28v22h-6V10H8v16H2z" fill="currentColor" fillOpacity={0.12} />
          <path d="M2 4h28v22h-6V10H8v16H2z" />
          <rect x="8.5" y="11" width="3.5" height="13" {...thin} />
          <rect x="20" y="11" width="3.5" height="13" {...thin} />
          <rect x="13.5" y="11.5" width="5" height="4" {...thin} />
          <path d="M6 23.5h20" {...thin} strokeDasharray="2 1.5" />
        </>
      )}
      {kind === "corner-fireplace" && (
        <>
          <path d="M4 4h22L4 26z" fill="currentColor" fillOpacity={0.12} />
          <path d="M4 4h22L4 26z" />
          <path d="M19 11l-5-1-4 4 1 5z" {...thin} fill="white" />
          <path d="M22.5 7.5l5.5 5.5L13 28l-5.5-5.5" {...thin} />
        </>
      )}
      {kind === "wood-stove" && (
        <>
          <rect x="5" y="3" width="22" height="26" {...thin} strokeDasharray="2 2" />
          <rect x="10" y="7" width="12" height="13" rx="1.5" />
          <circle cx="16" cy="10.5" r="2" {...thin} />
          <path d="M11.5 18h9" {...thin} />
        </>
      )}
      {kind === "gas-fireplace" && (
        <>
          <rect x="2.5" y="11" width="27" height="10" rx="0.5" />
          <path d="M4.5 18.5h23" {...thin} />
          <path d="M4.5 13v5.5M27.5 13v5.5" {...thin} />
        </>
      )}
      {kind === "post" && (
        <>
          <rect x="9" y="9" width="14" height="14" rx="0.5" />
          <path d="M9 9l14 14M23 9L9 23" {...thin} />
        </>
      )}
      {kind === "steel-column" && <circle cx="16" cy="16" r="6" fill="currentColor" />}
      {kind === "concrete-column" && (
        <>
          <rect x="7" y="7" width="18" height="18" rx="0.5" fill="currentColor" fillOpacity={0.12} />
          <Stipple />
        </>
      )}
      {kind === "round-column" && (
        <>
          <circle cx="16" cy="16" r="9.5" fill="currentColor" fillOpacity={0.12} />
          <Stipple />
        </>
      )}
      {kind === "stair" && (
        <>
          <rect x="2" y="10" width="28" height="12" rx="0.5" />
          <path d="M6 10v12M10 10v12M14 10v12M18 10v12M22 10v12M26 10v12" {...thin} />
        </>
      )}
      {(kind === "stair-l" || kind === "stair-winder") && (
        <>
          <path d="M4 4h24v9H13v15H4z" />
          <path d="M17 4v9M21 4v9M25 4v9M4 17h9M4 21h9M4 25h9" {...thin} />
          {kind === "stair-l" ? <path d="M13 4v9H4" {...thin} /> : <path d="M13 4v9H4M13 13 4 7.8M13 13 7.8 4" {...thin} />}
        </>
      )}
      {kind === "stair-spiral" && (
        <>
          <circle cx="16" cy="16" r="12.5" />
          <circle cx="16" cy="16" r="1.6" fill="currentColor" />
          <path d="M3.5 16h11M16 3.5v11M17.6 16h10.9M7.2 7.2l7.6 7.6M24.8 7.2l-7.6 7.6M7.2 24.8l7.6-7.6" {...thin} />
        </>
      )}
      {kind === "stair-u" && (
        <>
          <rect x="5" y="3" width="22" height="26" rx="0.5" />
          <path d="M16 11v18" />
          <path d="M5 11h22M5 15.5h22M5 20h22M5 24.5h22" {...thin} />
        </>
      )}
    </svg>
  );
}

/** A few dots and a stone: concrete, in an icon. */
function Stipple() {
  return (
    <g fill="currentColor" stroke="none">
      {[
        [12, 12],
        [19, 11.5],
        [15.5, 16],
        [11.5, 19.5],
        [20, 19],
        [16.5, 21.5],
        [21, 15],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={0.9} />
      ))}
      <path d="M13 14.5l1.8-.6-.6 1.7z" />
    </g>
  );
}

/** A short run of wall seen from above, drawn in its material: the Wall tool's types. */
export function WallBuildIcon({ build, size = 30 }: { build: string; size?: number }) {
  const thin = { strokeWidth: 1 };
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {build === "interior" && (
        <>
          <rect x="3" y="13.5" width="26" height="5" />
          <path d="M3 21.5h26" {...thin} strokeDasharray="1.5 2.5" opacity={0.6} />
          <path d="M3 10.5h26" {...thin} strokeDasharray="1.5 2.5" opacity={0.6} />
        </>
      )}
      {(build === "framed" || build === "wall") && (
        <>
          <rect x="3" y="12" width="26" height="8" fill="currentColor" fillOpacity={0.12} />
          <path d="M6 20l8-8M11 20l8-8M16 20l8-8M21 20l8-8M3 17l5-5" {...thin} opacity={0.6} />
        </>
      )}
      {build === "concrete" && (
        <>
          <rect x="3" y="10.5" width="26" height="11" fill="currentColor" fillOpacity={0.12} />
          <g fill="currentColor" stroke="none">
            {[[6, 13], [10, 18.5], [14, 14], [18.5, 19], [22, 13.5], [26, 18], [8, 16], [24, 16]].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r={0.9} />
            ))}
            <path d="M16.5 15.5l1.8-.6-.6 1.7z" />
          </g>
        </>
      )}
      {build === "brick" && (
        <>
          <rect x="3" y="11" width="26" height="10" fill="currentColor" fillOpacity={0.12} />
          <path d="M3 14l3-3M3 18l7-7M4.5 21l10-10M8.5 21l10-10M12.5 21l10-10M16.5 21l10-10M20.5 21l8.5-8.5M24.5 21l4.5-4.5" {...thin} opacity={0.6} />
        </>
      )}
      {build === "stone" && (
        <>
          <rect x="3" y="9.5" width="26" height="13" fill="currentColor" fillOpacity={0.12} />
          <g {...thin} opacity={0.75}>
            <path d="M4.5 11.2h6.2l.6 4.3-1 .9H4.8z" />
            <path d="M12.8 11.1h6l-.4 4.8h-5z" />
            <path d="M20.4 11.3h7.2l-.3 4.4-6.4.4z" />
            <path d="M4.7 18.1h4.6l.7 3H4.6z" />
            <path d="M11.8 17.6h7.4l-.6 3.4h-6.6z" />
            <path d="M20.9 17.8l6.6-.1.1 3.2h-7.4z" />
          </g>
        </>
      )}
      {build === "half" && <rect x="3" y="13" width="26" height="6" {...thin} />}
      {build === "fence" && (
        <>
          <path d="M3 16h26" />
          {[4, 16, 28].map((x) => (
            <rect key={x} x={x - 1.6} y="14.4" width="3.2" height="3.2" fill="currentColor" stroke="none" />
          ))}
        </>
      )}
      {build === "line" && <path d="M3 16h26" strokeDasharray="4.5 3" />}
      {build === "column" && (
        <>
          <rect x="9" y="9" width="14" height="14" rx="0.5" />
          <path d="M9 9l14 14M23 9L9 23" {...thin} />
        </>
      )}
    </svg>
  );
}

/** A counter run turning a corner, seen from above: the Counter tool. */
export const CounterIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 3.5h17v6.5h-10.5v10.5h-6.5Z" />
    <path d="M10 10l-6.5-6.5" strokeWidth={1.1} opacity={0.5} />
  </Svg>
);

/** Each kind of run, from above: base cabinets solid, uppers dashed, an island on its own; then a closet's. */
export function CounterKindIcon({ kind, size = 28, className }: { kind: string; size?: number; className?: string }) {
  const thin = { strokeWidth: 1.1 };
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {/* The walls they run along. */}
      {(kind === "rod" || kind === "shelves" || kind === "tall") && <path d="M2 2.5h28" strokeWidth={2.6} opacity={0.35} />}
      {(kind === "base" || kind === "upper") && <path d="M2 2.5h28M2.5 2v28" strokeWidth={2.6} opacity={0.35} />}
      {kind === "base" && <path d="M3.5 3.5h26v8.5H12v17.5H3.5Z" />}
      {kind === "rod" && (
        <>
          <path d="M3.5 10.5h26" />
          <path d="M8 5.5v10M12 6v10M16 5.5v10M20.5 5.2l-.8 10M25 5.5v10" {...thin} />
        </>
      )}
      {kind === "shelves" && (
        <>
          <path d="M3.5 4.5h26v10h-26Z" />
          <path d="M3.5 12.2h26M12 4.5v10M20.5 4.5v10" {...thin} />
        </>
      )}
      {kind === "tall" && (
        <>
          <path d="M3.5 4.5h26v13h-26Z" />
          <path d="M16.5 4.5v13M3.5 4.5l13 13M16.5 4.5l-13 13M16.5 4.5l13 13M29.5 4.5l-13 13" {...thin} />
        </>
      )}
      {kind === "upper" && <path d="M29.5 3.5v5.5H9v20.5H3.5" strokeDasharray="3 2.2" />}
      {kind === "island" && (
        <>
          <rect x="3" y="9" width="26" height="14" rx="1" />
          <path d="M5.5 11.5h21v9h-21Z" {...thin} strokeDasharray="2.4 1.8" />
        </>
      )}
    </svg>
  );
}

/** A revision cloud: the scalloped outline architects draw around something to look at. */
export const RevisionCloudIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 7a2.2 2.2 0 0 1 4-1 2.2 2.2 0 0 1 4 0 2.2 2.2 0 0 1 4 1 2.2 2.2 0 0 1 1 4 2.2 2.2 0 0 1 0 4 2.2 2.2 0 0 1-2 3 2.2 2.2 0 0 1-4 0 2.2 2.2 0 0 1-4 0 2.2 2.2 0 0 1-4-1 2.2 2.2 0 0 1-1-4 2.2 2.2 0 0 1 0-4 2.2 2.2 0 0 1 2-2Z" />
  </Svg>
);

export const StarIcon = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p}>
    <path
      d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z"
      fill={filled ? "currentColor" : "none"}
    />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Svg>
);

export const GridViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  </Svg>
);

export const ListViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6.5h11M9 12h11M9 17.5h11" />
    <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" strokeWidth={2.6} />
  </Svg>
);

export const MoreIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={2.8} />
  </Svg>
);

export const CopyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
  </Svg>
);

/** Scissors: cut. */
export const ScissorsIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6.5" cy="7" r="2.5" />
    <circle cx="6.5" cy="17" r="2.5" />
    <path d="M8.6 8.4 19.5 17M8.6 15.6 19.5 7" />
  </Svg>
);

export const PencilIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15.5 4.5 19.5 8.5 9 19H5v-4L15.5 4.5Z" />
    <path d="m13.5 6.5 4 4" />
  </Svg>
);

/** A box with a lid: the archive. */
export const ArchiveIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 5h17v4h-17zM5 9v10h14V9M10 13h4" />
  </Svg>
);

/** An arrow up out of a box: bring back from the archive. */
export const RestoreIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 13v6h14v-6M12 15V4M8 8l4-4 4 4" />
  </Svg>
);

/** An arrow down into a tray: save a copy as a file. */
export const DownloadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 14v5h14v-5M12 4v11M8 11l4 4 4-4" />
  </Svg>
);

/** A sheet with an arrow coming into it: bring in a plan file. */
export const ImportIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 4h6l4 4v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-3M15 4v4h4M3 12h9M9 9l3 3-3 3" />
  </Svg>
);

export const OpenIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13.5 4.5h6v6M19.5 4.5 11 13" />
    <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </Svg>
);

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" />
  </Svg>
);

export const InfoIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8h.01" />
  </Svg>
);

/** A scalloped ring (a tree's canopy or a shrub from above) as an SVG path. */
export function scallopPath(cx: number, cy: number, r: number, lobes: number): string {
  const pts = Array.from({ length: lobes }, (_, i) => {
    const t = (i / lobes) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r] as const;
  });
  const chord = 2 * r * Math.sin(Math.PI / lobes);
  const bulge = (chord / 2) * 1.08;
  const f = (n: number) => n.toFixed(2);
  return `M${f(pts[0][0])} ${f(pts[0][1])}${pts
    .map((_, i) => {
      const [x, y] = pts[(i + 1) % lobes];
      return `A${f(bulge)} ${f(bulge)} 0 0 1 ${f(x)} ${f(y)}`;
    })
    .join("")}Z`;
}

/** A patio off the house, paved: the Patio tool. */
export const PatioIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 3.5h19" strokeWidth={2.4} opacity={0.35} />
    <path d="M4 6.5h16v13H4Z" />
    <path d="M4 11h16M4 15.5h16M10 6.5V11M16 11v4.5M10 15.5v4" strokeWidth={1.1} />
  </Svg>
);

/** A tree from above, its canopy and trunk: the Landscape tool. */
export const LandscapeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d={scallopPath(12, 12, 8.2, 9)} />
    <circle cx="12" cy="12" r="1.3" strokeWidth={1.25} />
    <path d="M12 10.7V7M13.2 12.6l3 2M10.8 12.6l-3 2" strokeWidth={1.1} />
  </Svg>
);

/** A garage's front, its overhead door shut: the Garage tool. */
export const GarageIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 10.5 12 4l9 6.5V20H3Z" />
    <path d="M6.5 20v-7.5h11V20" />
    <path d="M6.5 15h11M6.5 17.5h11" strokeWidth={1.1} />
  </Svg>
);

/** A car from above: the Cars layer. */
export const CarIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8.5 21.5h7a2.5 2.5 0 0 0 2.5-2.5V7c0-2.6-2-4.5-6-4.5S6 4.4 6 7v12a2.5 2.5 0 0 0 2.5 2.5Z" />
    <path d="M8 8.5h8l-1.3 3.2v5.3l1 2.2H8.3l1-2.2v-5.3Z" strokeWidth={1.1} />
  </Svg>
);

/** Each patio, deck, porch or path, from above, for picking one. */
export function OutdoorKindIcon({ kind, size = 28, className }: { kind: string; size?: number; className?: string }) {
  const thin = { strokeWidth: 1.1 };
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {kind !== "path" && <path d="M2 3h28" strokeWidth={2.6} opacity={0.35} />}
      {kind === "patio" && (
        <>
          <rect x="4" y="5.5" width="24" height="22" />
          <path d="M4 11h24M4 16.5h24M4 22h24M12 5.5V11M20 11v5.5M12 16.5V22M20 22v5.5" {...thin} />
        </>
      )}
      {kind === "deck" && (
        <>
          <rect x="4" y="5.5" width="24" height="22" />
          <path d="M4 9.2h24M4 12.9h24M4 16.6h24M4 20.3h24M4 24h24M15 5.5v3.7M21 12.9v3.7M10 20.3v3.7" {...thin} />
        </>
      )}
      {kind === "porch" && (
        <>
          <rect x="3" y="5.5" width="26" height="16" />
          <path d="M3 9.5h26M3 13.5h26M3 17.5h26" {...thin} opacity={0.6} />
          <rect x="4.2" y="17.8" width="2.8" height="2.8" fill="currentColor" stroke="none" />
          <rect x="25" y="17.8" width="2.8" height="2.8" fill="currentColor" stroke="none" />
          <path d="M1.5 4.5v19h29v-19" {...thin} strokeDasharray="2.4 1.8" />
        </>
      )}
      {kind === "bed" && (
        <>
          <path d="M4 5.5h24v9c0 7-6 12.5-13 12.5H4Z" />
          <path d={scallopPath(11, 12.5, 4, 7)} {...thin} />
          <path d={scallopPath(19.5, 15, 3.2, 6)} {...thin} />
          <path d="M8 21.5l1.4-.6M13 23l1.2.5M19.5 21.5l.9-1M6.5 17l1-.8M24.5 9l.8.9M15.5 8l1.3-.2" {...thin} opacity={0.6} />
        </>
      )}
      {kind === "path" && (
        <>
          <path d="M3 24.5l8.5-9.5h17.5" />
          <path d="M7 29l8-9h14" />
          <path d="M6.6 21l3.3 3M11.3 15.2l1.7 4.7M18 15v5M24 15v5" {...thin} />
        </>
      )}
    </svg>
  );
}

/** The Sketch tool: a pencil, and the loose line it's just drawn. */
export const SketchIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16.5 3.5 20 7l-9 9-4.2 1.1L8 13l8.5-9.5Z" />
    <path d="m14.5 5.7 3.5 3.5" />
    <path d="M3 20.5c1.6-1.3 3-1.6 4.3-.9 1.4.8 2.6.9 4.2-.2 1.3-.9 2.6-1 4.3-.3" strokeWidth={1.5} />
  </Svg>
);

/** A block eraser, tipped over. */
export const EraserIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m13.8 4.2 6 6a1.5 1.5 0 0 1 0 2.1L12 20H7.5l-3.3-3.3a1.5 1.5 0 0 1 0-2.1l9.5-9.5a1.5 1.5 0 0 1 2.1 0Z" />
    <path d="m8.8 9.2 8 8M12 20h8" />
  </Svg>
);

/** The Text tool: a lettered A over a baseline. */
export const TextIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 17 12 5l5.5 12M8.6 12.5h6.8" />
    <path d="M4 20.5h16" strokeWidth={1.25} />
  </Svg>
);
