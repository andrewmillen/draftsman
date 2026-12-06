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
      {style === "opening" && (
        <>
          <path d="M0.5 25h5M26.5 25h5" {...wall} />
          <path d="M5.5 22v6M26.5 22v6" {...thin} />
          <path d="M5.5 22.5h21M5.5 27.5h21" strokeDasharray="2.2 1.8" {...thin} />
        </>
      )}
      {style !== "single" && style !== "double" && style !== "french" && style !== "pocket" && style !== "opening" && (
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

export const PencilIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15.5 4.5 19.5 8.5 9 19H5v-4L15.5 4.5Z" />
    <path d="m13.5 6.5 4 4" />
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
