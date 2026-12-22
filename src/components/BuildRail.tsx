"use client";

import {
  GARAGE_ORDER,
  LANDSCAPE_ORDER,
  garagePickNow,
  landscapePickNow,
  placingGarageDoor,
  usePlanStore,
  type GaragePick,
  type LandscapePick,
} from "@/lib/store";
import {
  DOOR_STYLES,
  GARAGE_DOOR_NAMES,
  HOUSE_DOOR_STYLES,
  WINDOW_STYLES,
  doorSizeName,
  doorWidthOptions,
  isPair,
  nearestStandardWidth,
  nearestStandardWindowWidth,
  windowWidthOptions,
} from "@/lib/catalog";
import { formatFeetInches } from "@/lib/units";
import {
  COUNTER_DEPTH_IN,
  UPPER_DEPTH_IN,
  fixtureName,
  fixtureSizeLabel,
  familyOf,
  sizeChoices,
  fixtureType,
  kindsIn,
  isPlant,
  sharesChimney,
  type PlacingCategory,
} from "@/lib/fixtures";
import { defaultRisers, isStair } from "@/lib/stairs";
import { OUTDOOR_KINDS, OUTDOOR_MATERIALS, PATH_WIDTHS_IN, SURFACE_KINDS, outdoorMaterial } from "@/lib/outdoors";
import { WALL_PRESET_ORDER, presetBuild, presetFixtureSize, presetWallThicknessIn } from "@/lib/store";
import { DEFAULT_RUN_DEPTH_IN } from "@/lib/counters";
import type { CounterKind, FixtureKind, Tool } from "@/lib/types";
import { WALL_BUILDS, WALL_KIND_NAMES, WALL_MATERIALS, thicknessName, thicknessOptionsIn, type WallKind } from "@/lib/wallTypes";
import { WALL_KIND_TIPS } from "./canvas/WallMenu";
import {
  ApplianceIcon,
  CounterIcon,
  FireplaceIcon,
  FurnitureIcon,
  GarageIcon,
  LandscapeIcon,
  OutdoorKindIcon,
  PatioIcon,
  CounterKindIcon,
  DoorIcon,
  DoorStyleIcon,
  FixtureIcon,
  FixtureKindIcon,
  StairIcon,
  WallBuildIcon,
  WallIcon,
  WindowIcon,
} from "./ui/Icons";
import { Chip, FLOATING_SURFACE } from "./ui/primitives";
import WidthChips from "./ui/WidthChips";
import { RailButton, type RailTool } from "./ToolRail";

/** The building itself: walls and what's set into them. */
const SHELL_TOOLS: RailTool[] = [
  { id: "wall", label: "Wall", shortcut: "W", tip: "Draw walls, room lines, fences and columns", Icon: WallIcon },
  { id: "door", label: "Door", shortcut: "D", tip: "Add doors", Icon: DoorIcon },
  { id: "window", label: "Window", shortcut: "S", tip: "Add windows", Icon: WindowIcon },
  { id: "stair", label: "Stair", shortcut: "T", tip: "Add stairs up to the floor above", Icon: StairIcon },
];
/** What goes in it. */
const FITTING_TOOLS: RailTool[] = [
  { id: "bath", label: "Bath", shortcut: "B", tip: "Add toilets, sinks, tubs and showers", Icon: FixtureIcon },
  { id: "counter", label: "Counter", shortcut: "C", tip: "Draw counters and cabinets, add an island, or fit out a closet", Icon: CounterIcon },
  { id: "appliance", label: "Appliance", shortcut: "A", tip: "Add the sink, range, fridge, dishwasher, bar fridge, washer and dryer", Icon: ApplianceIcon },
  { id: "fireplace", label: "Fireplace", shortcut: "E", tip: "Add a fireplace or wood stove, with its hearth", Icon: FireplaceIcon },
  { id: "furniture", label: "Furniture", shortcut: "F", tip: "Add beds, sofas, tables and chairs", Icon: FurnitureIcon },
];
/** The garage, and outside the house. */
const EXTERIOR_TOOLS: RailTool[] = [
  { id: "garage", label: "Garage", shortcut: "G", tip: "Add garage doors, cars and an EV charger", Icon: GarageIcon },
  { id: "patio", label: "Patio", shortcut: "P", tip: "Draw patios, decks and porches", Icon: PatioIcon },
  { id: "landscape", label: "Landscape", shortcut: "L", tip: "Add trees and shrubs, or draw planting beds and paths", Icon: LandscapeIcon },
];

/** Each placing tool's panel: its title and the key that steps through it. */
const PLACING: Record<PlacingCategory, { title: string; key: string }> = {
  bath: { title: "Bath fixture to place", key: "B" },
  appliance: { title: "Appliance to place", key: "A" },
  fireplace: { title: "Fireplace to place", key: "E" },
  furniture: { title: "Furniture to place", key: "F" },
  stair: { title: "Stair to place", key: "T" },
  landscape: { title: "Landscape to place", key: "L" },
  garage: { title: "Garage to fit out", key: "G" },
};

/** The Counter tool's types. */
const COUNTER_TYPES: { id: CounterKind | "island"; label: string; description: string }[] = [
  { id: "base", label: "Base", description: `Base cabinets and countertop, ${COUNTER_DEPTH_IN}" deep` },
  { id: "upper", label: "Upper", description: `Wall cabinets, ${UPPER_DEPTH_IN}" deep, drawn dashed` },
  { id: "island", label: "Island", description: "A kitchen island, out in the room" },
  { id: "rod", label: "Closet rod", description: "A closet rod with a shelf over it, 24\" deep" },
  { id: "shelves", label: "Shelves", description: "Open shelves for a closet or pantry, 16\" deep" },
  { id: "tall", label: "Built-in", description: "Full-height cabinets or a wardrobe wall, 24\" deep" },
];

/** What each run's note says: its name and depth, and how to use it. */
const RUN_NOTES: Record<CounterKind, { name: string; text: string }> = {
  base: {
    name: "Base cabinets",
    text: "Click along a wall to start a run and again to end it; it follows the walls round corners, so an L or a U is one run. Then set a sink, range and dishwasher into it with the Appliance tool (A).",
  },
  upper: { name: "Upper cabinets", text: "Click along a wall to start a run and again to end it." },
  rod: {
    name: "Closet rod",
    text: "Click along a closet's wall to start it and again to end it; it follows the walls round corners. In a walk-in, leave a 36\" aisle between rods.",
  },
  shelves: {
    name: "Closet shelves",
    text: "Click along a wall to start them and again to end them. 16\" suits towels and linens; select them after to make them 12\" for shoes or a pantry.",
  },
  tall: {
    name: "Built-in cabinets",
    text: "Full height, for a wardrobe or a wall of storage. Click along a wall to start a run and again to end it. Leave 36\" in front to open the doors.",
  },
};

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
  const editingOne = usePlanStore(
    (s) => s.selectedOpeningId !== null || s.selectedFixtureId !== null || s.selectedCounterId !== null || s.selectedOutdoorId !== null
  );
  const outdoorsLocked = usePlanStore((s) => s.layers.outdoors.locked || !s.layers.outdoors.visible);
  const carsLocked = usePlanStore((s) => s.layers.cars.locked || !s.layers.cars.visible);
  const fixturesLocked = usePlanStore((s) => s.layers.fixtures.locked || !s.layers.fixtures.visible);
  const furnitureLocked = usePlanStore((s) => s.layers.furniture.locked || !s.layers.furniture.visible);
  // The Garage tool puts a garage door in with the Door tool; Landscape draws beds and paths too.
  const garagePick = usePlanStore(garagePickNow);
  const landscapePick = usePlanStore(landscapePickNow);
  const garageDoor = garagePick === "door";
  // What the Garage tool's on is behind a layer of its own: the walls, the cars or the fixtures.
  const garageLocked =
    garagePick === "door" ? wallsLocked : garagePick === "car" ? carsLocked : garagePick === "ev-charger" ? fixturesLocked : false;
  const lockedNote = (id: Tool) =>
    id === "patio" || id === "landscape"
      ? outdoorsLocked && "outdoors is locked or hidden"
      : id === "garage"
      ? garageLocked &&
        (garagePick === "door" ? "walls are locked" : garagePick === "car" ? "cars are locked or hidden" : "fixtures are locked or hidden")
      : id === "furniture"
      ? furnitureLocked && "furniture is locked or hidden"
      : id === "bath" || id === "counter" || id === "appliance" || id === "fireplace"
        ? fixturesLocked && "fixtures are locked or hidden"
        : wallsLocked && "walls are locked";
  const button = (t: RailTool) => (
    <RailButton
      key={t.id}
      tool={t}
      active={t.id === "garage" ? garagePick !== null : t.id === "landscape" ? landscapePick !== null : t.id === "door" ? tool === "door" && !garageDoor : tool === t.id}
      locked={Boolean(lockedNote(t.id))}
      lockedNote={lockedNote(t.id) || undefined}
      tooltipSide="left"
      onClick={() => setTool(t.id)}
    />
  );

  return (
    <div className="absolute right-3 top-[72px] z-20 flex items-start gap-2">
      {tool === "wall" && !wallsLocked && <WallPanel />}
      {tool === "door" && !garageDoor && !editingOne && !wallsLocked && <DoorPanel />}
      {tool === "window" && !editingOne && !wallsLocked && <WindowPanel />}
      {tool === "stair" && !editingOne && !wallsLocked && <FixturePanel category="stair" />}
      {(tool === "bath" || tool === "appliance" || tool === "fireplace") && !editingOne && !fixturesLocked && (
        <FixturePanel category={tool} />
      )}
      {tool === "furniture" && !editingOne && !furnitureLocked && <FixturePanel category="furniture" />}
      {tool === "counter" && !editingOne && !fixturesLocked && <CounterPanel />}
      {tool === "patio" && !editingOne && !outdoorsLocked && <PatioPanel />}
      {garagePick && !editingOne && !garageLocked && <GaragePanel pick={garagePick} />}
      {landscapePick && !editingOne && !outdoorsLocked && <LandscapePanel pick={landscapePick} />}
      <nav aria-label="Building tools" className={`flex flex-col gap-0.5 p-1.5 ${FLOATING_SURFACE}`}>
        {SHELL_TOOLS.map(button)}
        <span role="separator" className="mx-2 my-1 h-px bg-slate-200" />
        {FITTING_TOOLS.map(button)}
        <span role="separator" className="mx-2 my-1 h-px bg-slate-200" />
        {EXTERIOR_TOOLS.map(button)}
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
  icon = (id) => <DoorStyleIcon style={id} size={34} />,
}: {
  types: { id: T; label: string; description: string }[];
  value: T;
  columns: 2 | 3 | 4;
  onPick: (id: T) => void;
  icon?: (id: T) => React.ReactNode;
}) {
  return (
    <div className={`grid gap-1 ${columns === 4 ? "grid-cols-4" : columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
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
            {icon(t.id)}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** The "Width" heading, with its Tab shortcut (unless `plain`): Tab for the next `next`. */
function WidthLabel({ label = "Width", plain = false, next }: { label?: string; plain?: boolean; next?: string }) {
  return (
    <div className="mb-1.5 mt-3 flex items-center justify-between text-[11px] font-medium text-slate-400">
      {label}
      {!plain && (
        <span className="flex items-center gap-1 font-normal">
          <kbd className="rounded bg-slate-100 px-1.5 font-sans text-[10px] font-semibold text-slate-500">Tab</kbd>
          next {next ?? label.toLowerCase()}
        </span>
      )}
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
        types={HOUSE_DOOR_STYLES}
        value={preset.style}
        columns={3}
        onPick={(id) => setDoorPreset({ style: id, widthIn: nearestStandardWidth(id, preset.widthIn, preset.style) })}
      />

      <WidthLabel />
      <div className="flex flex-wrap gap-1">
        <WidthChips
          options={doorWidthOptions(preset.style)}
          value={preset.widthIn}
          onPick={(w) => setDoorPreset({ widthIn: w })}
        />
      </div>

      <Note>
        {cased ? (
          <>
            <span className="font-semibold text-slate-700">{size} cased opening.</span> {style.description}
          </>
        ) : (
          <>
            <span className="font-semibold text-slate-700">
              {doorSizeName(preset.style, preset.widthIn)} {style.label.toLowerCase()}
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
        onPick={(id) => setWindowPreset({ style: id, widthIn: nearestStandardWindowWidth(id, preset.widthIn, preset.style) })}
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

/** What the Bath, Appliance or Furniture tool places next: its type and size. */
function FixturePanel({ category }: { category: PlacingCategory }) {
  const kind = usePlanStore((s) => s.fixturePreset.kinds[category]);
  const preset = usePlanStore((s) => s.fixturePreset);
  const setFixturePreset = usePlanStore((s) => s.setFixturePreset);
  const type = fixtureType(kind);
  const size = presetFixtureSize(preset, kind);
  const stair = isStair(kind);

  return (
    <PanelShell title={PLACING[category].title} cycleKey={PLACING[category].key}>
      <TypeGrid
        types={kindsIn(category)}
        value={familyOf(kind)}
        columns={3}
        onPick={(kind) => setFixturePreset({ kind })}
        icon={(kind) => <FixtureKindIcon kind={kind} size={30} />}
      />

      <WidthLabel label={stair && kind !== "stair-spiral" ? "Width" : "Size"} />
      <div className="flex flex-wrap gap-1">
        {sizeChoices(kind).map(({ kind: k, size: s }) => (
          <Chip
            key={`${k}-${s.widthIn}x${s.depthIn}`}
            active={k === kind && s.widthIn === size.widthIn && s.depthIn === size.depthIn}
            onClick={() => setFixturePreset({ kind: k, size: s })}
            title={`${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
          >
            {fixtureSizeLabel(k, s)}
          </Chip>
        ))}
      </div>

      <Note>
        <span className="font-semibold text-slate-700">
          {fixtureName({ kind, width: size.widthIn / 12 })}, {formatFeetInches(size.widthIn / 12)} ×{" "}
          {formatFeetInches(size.depthIn / 12)}.
        </span>{" "}
        {type.description}
        {stair && (
          <span className="mt-1.5 block">
            It climbs {defaultRisers(kind)} steps to the floor above, enough for 8&apos; ceilings, and shows there as the way down.
            Select it after to change its steps{kind === "stair-spiral" ? "" : ", add a railing or flare its bottom step"}.
          </span>
        )}
        <span className="mt-1.5 block">
          {stair
            ? kind === "stair"
              ? "Its side finds the nearest wall."
              : kind === "stair-u"
                ? "Its landing backs onto the nearest wall."
                : kind === "stair-spiral"
                  ? "It backs onto the nearest wall, and you step on from the front, on the left."
                : "It backs onto the nearest wall, and its landing goes into a corner it's put beside."
            : type.inCounter
            ? "It sets into a counter, its back on the wall."
            : type.freeStanding
              ? "It stands where you click."
              : type.corner
                ? "It fits into the nearest corner of the wall you click by."
                : type.lLegIn
                  ? "Its back finds the nearest wall; in a corner, its return (the short leg) goes along the other wall. Flip it for the return on the other side."
                : type.wallGapIn
                  ? "It finds the nearest wall."
                  : sharesChimney(kind)
                    ? "Its back finds the nearest wall, and it lines up with a fireplace on the other side to share a chimney."
                    : "Its back finds the nearest wall."}{" "}
          Press <Kbd>R</Kbd> to turn {type.freeStanding ? "it" : "one standing free"}.
        </span>
      </Note>
    </PanelShell>
  );
}

/** The Wall tool's types: walls, interior walls, half walls, room lines and fences, then columns. */
const WALL_PRESET_TYPES: { id: WallKind | "column"; label: string; description: string }[] = WALL_PRESET_ORDER.map((id) =>
  id === "column"
    ? { id, label: "Column", description: "Posts and columns: they snap to wall corners and into walls" }
    : { id, label: id === "interior" ? "Interior" : WALL_KIND_NAMES[id], description: WALL_KIND_TIPS[id] }
);

/** What the Wall tool draws next: a wall or interior wall (built of what), a half wall, a room line, a fence, or a column. */
function WallPanel() {
  const preset = usePlanStore((s) => s.wallPreset);
  const setWallPreset = usePlanStore((s) => s.setWallPreset);
  const sizes = usePlanStore((s) => s.fixturePreset);
  const setFixturePreset = usePlanStore((s) => s.setFixturePreset);
  const build = preset.kind;

  if (build === "column") {
    const kind = preset.column;
    const type = fixtureType(kind);
    const size = presetFixtureSize(sizes, kind);
    return (
      <PanelShell title="Wall to draw" cycleKey="W">
        <TypeGrid types={WALL_PRESET_TYPES} value={build} columns={3} onPick={(id) => setWallPreset({ kind: id })} icon={(id) => <WallBuildIcon build={id} />} />
        <WidthLabel label="Column" plain />
        <TypeGrid
          types={kindsIn("structure").map((t) => ({ ...t, label: t.label.replace(/ column$/i, "") }))}
          value={kind}
          columns={4}
          onPick={(column) => setWallPreset({ column })}
          icon={(k) => <FixtureKindIcon kind={k} size={26} />}
        />
        <WidthLabel label="Size" />
        <div className="flex flex-wrap gap-1">
          {type.sizes.map((s) => (
            <Chip
              key={`${s.widthIn}x${s.depthIn}`}
              active={s.widthIn === size.widthIn && s.depthIn === size.depthIn}
              onClick={() => setFixturePreset({ kind, size: s })}
              title={`${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
            >
              {fixtureSizeLabel(kind, s)}
            </Chip>
          ))}
        </div>
        <Note>
          <span className="font-semibold text-slate-700">{fixtureName({ kind, width: size.widthIn / 12 })}, {fixtureSizeLabel(kind, size)}.</span>{" "}
          {type.description}
          <span className="mt-1.5 block">
            It snaps onto wall corners and into walls; hold <Kbd>⌘</Kbd> to place it anywhere.
          </span>
        </Note>
      </PanelShell>
    );
  }

  const kind = build;
  const material = presetBuild(preset);
  const thickness = presetWallThicknessIn(preset);
  const built = kind === "wall" || kind === "interior";
  const options = built ? thicknessOptionsIn(material, kind === "interior" ? "interior" : "exterior") : [];
  return (
    <PanelShell title="Wall to draw" cycleKey="W">
      <TypeGrid types={WALL_PRESET_TYPES} value={kind} columns={3} onPick={(id) => setWallPreset({ kind: id })} icon={(id) => <WallBuildIcon build={id} />} />
      {built && (
        <>
          <WidthLabel label="Built of" plain={options.length > 1} next="material" />
          <div className="flex flex-wrap gap-1">
            {WALL_MATERIALS.map((m) => (
              <Chip key={m} active={m === material} onClick={() => setWallPreset({ material: m })}>
                {WALL_BUILDS[m].label}
              </Chip>
            ))}
          </div>
          {options.length > 1 && (
            <>
              <WidthLabel label="Thickness" />
              <div className="flex flex-wrap gap-1">
                {options.map((t) => (
                  <Chip key={t} active={t === thickness} onClick={() => setWallPreset({ thicknessIn: t })}>
                    {thicknessName(material, t)}
                  </Chip>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <Note>
        <span className="font-semibold text-slate-700">
          {built
            ? `${WALL_KIND_NAMES[kind]}${material === "framed" && kind === "wall" ? ", framed" : `, ${WALL_BUILDS[material].label.toLowerCase()} ${thicknessName(material, thickness)}`}.`
            : `${WALL_BUILDS[material].name}.`}
        </span>{" "}
        {WALL_BUILDS[material].description}
        {kind === "wall" && <span className="mt-1.5 block">Outside walls are 6&quot; thick at least.</span>}
        {kind === "interior" && (
          <span className="mt-1.5 block">
            Lay out the rooms first; it stays interior with nothing outside it. Make the outer ones Walls later: they grow
            outward, so the rooms keep their sizes.
          </span>
        )}
      </Note>
    </PanelShell>
  );
}

function CounterPanel() {
  const preset = usePlanStore((s) => s.counterPreset);
  const setCounterPreset = usePlanStore((s) => s.setCounterPreset);
  const island = usePlanStore((s) => s.fixturePreset.sizes.island);
  const setFixturePreset = usePlanStore((s) => s.setFixturePreset);

  return (
    <PanelShell title="Counters &amp; closets" cycleKey="C">
      <TypeGrid
        types={COUNTER_TYPES}
        value={preset.kind}
        columns={3}
        onPick={(kind) => setCounterPreset({ kind })}
        icon={(kind) => <CounterKindIcon kind={kind} size={30} />}
      />

      {preset.kind === "island" ? (
        <>
          <WidthLabel label="Size" />
          <div className="flex flex-wrap gap-1">
            {fixtureType("island").sizes.map((s) => (
              <Chip
                key={`${s.widthIn}x${s.depthIn}`}
                active={s.widthIn === island.widthIn && s.depthIn === island.depthIn}
                onClick={() => setFixturePreset({ kind: "island", size: s })}
                title={`${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
              >
                {fixtureSizeLabel("island", s)}
              </Chip>
            ))}
          </div>
          <Note>
            <span className="font-semibold text-slate-700">
              Island, {formatFeetInches(island.widthIn / 12)} × {formatFeetInches(island.depthIn / 12)}.
            </span>{" "}
            {fixtureType("island").description}
            <span className="mt-1.5 block">
              Press <Kbd>R</Kbd> to turn it.
            </span>
          </Note>
        </>
      ) : (
        <Note>
          <span className="font-semibold text-slate-700">
            {RUN_NOTES[preset.kind].name}, {DEFAULT_RUN_DEPTH_IN[preset.kind]}&quot; deep.
          </span>{" "}
          {RUN_NOTES[preset.kind].text}
          <span className="mt-1.5 block">{preset.kind === "shelves" ? "Their" : "Its"} ends catch on corners and on the edges of doors and windows.</span>
        </Note>
      )}
    </PanelShell>
  );
}

/** Material chips for an outdoor kind that comes in more than one. */
function MaterialChips({ kind }: { kind: keyof typeof OUTDOOR_KINDS }) {
  const preset = usePlanStore((s) => s.outdoorPreset);
  const setOutdoorPreset = usePlanStore((s) => s.setOutdoorPreset);
  const materials = OUTDOOR_KINDS[kind].materials;
  if (materials.length < 2) return null;
  const current = outdoorMaterial({ kind, material: preset.materials[kind] });
  return (
    <>
      <WidthLabel label="Made of" plain />
      <div className="flex flex-wrap gap-1">
        {materials.map((m) => (
          <Chip key={m} active={m === current} onClick={() => setOutdoorPreset({ material: [kind, m] })}>
            {OUTDOOR_MATERIALS[m].label}
          </Chip>
        ))}
      </div>
    </>
  );
}

const SURFACE_TYPES = SURFACE_KINDS.map((id) => ({ id, label: OUTDOOR_KINDS[id].label, description: OUTDOOR_KINDS[id].description }));

/** What the Patio tool draws next: a patio, deck or porch, and what it's made of. */
function PatioPanel() {
  const preset = usePlanStore((s) => s.outdoorPreset);
  const setOutdoorPreset = usePlanStore((s) => s.setOutdoorPreset);
  const kind = preset.surface;
  return (
    <PanelShell title="Outside to draw" cycleKey="P">
      <TypeGrid
        types={SURFACE_TYPES}
        value={kind}
        columns={3}
        onPick={(surface) => setOutdoorPreset({ surface })}
        icon={(k) => <OutdoorKindIcon kind={k} size={30} />}
      />
      <MaterialChips kind={kind} />
      <Note>
        <span className="font-semibold text-slate-700">{OUTDOOR_KINDS[kind].label}.</span> {OUTDOOR_KINDS[kind].description}
        <span className="mt-1.5 block">
          Drag out a rectangle, or click each corner and click the first again (or press <Kbd>Enter</Kbd>) to finish. Corners
          catch on the house&apos;s walls and corners, and square up with the one before.
        </span>
      </Note>
    </PanelShell>
  );
}

const GARAGE_TYPES: { id: GaragePick; label: string; description: string }[] = GARAGE_ORDER.map((id) =>
  id === "door"
    ? { id, label: "Garage door", description: DOOR_STYLES.find((s) => s.id === "garage")!.description }
    : { id, label: fixtureType(id).label, description: fixtureType(id).description }
);

/** What the Garage tool puts in next: a garage door (and its width), a car (and its size) or an EV charger. */
function GaragePanel({ pick }: { pick: GaragePick }) {
  const pickGarage = usePlanStore((s) => s.pickGarage);
  const door = usePlanStore((s) => s.openingPresets.door);
  const setDoorPreset = usePlanStore((s) => s.setDoorPreset);

  return (
    <PanelShell title={PLACING.garage.title} cycleKey="G">
      <TypeGrid
        types={GARAGE_TYPES}
        value={pick}
        columns={3}
        onPick={pickGarage}
        icon={(k) => (k === "door" ? <DoorStyleIcon style="garage" size={30} /> : <FixtureKindIcon kind={k} size={30} />)}
      />
      {pick === "door" ? (
        <>
          <WidthLabel />
          <div className="flex flex-wrap gap-1">
            <WidthChips
              options={doorWidthOptions("garage")}
              value={door.widthIn}
              onPick={(w) => setDoorPreset({ widthIn: w })}
              names={GARAGE_DOOR_NAMES}
            />
          </div>
          <Note>
            <span className="font-semibold text-slate-700">{doorSizeName("garage", door.widthIn)} garage door.</span>{" "}
            {GARAGE_TYPES[0].description}
          </Note>
        </>
      ) : (
        <FixtureSizes kind={pick} />
      )}
    </PanelShell>
  );
}

/** Size chips for what's about to be placed (none if it comes in one size), and what it is. */
function FixtureSizes({ kind }: { kind: FixtureKind }) {
  const preset = usePlanStore((s) => s.fixturePreset);
  const setFixturePreset = usePlanStore((s) => s.setFixturePreset);
  const type = fixtureType(kind);
  const size = presetFixtureSize(preset, kind);
  const plant = isPlant(kind);
  const dims = `${formatFeetInches(size.widthIn / 12)} × ${formatFeetInches(size.depthIn / 12)}`;
  return (
    <>
      {type.sizes.length > 1 && (
        <>
          <WidthLabel label={plant ? "Spread" : "Size"} />
          <div className="flex flex-wrap gap-1">
            {type.sizes.map((s) => (
              <Chip
                key={s.widthIn}
                active={s.widthIn === size.widthIn}
                onClick={() => setFixturePreset({ kind, size: s })}
                title={plant ? undefined : `${formatFeetInches(s.widthIn / 12)} × ${formatFeetInches(s.depthIn / 12)}`}
              >
                {fixtureSizeLabel(kind, s)}
              </Chip>
            ))}
          </div>
        </>
      )}
      <Note>
        <span className="font-semibold text-slate-700">
          {plant ? `${type.label}, ${fixtureSizeLabel(kind, size)} across.` : `${type.label}, ${dims}.`}
        </span>{" "}
        {type.description}
      </Note>
    </>
  );
}

const LANDSCAPE_TYPES: { id: LandscapePick; label: string; description: string }[] = LANDSCAPE_ORDER.map((id) =>
  id === "bed" || id === "path"
    ? { id, label: id === "bed" ? "Bed" : OUTDOOR_KINDS[id].label, description: OUTDOOR_KINDS[id].description }
    : { id, label: fixtureType(id).label, description: fixtureType(id).description }
);

/** What the Landscape tool puts down next: a tree or shrub (and its spread), a planting bed, or a path. */
function LandscapePanel({ pick }: { pick: LandscapePick }) {
  const pickLandscape = usePlanStore((s) => s.pickLandscape);
  const outdoorPreset = usePlanStore((s) => s.outdoorPreset);
  const setOutdoorPreset = usePlanStore((s) => s.setOutdoorPreset);

  return (
    <PanelShell title={PLACING.landscape.title} cycleKey="L">
      <TypeGrid
        types={LANDSCAPE_TYPES}
        value={pick}
        columns={4}
        onPick={pickLandscape}
        icon={(k) => (k === "bed" || k === "path" ? <OutdoorKindIcon kind={k} size={30} /> : <FixtureKindIcon kind={k} size={30} />)}
      />
      {pick === "path" ? (
        <>
          <WidthLabel label="Width" plain />
          <div className="flex flex-wrap gap-1">
            {PATH_WIDTHS_IN.map((w) => (
              <Chip key={w} active={w === outdoorPreset.pathWidthIn} onClick={() => setOutdoorPreset({ pathWidthIn: w })}>
                {formatFeetInches(w / 12)}
              </Chip>
            ))}
          </div>
          <MaterialChips kind="path" />
          <Note>
            <span className="font-semibold text-slate-700">Path, {formatFeetInches(outdoorPreset.pathWidthIn / 12)} wide.</span>{" "}
            Click along its middle, then click the last point again (or press <Kbd>Enter</Kbd>) to finish.
          </Note>
        </>
      ) : pick === "bed" ? (
        <>
          <WidthLabel label="Edges" plain />
          <div className="flex flex-wrap gap-1">
            <Chip active={!outdoorPreset.bedCurved} onClick={() => setOutdoorPreset({ bedCurved: false })}>
              Straight
            </Chip>
            <Chip active={outdoorPreset.bedCurved} onClick={() => setOutdoorPreset({ bedCurved: true })}>
              Curved
            </Chip>
          </div>
          <MaterialChips kind="bed" />
          <Note>
            <span className="font-semibold text-slate-700">Planting bed.</span> Click each corner, then the first again (or press{" "}
            <Kbd>Enter</Kbd>) to finish.
            {outdoorPreset.bedCurved && " The edge curves through each one, but stays straight along the house."}
          </Note>
        </>
      ) : (
        <FixtureSizes kind={pick} />
      )}
    </PanelShell>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded bg-white px-1 font-sans text-[10px] font-semibold text-slate-500 shadow-sm">{children}</kbd>;
}
