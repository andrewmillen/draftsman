import type { Floor, Opening, Point, Wall } from "./types";
import { roomAt } from "./rooms";
import { roomInterior } from "./counters";
import { wallEnds } from "./wallAxis";
import { outwardSide } from "./openingPlacement";
import { wallBuild } from "./wallTypes";

/**
 * The sun study: where the sun is for a place, a day and a time, and the patches of light it
 * throws on the floor through the windows.
 *
 * Heights aren't drawn yet, so the usual ones are assumed (see the constants below): the patches
 * are a good guide to which rooms get sun and when, not a survey.
 */

/** Where the house is. A place from the list has a longitude and time zone, so times are clock times. */
export type Site = {
  name: string;
  /** Degrees north (south is negative). */
  lat: number;
  /** Degrees east (west is negative), and the IANA time zone. Without them, times are sun time: noon is when the sun is highest. */
  lon?: number;
  tz?: string;
};

export const SITES: Site[] = [
  { name: "Seattle, WA", lat: 47.61, lon: -122.33, tz: "America/Los_Angeles" },
  { name: "Portland, OR", lat: 45.52, lon: -122.68, tz: "America/Los_Angeles" },
  { name: "San Francisco, CA", lat: 37.77, lon: -122.42, tz: "America/Los_Angeles" },
  { name: "Sacramento, CA", lat: 38.58, lon: -121.49, tz: "America/Los_Angeles" },
  { name: "Los Angeles, CA", lat: 34.05, lon: -118.24, tz: "America/Los_Angeles" },
  { name: "San Diego, CA", lat: 32.72, lon: -117.16, tz: "America/Los_Angeles" },
  { name: "Las Vegas, NV", lat: 36.17, lon: -115.14, tz: "America/Los_Angeles" },
  { name: "Phoenix, AZ", lat: 33.45, lon: -112.07, tz: "America/Phoenix" },
  { name: "Boise, ID", lat: 43.62, lon: -116.2, tz: "America/Boise" },
  { name: "Salt Lake City, UT", lat: 40.76, lon: -111.89, tz: "America/Denver" },
  { name: "Denver, CO", lat: 39.74, lon: -104.99, tz: "America/Denver" },
  { name: "Albuquerque, NM", lat: 35.08, lon: -106.65, tz: "America/Denver" },
  { name: "Dallas, TX", lat: 32.78, lon: -96.8, tz: "America/Chicago" },
  { name: "Austin, TX", lat: 30.27, lon: -97.74, tz: "America/Chicago" },
  { name: "Houston, TX", lat: 29.76, lon: -95.37, tz: "America/Chicago" },
  { name: "San Antonio, TX", lat: 29.42, lon: -98.49, tz: "America/Chicago" },
  { name: "Oklahoma City, OK", lat: 35.47, lon: -97.52, tz: "America/Chicago" },
  { name: "Kansas City, MO", lat: 39.1, lon: -94.58, tz: "America/Chicago" },
  { name: "Minneapolis, MN", lat: 44.98, lon: -93.27, tz: "America/Chicago" },
  { name: "Milwaukee, WI", lat: 43.04, lon: -87.91, tz: "America/Chicago" },
  { name: "Chicago, IL", lat: 41.88, lon: -87.63, tz: "America/Chicago" },
  { name: "St. Louis, MO", lat: 38.63, lon: -90.2, tz: "America/Chicago" },
  { name: "Nashville, TN", lat: 36.16, lon: -86.78, tz: "America/Chicago" },
  { name: "New Orleans, LA", lat: 29.95, lon: -90.07, tz: "America/Chicago" },
  { name: "Detroit, MI", lat: 42.33, lon: -83.05, tz: "America/Detroit" },
  { name: "Indianapolis, IN", lat: 39.77, lon: -86.16, tz: "America/Indiana/Indianapolis" },
  { name: "Columbus, OH", lat: 39.96, lon: -83.0, tz: "America/New_York" },
  { name: "Pittsburgh, PA", lat: 40.44, lon: -80.0, tz: "America/New_York" },
  { name: "Atlanta, GA", lat: 33.75, lon: -84.39, tz: "America/New_York" },
  { name: "Charlotte, NC", lat: 35.23, lon: -80.84, tz: "America/New_York" },
  { name: "Raleigh, NC", lat: 35.78, lon: -78.64, tz: "America/New_York" },
  { name: "Miami, FL", lat: 25.76, lon: -80.19, tz: "America/New_York" },
  { name: "Orlando, FL", lat: 28.54, lon: -81.38, tz: "America/New_York" },
  { name: "Tampa, FL", lat: 27.95, lon: -82.46, tz: "America/New_York" },
  { name: "Washington, DC", lat: 38.91, lon: -77.04, tz: "America/New_York" },
  { name: "Philadelphia, PA", lat: 39.95, lon: -75.17, tz: "America/New_York" },
  { name: "New York, NY", lat: 40.71, lon: -74.01, tz: "America/New_York" },
  { name: "Boston, MA", lat: 42.36, lon: -71.06, tz: "America/New_York" },
  { name: "Portland, ME", lat: 43.66, lon: -70.26, tz: "America/New_York" },
  { name: "Anchorage, AK", lat: 61.22, lon: -149.9, tz: "America/Anchorage" },
  { name: "Honolulu, HI", lat: 21.31, lon: -157.86, tz: "Pacific/Honolulu" },
  { name: "Vancouver, BC", lat: 49.28, lon: -123.12, tz: "America/Vancouver" },
  { name: "Calgary, AB", lat: 51.05, lon: -114.07, tz: "America/Edmonton" },
  { name: "Toronto, ON", lat: 43.65, lon: -79.38, tz: "America/Toronto" },
  { name: "Montreal, QC", lat: 45.5, lon: -73.57, tz: "America/Toronto" },
  { name: "London, UK", lat: 51.51, lon: -0.13, tz: "Europe/London" },
  { name: "Dublin, Ireland", lat: 53.35, lon: -6.26, tz: "Europe/Dublin" },
  { name: "Sydney, Australia", lat: -33.87, lon: 151.21, tz: "Australia/Sydney" },
  { name: "Melbourne, Australia", lat: -37.81, lon: 144.96, tz: "Australia/Melbourne" },
  { name: "Auckland, New Zealand", lat: -36.85, lon: 174.76, tz: "Pacific/Auckland" },
];

/** A place known only by how far north it is. */
export function latitudeSite(lat: number): Site {
  const clamped = Math.max(-65, Math.min(65, Math.round(lat)));
  return { name: `${Math.abs(clamped)}° ${clamped < 0 ? "south" : "north"}`, lat: clamped };
}

/** A starting guess at where the house is: a listed place in this computer's time zone. */
export function guessSite(): Site {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // The zone's own city if it's listed ("America/New_York"), or else any place in the zone.
    const city = (tz.split("/").pop() ?? "").replace(/_/g, " ");
    const inZone = SITES.filter((s) => s.tz === tz);
    return inZone.find((s) => s.name.startsWith(city)) ?? inZone[0] ?? latitudeSite(40);
  } catch {
    return latitudeSite(40);
  }
}

/** A saved site, if it's a sound one. */
export function readSite(saved: unknown): Site | null {
  const s = saved as Partial<Site> | null | undefined;
  if (!s || typeof s !== "object" || typeof s.name !== "string" || typeof s.lat !== "number" || !Number.isFinite(s.lat)) return null;
  if (typeof s.lon === "number" && Number.isFinite(s.lon) && typeof s.tz === "string") return { name: s.name, lat: s.lat, lon: s.lon, tz: s.tz };
  return { name: s.name, lat: s.lat };
}

const RAD = Math.PI / 180;
// Days are counted in a year without a leap day, so that day 172 is always June 21.
const YEAR = (() => {
  const y = new Date().getFullYear();
  return y % 4 === 0 ? y - 1 : y;
})();

/** The longest and shortest days, and the two between, as days of the year (1 to 365). */
export const SOLSTICE_JUNE = 172;
export const SOLSTICE_DECEMBER = 355;
export const EQUINOX_MARCH = 79;
export const EQUINOX_SEPTEMBER = 265;

/** Today, as a day of the year. */
export function today(): number {
  const now = new Date();
  return Math.min(365, Math.round((Date.UTC(YEAR, now.getMonth(), now.getDate()) - Date.UTC(YEAR, 0, 0)) / 86400000));
}

function dateOf(day: number): Date {
  return new Date(Date.UTC(YEAR, 0, day, 12));
}

/** "Jun 21". */
export function formatDay(day: number): string {
  return dateOf(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "3:40 pm". */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const offsets = new Map<string, number>();
/** How far a time zone's clocks run ahead of UTC that day (minutes), daylight saving and all. */
function zoneOffset(tz: string, day: number): number {
  const key = `${tz}:${day}`;
  const known = offsets.get(key);
  if (known !== undefined) return known;
  let offset = 0;
  try {
    const at = dateOf(day);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    offset = (Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - at.getTime()) / 60000;
  } catch {
    offset = 0;
  }
  offsets.set(key, offset);
  return offset;
}

/** The sun's declination (radians) and the equation of time (minutes) for a day (NOAA's series). */
function solarDay(day: number): { decl: number; eqTime: number } {
  const g = ((2 * Math.PI) / 365) * (day - 1);
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  return { decl, eqTime };
}

/** Minutes to add to the clock to get true sun time (when noon is the sun at its highest). */
function toSunTime(site: Site, day: number): number {
  if (site.lon === undefined || !site.tz) return 0;
  return solarDay(day).eqTime + 4 * site.lon - zoneOffset(site.tz, day);
}

export type SunPosition = {
  /** Degrees above the horizon (below it, negative). */
  altitude: number;
  /** Compass bearing to the sun: degrees clockwise from north. */
  azimuth: number;
};

/** Where the sun is at `minutes` past midnight (by the clock, for a listed place) on a day of the year. */
export function sunPosition(site: Site, day: number, minutes: number): SunPosition {
  const { decl } = solarDay(day);
  const lat = site.lat * RAD;
  const hourAngle = ((minutes + toSunTime(site, day)) / 4 - 180) * RAD;
  const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
  // Measured from south, westward; then round to a bearing from north.
  const fromSouth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat));
  return { altitude, azimuth: (((fromSouth / RAD + 180) % 360) + 360) % 360 };
}

/** Sunrise and sunset that day, as minutes past midnight, and the sun's highest point (degrees). */
export function daylight(site: Site, day: number): { rise: number; set: number; noon: number; peak: number } {
  const { decl } = solarDay(day);
  const lat = site.lat * RAD;
  // The sun's upper edge on the horizon, through the air's bending: 90.833° from overhead.
  const cos = Math.cos(90.833 * RAD) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
  const half = (Math.acos(Math.max(-1, Math.min(1, cos))) / RAD) * 4;
  const noon = 720 - toSunTime(site, day);
  return { rise: noon - half, set: noon + half, noon, peak: 90 - Math.abs(site.lat - decl / RAD) };
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** "south-west", for a bearing. */
export function compassName(azimuth: number): string {
  return COMPASS[Math.round(azimuth / 45) % 8];
}

// ---------------------------------------------------------------------------------------------
// Light through the windows

/** How much of the foot of the window the study's panel takes up (pixels), for framing the plan above it. */
export const SUN_PANEL_HEIGHT = 124;

/** Floor to floor: an 8' ceiling and the floor above it. */
export const STOREY_FT = 9;
/** Where glass starts and stops above the floor (feet), by what it's in. Heights aren't drawn yet, so these are the usual ones. */
const HEAD_FT = 80 / 12;
function glassHeights(opening: Opening): [number, number] | null {
  if (opening.kind === "window") {
    const low = opening.windowStyle === "fixed" || opening.windowStyle === "bay";
    return [low ? 2 : 3, HEAD_FT];
  }
  // A glazed pair or a sliding glass door, or a doorway with no door in it. A solid door is
  // taken to be shut.
  if (opening.style === "french" || opening.style === "slider") return [4 / 12, HEAD_FT];
  if (opening.style === "opening") return [0, HEAD_FT];
  return null;
}
/** A fence's height. */
const FENCE_FT = 6;
/** The frame and trim each side of the glass. */
const FRAME_FT = 1.5 / 12;
/** How far a patch or a shadow is followed across the plan. */
const REACH_FT = 80;

export type SunPatch = {
  openingId: string;
  roomId: string;
  /** The light on the floor, before the room's walls cut it off. */
  light: Point[];
  /** The whole beam seen from above, from the glass to the far edge of the light: low sun crosses a room and lands on the wall, not the floor. */
  beam: Point[];
  /** The room it falls in, to its walls' inside faces: the light stops there. */
  room: Point[];
};

type Blocker = { a: Point; b: Point; top: number };

/**
 * The way light travels across the plan (a unit vector), for a sun at `azimuth` and a plan whose
 * north is `northAngle` degrees clockwise from up the page.
 */
export function lightDirection(azimuth: number, northAngle: number): Point {
  const bearing = (azimuth + northAngle) * RAD;
  // Toward the sun is (sin, -cos) on a page whose y runs down; light comes the other way.
  return { x: -Math.sin(bearing), y: Math.cos(bearing) };
}

/** How far along a ray from `from` (going `dir`) it crosses a segment, if it does. */
function rayToSegment(from: Point, dir: Point, a: Point, b: Point): number | null {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const denom = dir.x * ey - dir.y * ex;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / denom;
  const s = ((a.x - from.x) * dir.y - (a.y - from.y) * dir.x) / denom;
  return t > 1e-6 && s >= 0 && s <= 1 ? t : null;
}

/** What stands in the sun's way: the outside walls, as tall as the house from here up, and fences. */
function blockers(floor: Floor, storeys: number): (Blocker & { wallId: string })[] {
  const out: (Blocker & { wallId: string })[] = [];
  for (const wall of floor.walls) {
    const build = wallBuild(wall);
    if (build === "half" || build === "line") continue;
    if (build !== "fence" && wall.type !== "exterior") continue;
    const [a, b] = wallEnds(floor, wall);
    if (a && b) out.push({ wallId: wall.id, a, b, top: build === "fence" ? FENCE_FT : storeys * STOREY_FT });
  }
  return out;
}

/**
 * The patches of sunlight on a floor. `storeys` is how many floors stand from this one up (the
 * house shades its own windows, round a corner).
 */
export function sunPatches(floor: Floor, sun: SunPosition, northAngle: number, storeys = 1): SunPatch[] {
  if (sun.altitude <= 0.5) return [];
  const light = lightDirection(sun.azimuth, northAngle);
  const tan = Math.tan(sun.altitude * RAD);
  const inWay = blockers(floor, storeys);
  const patches: SunPatch[] = [];
  const interiors = new Map<string, Point[]>();

  for (const opening of floor.openings) {
    const heights = glassHeights(opening);
    const wall = floor.walls.find((w) => w.id === opening.wallId);
    if (!heights || !wall || wall.type !== "exterior" || wallBuild(wall) === "fence") continue;
    const [start, end] = wallEnds(floor, wall);
    const out = outwardSide(floor, opening);
    if (!start || !end || !out) continue;
    const len = Math.hypot(end.x - start.x, end.y - start.y);
    if (len < 1e-6) continue;
    const dir = { x: (end.x - start.x) / len, y: (end.y - start.y) / len };
    const inward = { x: dir.y * out, y: -dir.x * out };
    // Square on to the wall is 1; light sliding along it is 0, and doesn't get in.
    const square = light.x * inward.x + light.y * inward.y;
    if (square < 0.03) continue;

    // The wall is thick, so the light has to clear the opening at its outside face and its
    // inside one: a slanting ray loses a strip at one jamb, and a steep one at the head.
    const t = wall.thickness;
    const slide = ((light.x * dir.x + light.y * dir.y) * t) / square;
    const drop = (t * tan) / square;
    const a0 = opening.offset - opening.width / 2 + FRAME_FT + Math.max(0, slide);
    const a1 = opening.offset + opening.width / 2 - FRAME_FT + Math.min(0, slide);
    const low = heights[0];
    const high = heights[1] - drop;
    if (a1 - a0 < 0.02 || high - low < 0.02) continue;

    const mid = { x: start.x + dir.x * opening.offset, y: start.y + dir.y * opening.offset };
    const room = roomAt(floor, { x: mid.x + inward.x * (t / 2 + 0.3), y: mid.y + inward.y * (t / 2 + 0.3) });
    if (!room) continue;
    let interior = interiors.get(room.id);
    if (!interior) {
      interior = roomInterior(floor, room);
      interiors.set(room.id, interior);
    }
    if (interior.length < 3) continue;

    // In strips across the glass: each is lit unless something stands between it and the sun.
    const count = Math.max(1, Math.ceil((a1 - a0) / 0.5));
    const step = (a1 - a0) / count;
    const face = (a: number) => ({ x: start.x + dir.x * a + inward.x * (t / 2), y: start.y + dir.y * a + inward.y * (t / 2) });
    const lit = (a: number) => {
      const from = { x: start.x + dir.x * a - inward.x * (t / 2 + 0.05), y: start.y + dir.y * a - inward.y * (t / 2 + 0.05) };
      const height = (low + high) / 2;
      return !inWay.some((w) => {
        if (w.wallId === wall.id) return false;
        const d = rayToSegment(from, { x: -light.x, y: -light.y }, w.a, w.b);
        return d !== null && height + d * tan < w.top;
      });
    };
    const reach = (h: number) => Math.min(h / tan, REACH_FT);
    let from: number | null = null;
    for (let i = 0; i <= count; i++) {
      const on = i < count && lit(a0 + (i + 0.5) * step);
      if (on && from === null) from = a0 + i * step;
      if (!on && from !== null) {
        const to = a0 + i * step;
        const at = (a: number, h: number) => {
          const p = face(a);
          return { x: p.x + light.x * reach(h), y: p.y + light.y * reach(h) };
        };
        patches.push({
          openingId: opening.id,
          roomId: room.id,
          light: [at(from, low), at(to, low), at(to, high), at(from, high)],
          beam: [face(from), face(to), at(to, high), at(from, high)],
          room: interior,
        });
        from = null;
      }
    }
  }
  return patches;
}

/**
 * The shadow the house throws on the ground: each outside wall's, as a four-sided shape. Drawn
 * together (and not over the rooms themselves) they make the whole shadow.
 */
export function groundShadows(floor: Floor, sun: SunPosition, northAngle: number, height: number): Point[][] {
  if (sun.altitude <= 0.5) return [];
  const light = lightDirection(sun.azimuth, northAngle);
  const tan = Math.tan(sun.altitude * RAD);
  const shadows: Point[][] = [];
  const cast = (wall: Wall, top: number) => {
    const [a, b] = wallEnds(floor, wall);
    if (!a || !b) return;
    const reach = Math.min(top / tan, REACH_FT);
    const quad = [a, b, { x: b.x + light.x * reach, y: b.y + light.y * reach }, { x: a.x + light.x * reach, y: a.y + light.y * reach }];
    // All wound the same way, so that filled together they add up instead of cancelling.
    let area = 0;
    quad.forEach((p, i) => {
      const q = quad[(i + 1) % 4];
      area += p.x * q.y - q.x * p.y;
    });
    shadows.push(area < 0 ? quad.reverse() : quad);
  };
  for (const wall of floor.walls) {
    const build = wallBuild(wall);
    if (build === "fence") cast(wall, FENCE_FT);
    else if (build !== "half" && build !== "line" && wall.type === "exterior") cast(wall, height);
  }
  return shadows;
}

/** The rooms the sun is reaching into, by name, in the floor's own order. */
export function litRooms(floor: Floor, patches: SunPatch[]): string[] {
  const ids = new Set(patches.map((p) => p.roomId));
  return floor.rooms.filter((r) => ids.has(r.id)).map((r) => r.name?.trim() || "an unnamed room");
}
