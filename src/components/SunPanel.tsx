"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useActiveFloor, usePlanStore } from "@/lib/store";
import {
  EQUINOX_MARCH,
  EQUINOX_SEPTEMBER,
  SITES,
  SOLSTICE_DECEMBER,
  SOLSTICE_JUNE,
  compassName,
  formatClock,
  formatDay,
  latitudeSite,
  litRooms,
  sunPatches,
  today,
  type Site,
} from "@/lib/sun";
import { useSun } from "@/lib/useSun";
import { ChevronDownIcon, CloseIcon, PauseIcon, PlayIcon, SearchIcon, SunIcon } from "./ui/Icons";
import { Chip, FLOATING_SURFACE, IconButton, POPOVER_SURFACE } from "./ui/primitives";

/** How fast a played day goes by: minutes of sun per second of watching. */
const PLAY_MINUTES_PER_SECOND = 100;
/** What the study takes as read, heights not being drawn yet. */
const ASSUMED =
  "Taken as read: 8' ceilings; windows from 3' to 6'-8\" off the floor (picture and bay windows from 2'); French doors and open doorways let light in, other doors are shut; no eaves, trees or neighbors in the way.";
const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** "the kitchen", "the kitchen and the hall", "the kitchen, the hall and 2 more". */
function listRooms(names: string[]): string {
  const said = names.map((n) => (n === "an unnamed room" ? n : `the ${n.toLowerCase()}`));
  if (said.length <= 1) return said[0] ?? "";
  if (said.length <= 3) return `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
  return `${said.slice(0, 2).join(", ")} and ${said.length - 2} more`;
}

/**
 * The sun study's controls, floating over the foot of the drawing while it's on: where the house
 * is, the day, and the time, which can be dragged through or played from sunrise to sunset.
 */
export default function SunPanel() {
  const sun = useSun();
  const floor = useActiveFloor();
  const northAngle = usePlanStore((s) => s.northAngle);
  const toggleSun = usePlanStore((s) => s.toggleSun);
  const setSunStudy = usePlanStore((s) => s.setSunStudy);
  const setSite = usePlanStore((s) => s.setSite);
  const [playing, setPlaying] = useState(false);
  const [picking, setPicking] = useState(false);

  // Playing: the day runs from sunrise to sunset, over and over, until paused.
  const span = sun ? { rise: sun.rise, set: sun.set } : null;
  const spanRef = useRef(span);
  useEffect(() => {
    spanRef.current = span;
  });
  const on = sun !== null;
  useEffect(() => {
    if (!playing || !on) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const range = spanRef.current;
      if (range) {
        const state = usePlanStore.getState();
        const at = Math.min(range.set, Math.max(range.rise, state.sunStudy.minutes));
        const next = at + ((now - last) / 1000) * PLAY_MINUTES_PER_SECOND;
        state.setSunStudy({ minutes: next >= range.set ? range.rise : next });
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, on]);

  const rooms = useMemo(
    () => (sun ? litRooms(floor, sunPatches(floor, sun.position, northAngle, sun.storeys)) : []),
    [sun, floor, northAngle]
  );

  if (!sun) return null;
  const south = sun.site.lat < 0;
  const days = [
    { day: today(), label: "Today", title: "Today's date" },
    { day: EQUINOX_MARCH, label: "Mar 20", title: "The equinox: day and night the same length" },
    { day: SOLSTICE_JUNE, label: "Jun 21", title: south ? "The shortest day, the sun at its lowest" : "The longest day, the sun at its highest" },
    { day: EQUINOX_SEPTEMBER, label: "Sep 22", title: "The equinox: day and night the same length" },
    { day: SOLSTICE_DECEMBER, label: "Dec 21", title: south ? "The longest day, the sun at its highest" : "The shortest day, the sun at its lowest" },
  ];
  const up = Math.round(sun.position.altitude);

  return (
    <section
      aria-label="Sun study"
      className={`absolute bottom-16 left-1/2 z-20 w-[640px] max-w-[calc(100vw-22rem)] -translate-x-1/2 px-3 pb-2.5 pt-1.5 text-slate-700 animate-pop-in ${FLOATING_SURFACE}`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600">
          <SunIcon size={18} />
        </span>
        <h2 className="whitespace-nowrap text-sm font-semibold text-slate-900">Sun study</h2>
        <div className="relative ml-1">
          <button
            onClick={() => setPicking((p) => !p)}
            aria-expanded={picking}
            title="Where the house is"
            className={`flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              picking ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {sun.site.name}
            <ChevronDownIcon size={14} className={`transition-transform ${picking ? "rotate-180" : ""}`} />
          </button>
          {picking && (
            <SitePicker
              site={sun.site}
              onPick={(site) => {
                setSite(site);
                setPicking(false);
              }}
              onClose={() => setPicking(false)}
            />
          )}
        </div>
        <div className="ml-auto flex shrink-0 gap-1">
          {days.map((d) => (
            <Chip key={d.label} active={sun.day === d.day} onClick={() => setSunStudy({ day: d.day })} title={d.title}>
              {d.label}
            </Chip>
          ))}
        </div>
        <IconButton label="Close the sun study" onClick={toggleSun} tooltipSide="top">
          <CloseIcon size={18} />
        </IconButton>
      </div>

      <div className="grid grid-cols-2 gap-x-5">
        <div className="flex items-start gap-2">
          <span className="w-6 shrink-0 pt-0.5 text-[11px] font-medium text-slate-400">Day</span>
          <div className="flex min-w-0 flex-1 flex-col">
            <input
              type="range"
              min={1}
              max={365}
              step={1}
              value={sun.day}
              aria-label="Day of the year"
              aria-valuetext={formatDay(sun.day)}
              onChange={(e) => setSunStudy({ day: Number(e.target.value) })}
              onPointerUp={(e) => e.currentTarget.blur()}
              className="h-5 w-full cursor-pointer accent-amber-500"
            />
            <div className="pointer-events-none flex justify-around px-1 text-[9px] font-medium leading-none text-slate-300" aria-hidden>
              {MONTHS.map((m, i) => (
                <span key={i}>{m}</span>
              ))}
            </div>
          </div>
          <span className="w-[52px] shrink-0 whitespace-nowrap text-right font-hand text-[15px] leading-5 text-slate-900">{formatDay(sun.day)}</span>
        </div>
        <div className="flex items-start gap-2">
          <button
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause" : "Play the day, sunrise to sunset"}
            title={playing ? "Pause" : "Play the day, sunrise to sunset"}
            className={`-mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
              playing ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {playing ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            <input
              type="range"
              min={Math.ceil(sun.rise)}
              max={Math.floor(sun.set)}
              step={1}
              value={Math.round(sun.minutes)}
              aria-label="Time of day"
              aria-valuetext={formatClock(sun.minutes)}
              onPointerUp={(e) => e.currentTarget.blur()}
              onChange={(e) => {
                setPlaying(false);
                setSunStudy({ minutes: Number(e.target.value) });
              }}
              className="h-5 w-full cursor-pointer accent-amber-500"
            />
            <div className="flex justify-between whitespace-nowrap text-[9px] font-medium leading-none text-slate-400">
              <span>Sunrise {formatClock(sun.rise)}</span>
              <span>Sunset {formatClock(sun.set)}</span>
            </div>
          </div>
          <span className="w-[64px] shrink-0 whitespace-nowrap text-right font-hand text-[15px] leading-5 text-slate-900">{formatClock(sun.minutes)}</span>
        </div>
      </div>

      <p className="mt-2 flex items-baseline gap-2 text-[11.5px] leading-snug text-slate-500">
        <span className="min-w-0 flex-1">
          <span className="font-semibold text-slate-700">
            The sun is {up <= 0 ? "on the horizon" : `${up}° up`}, in the {compassName(sun.position.azimuth)}.
          </span>{" "}
          {rooms.length > 0
            ? `It's shining into ${listRooms(rooms)}.`
            : floor.rooms.length === 0
              ? "Draw a room with a window to see where it falls."
              : "None of it comes through this floor's windows right now."}
          {!sun.site.tz && " Times are by the sun: noon is when it's highest."}
        </span>
        <span
          tabIndex={0}
          title={ASSUMED}
          aria-label={ASSUMED}
          className="shrink-0 cursor-help text-[10.5px] text-slate-400 underline decoration-dotted underline-offset-2"
        >
          What&apos;s assumed
        </span>
      </p>
    </section>
  );
}

/** Where the house is: a place from the list, or just how far north it is. */
function SitePicker({ site, onPick, onClose }: { site: Site; onPick: (site: Site) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [latitude, setLatitude] = useState(String(Math.round(Math.abs(site.lat))));
  const [south, setSouth] = useState(site.lat < 0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const q = query.trim().toLowerCase();
  const found = q ? SITES.filter((s) => s.name.toLowerCase().includes(q)) : SITES;
  const degrees = Number.parseFloat(latitude);
  const sound = Number.isFinite(degrees) && degrees >= 0 && degrees <= 65;

  return (
    <div ref={ref} className={`absolute bottom-full left-0 z-30 mb-2 w-64 p-2 ${POPOVER_SURFACE}`}>
      <label className="mb-1.5 flex h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-2 text-slate-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-200">
        <SearchIcon size={14} />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && found.length > 0) onPick(found[0]);
          }}
          placeholder="Nearest city"
          aria-label="Find a city"
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
        />
      </label>
      <div className="max-h-48 overflow-y-auto">
        {found.map((s) => (
          <button
            key={s.name}
            onClick={() => onPick(s)}
            className={`block w-full rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
              s.name === site.name ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            {s.name}
          </button>
        ))}
        {found.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-400">Not on the list. Set how far north it is, below.</p>}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
        <span className="shrink-0">Or latitude</span>
        <input
          value={latitude}
          inputMode="numeric"
          aria-label="Latitude in degrees"
          aria-invalid={!sound}
          onChange={(e) => setLatitude(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && sound) onPick(latitudeSite(south ? -degrees : degrees));
          }}
          className="h-7 w-10 rounded-lg bg-slate-100 text-center font-hand text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-brand-200"
        />
        <button
          onClick={() => setSouth((v) => !v)}
          title="North or south of the equator"
          className="h-7 rounded-lg bg-slate-100 px-2 font-medium text-slate-700 hover:bg-slate-200"
        >
          ° {south ? "S" : "N"}
        </button>
        <button
          disabled={!sound}
          onClick={() => onPick(latitudeSite(south ? -degrees : degrees))}
          className="ml-auto h-7 rounded-lg bg-ink px-2.5 font-semibold text-white transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400"
        >
          Set
        </button>
      </div>
    </div>
  );
}
