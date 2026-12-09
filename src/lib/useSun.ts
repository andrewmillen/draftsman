import { useMemo } from "react";
import { usePlanStore } from "./store";
import { STOREY_FT, daylight, sunPosition, type Site, type SunPosition } from "./sun";

export type SunNow = {
  site: Site;
  day: number;
  /** The study's time, kept between sunrise and sunset. */
  minutes: number;
  rise: number;
  set: number;
  /** The sun's highest point that day (degrees). */
  peak: number;
  position: SunPosition;
  /** How many floors stand from the one being looked at up: the house shades its own windows. */
  storeys: number;
  /** How tall the house stands above the ground (feet), for its shadow. */
  height: number;
};

/** The sun study as it stands, or null while it's off. */
export function useSun(): SunNow | null {
  const on = usePlanStore((s) => s.sunOn);
  const site = usePlanStore((s) => s.site);
  const study = usePlanStore((s) => s.sunStudy);
  const floors = usePlanStore((s) => s.floors);
  const activeFloorId = usePlanStore((s) => s.activeFloorId);
  return useMemo(() => {
    if (!on || !site) return null;
    const { rise, set, peak } = daylight(site, study.day);
    const minutes = Math.min(set, Math.max(rise, study.minutes));
    const level = floors.find((f) => f.id === activeFloorId)?.level ?? 0;
    return {
      site,
      day: study.day,
      minutes,
      rise,
      set,
      peak,
      position: sunPosition(site, study.day, minutes),
      storeys: Math.max(1, floors.filter((f) => f.level >= level).length),
      height: Math.max(1, floors.filter((f) => f.level >= 0).length) * STOREY_FT,
    };
  }, [on, site, study, floors, activeFloorId]);
}
