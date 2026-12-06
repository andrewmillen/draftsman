"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { followOtherTabs, readDesign, useDesignStore, type DeletedDesign, type DesignMeta } from "@/lib/designs";
import { STARTERS, type Starter } from "@/lib/starters";
import { measureRoom } from "@/lib/rooms";
import type { PersistedPlan } from "@/lib/store";
import PlanThumbnail from "./PlanThumbnail";
import { POPOVER_SURFACE, Tooltip } from "../ui/primitives";
import {
  ChevronDownIcon,
  CopyIcon,
  GridViewIcon,
  HomeIcon,
  InfoIcon,
  ListViewIcon,
  LogoMark,
  MoreIcon,
  OpenIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
} from "../ui/Icons";

type Section = "all" | "starred";
type View = "grid" | "list";
type Sort = "opened" | "edited" | "name" | "created";

const SORTS: { id: Sort; label: string }[] = [
  { id: "opened", label: "Last opened" },
  { id: "edited", label: "Last edited" },
  { id: "name", label: "Name" },
  { id: "created", label: "Date created" },
];

const PREFS_KEY = "draftsman:home";
const UNDO_MS = 6000;

function loadPrefs(): { view: View; sort: Sort } {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "{}");
    return {
      view: saved.view === "list" ? "list" : "grid",
      sort: SORTS.some((s) => s.id === saved.sort) ? saved.sort : "opened",
    };
  } catch {
    return { view: "grid", sort: "opened" };
  }
}

function sortDesigns(designs: DesignMeta[], sort: Sort): DesignMeta[] {
  const list = [...designs];
  if (sort === "name") return list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const key = sort === "opened" ? "openedAt" : sort === "edited" ? "updatedAt" : "createdAt";
  return list.sort((a, b) => b[key] - a[key]);
}

/** "just now", "5 min ago", "yesterday", "Mar 3". */
function ago(time: number, now: number): string {
  const min = Math.floor((now - time) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "4 rooms · 1,240 sq ft", across every floor. */
function summary(plan: PersistedPlan | null): string {
  if (!plan || plan.floors.every((f) => f.walls.length === 0)) return "Empty";
  let rooms = 0;
  let area = 0;
  for (const floor of plan.floors) {
    for (const room of floor.rooms) {
      rooms++;
      area += measureRoom(room, floor).area;
    }
  }
  const floors = plan.floors.filter((f) => f.walls.length > 0).length;
  const parts = [
    floors > 1 ? `${floors} floors` : null,
    `${rooms} room${rooms === 1 ? "" : "s"}`,
    rooms > 0 ? `${Math.round(area).toLocaleString()} sq ft` : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/**
 * The home page: start a new plan (blank, or from a house shape), and find, open, rename, star,
 * duplicate or delete the ones you have. Laid out like a whiteboard app's dashboard: a sidebar,
 * a row of starting points, then your plans as cards or a list.
 */
export default function Home() {
  const router = useRouter();
  const designs = useDesignStore((s) => s.designs);
  const revision = useDesignStore((s) => s.revision);
  const create = useDesignStore((s) => s.create);
  const remove = useDesignStore((s) => s.remove);
  const restore = useDesignStore((s) => s.restore);

  const [section, setSection] = useState<Section>("all");
  const [query, setQuery] = useState("");
  const [prefs, setPrefs] = useState(loadPrefs);
  const [now, setNow] = useState(() => Date.now());
  const [deleted, setDeleted] = useState<DeletedDesign | null>(null);

  useEffect(() => followOtherTabs(), []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!deleted) return;
    const timer = setTimeout(() => setDeleted(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [deleted]);

  const updatePrefs = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };

  const startPlan = (starter?: Starter) => {
    const id = create(starter ? { name: starter.name, plan: starter.build() } : undefined);
    router.push(`/plan/${id}`);
  };

  const onDelete = (id: string) => {
    const gone = remove(id);
    if (gone) setDeleted(gone);
  };

  const starred = designs.filter((d) => d.starred);
  const q = query.trim().toLowerCase();
  const shown = sortDesigns(section === "starred" ? starred : designs, prefs.sort).filter(
    (d) => !q || d.name.toLowerCase().includes(q)
  );

  return (
    <div className="flex h-screen bg-paper text-slate-800">
      <Sidebar
        section={section}
        onSection={setSection}
        allCount={designs.length}
        starred={sortDesigns(starred, "name")}
        onNew={() => startPlan()}
      />

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-10 pb-24 pt-8">
          <div className="flex items-center justify-between gap-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {section === "all" ? "Plans" : "Starred"}
            </h1>
            <label className="flex h-10 w-80 items-center gap-2 rounded-xl bg-white px-3 shadow-float focus-within:ring-2 focus-within:ring-brand-200">
              <SearchIcon size={18} className="shrink-0 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder="Search plans"
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
            </label>
          </div>

          {section === "all" && !q && <StartRow onStart={startPlan} />}

          <div className="mt-10 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {section === "all" ? "Your plans" : "Starred plans"}
              <span className="ml-2 font-medium text-slate-400">{shown.length}</span>
            </h2>
            <div className="flex items-center gap-2">
              <SortMenu sort={prefs.sort} onSort={(sort) => updatePrefs({ sort })} />
              <div className="flex items-center gap-0.5 rounded-xl bg-slate-200/60 p-0.5">
                {(["grid", "list"] as const).map((v) => (
                  <Tooltip key={v} label={v === "grid" ? "Grid" : "List"}>
                    <button
                      onClick={() => updatePrefs({ view: v })}
                      aria-label={v === "grid" ? "Show as grid" : "Show as list"}
                      aria-pressed={prefs.view === v}
                      className={`grid h-8 w-8 place-items-center rounded-[10px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
                        prefs.view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {v === "grid" ? <GridViewIcon size={17} /> : <ListViewIcon size={17} />}
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>
          </div>

          {shown.length === 0 ? (
            <EmptyState section={section} query={query} onNew={() => startPlan()} />
          ) : prefs.view === "grid" ? (
            <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-5">
              {shown.map((d) => (
                <PlanCard key={d.id} design={d} now={now} sort={prefs.sort} revision={revision} onDelete={onDelete} />
              ))}
            </div>
          ) : (
            <PlanList designs={shown} now={now} revision={revision} onDelete={onDelete} />
          )}
        </div>
      </main>

      {deleted && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
          <div className="pointer-events-auto flex animate-pop-in items-center gap-3 rounded-xl bg-slate-900 py-2 pl-4 pr-2 text-sm text-white shadow-pop">
            <span>
              Deleted <span className="font-semibold">{deleted.meta.name}</span>
            </span>
            <button
              onClick={() => {
                restore(deleted);
                setDeleted(null);
              }}
              className="rounded-lg px-2.5 py-1 font-semibold text-brand-200 transition-colors hover:bg-white/10"
            >
              Undo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Sidebar({
  section,
  onSection,
  allCount,
  starred,
  onNew,
}: {
  section: Section;
  onSection: (s: Section) => void;
  allCount: number;
  starred: DesignMeta[];
  onNew: () => void;
}) {
  const navItem = (id: Section, label: string, icon: React.ReactNode, count: number) => (
    <button
      onClick={() => onSection(id)}
      aria-current={section === id ? "page" : undefined}
      className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
        section === id ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
      }`}
    >
      {icon}
      <span className="flex-1 text-left">{label}</span>
      <span className="text-xs text-slate-400">{count}</span>
    </button>
  );

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white px-3 pb-4 pt-4">
      <div className="flex items-center gap-2 px-1.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-white">
          <LogoMark size={20} />
        </span>
        <span className="font-hand text-lg leading-none tracking-wide text-ink">DRAFTSMAN</span>
      </div>

      <button
        onClick={onNew}
        className="mt-5 flex h-10 items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-white transition-colors hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        <PlusIcon size={18} />
        New plan
      </button>

      <nav className="mt-5 flex flex-col gap-0.5">
        {navItem("all", "All plans", <HomeIcon size={18} />, allCount)}
        {navItem("starred", "Starred", <StarIcon size={18} />, starred.length)}
      </nav>

      {starred.length > 0 && (
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto">
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Starred</div>
          {starred.map((d) => (
            <Link
              key={d.id}
              href={`/plan/${d.id}`}
              className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <StarIcon size={14} filled className="shrink-0 text-amber-400" />
              <span className="truncate">{d.name}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-auto flex gap-2 rounded-xl bg-slate-50 p-3 text-[11.5px] leading-snug text-slate-500">
        <InfoIcon size={16} className="mt-px shrink-0 text-slate-400" />
        <span>Plans save as you draw, in this browser. Another browser or computer won&apos;t see them.</span>
      </div>
    </aside>
  );
}

/** Starting points: a blank sheet, or the outside walls of a common house shape. */
function StartRow({ onStart }: { onStart: (starter?: Starter) => void }) {
  const previews = useMemo(() => STARTERS.map((s) => ({ starter: s, plan: s.build() })), []);
  const tile =
    "group flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-float transition-shadow hover:shadow-pop focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200";
  return (
    <section className="mt-7">
      <h2 className="text-sm font-semibold text-slate-900">Start a new plan</h2>
      <div className="mt-3 grid grid-cols-4 gap-5">
        <button onClick={() => onStart()} className={tile}>
          <div className="grid aspect-[4/3] place-items-center border-b border-slate-100 bg-paper">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white transition-transform group-hover:scale-105">
              <PlusIcon size={24} />
            </span>
          </div>
          <div className="px-3.5 py-3">
            <div className="text-sm font-semibold text-slate-900">Blank plan</div>
            <div className="text-xs text-slate-500">Draw from scratch</div>
          </div>
        </button>
        {previews.map(({ starter, plan }) => (
          <button key={starter.id} onClick={() => onStart(starter)} className={tile}>
            <PlanThumbnail plan={plan} className="aspect-[4/3] w-full border-b border-slate-100" />
            <div className="px-3.5 py-3">
              <div className="text-sm font-semibold text-slate-900">{starter.name}</div>
              <div className="truncate text-xs text-slate-500">{starter.size}</div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function SortMenu({ sort, onSort }: { sort: Sort; onSort: (s: Sort) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm text-slate-600 transition-colors hover:bg-slate-200/50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        <span className="text-slate-400">Sort:</span>
        <span className="font-medium">{SORTS.find((s) => s.id === sort)!.label}</span>
        <ChevronDownIcon size={16} />
      </button>
      {open && (
        <div className={`absolute right-0 top-full z-30 mt-1.5 w-44 p-1.5 ${POPOVER_SURFACE}`}>
          {SORTS.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                onSort(s.id);
                setOpen(false);
              }}
              className={`flex h-8 w-full items-center rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-slate-100 ${
                s.id === sort ? "font-semibold text-slate-900" : "text-slate-600"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Closes a popover on a click outside it or Escape. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, ref]);
}

/** A saved plan's drawing, re-read whenever it's saved. */
function useSavedPlan(design: DesignMeta, revision: number): PersistedPlan | null {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read when the plan is saved
  return useMemo(() => readDesign(design.id), [design.id, design.updatedAt, revision]);
}

function PlanCard({
  design,
  now,
  sort,
  revision,
  onDelete,
}: {
  design: DesignMeta;
  now: number;
  sort: Sort;
  revision: number;
  onDelete: (id: string) => void;
}) {
  const plan = useSavedPlan(design, revision);
  const toggleStar = useDesignStore((s) => s.toggleStar);
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const when =
    sort === "edited"
      ? `Edited ${ago(design.updatedAt, now)}`
      : sort === "created"
        ? `Created ${ago(design.createdAt, now)}`
        : `Opened ${ago(design.openedAt, now)}`;

  return (
    <div
      className={`group relative flex flex-col rounded-2xl bg-white shadow-float transition-shadow hover:shadow-pop ${
        menuOpen ? "shadow-pop" : ""
      }`}
    >
      {/* The whole card opens the plan; the buttons on it sit above this link. */}
      <Link
        href={`/plan/${design.id}`}
        aria-label={`Open ${design.name}`}
        className="absolute inset-0 z-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      />
      <div className="pointer-events-none overflow-hidden rounded-t-2xl border-b border-slate-100">
        <PlanThumbnail plan={plan} className="block aspect-[4/3] w-full" />
      </div>

      <StarButton
        starred={design.starred}
        onClick={() => toggleStar(design.id)}
        className={`right-2.5 top-2.5 ${design.starred || menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
      />

      <div className="flex items-center gap-1 py-2.5 pl-3.5 pr-2">
        <div className="pointer-events-none min-w-0 flex-1">
          {renaming ? (
            <RenameInput design={design} onDone={() => setRenaming(false)} />
          ) : (
            <div className="truncate text-sm font-semibold text-slate-900">{design.name}</div>
          )}
          <div className="truncate text-xs text-slate-500">{when}</div>
        </div>
        <PlanMenu
          design={design}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onRename={() => setRenaming(true)}
          onDelete={() => onDelete(design.id)}
          triggerClassName={menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}
        />
      </div>
    </div>
  );
}

function PlanList({
  designs,
  now,
  revision,
  onDelete,
}: {
  designs: DesignMeta[];
  now: number;
  revision: number;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="mt-4 overflow-visible rounded-2xl bg-white shadow-float">
      <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_72px] items-center gap-4 border-b border-slate-100 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        <span>Name</span>
        <span>Size</span>
        <span>Last opened</span>
        <span>Last edited</span>
        <span />
      </div>
      {designs.map((d) => (
        <PlanRow key={d.id} design={d} now={now} revision={revision} onDelete={onDelete} />
      ))}
    </div>
  );
}

function PlanRow({
  design,
  now,
  revision,
  onDelete,
}: {
  design: DesignMeta;
  now: number;
  revision: number;
  onDelete: (id: string) => void;
}) {
  const plan = useSavedPlan(design, revision);
  const toggleStar = useDesignStore((s) => s.toggleStar);
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="group relative grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_72px] items-center gap-4 border-b border-slate-100 px-4 py-2 text-sm last:border-b-0 hover:bg-slate-50/70">
      <Link
        href={`/plan/${design.id}`}
        aria-label={`Open ${design.name}`}
        className="absolute inset-0 z-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-200"
      />
      <div className="pointer-events-none flex min-w-0 items-center gap-3">
        <PlanThumbnail plan={plan} className="h-10 w-[53px] shrink-0 overflow-hidden rounded-md ring-1 ring-slate-200" />
        {renaming ? (
          <RenameInput design={design} onDone={() => setRenaming(false)} />
        ) : (
          <span className="truncate font-semibold text-slate-900">{design.name}</span>
        )}
      </div>
      <span className="truncate text-slate-500">{summary(plan)}</span>
      <span className="text-slate-500">{ago(design.openedAt, now)}</span>
      <span className="text-slate-500">{ago(design.updatedAt, now)}</span>
      <div className="flex items-center justify-end gap-0.5">
        <StarButton
          starred={design.starred}
          onClick={() => toggleStar(design.id)}
          plain
          className={design.starred || menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}
        />
        <PlanMenu
          design={design}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onRename={() => setRenaming(true)}
          onDelete={() => onDelete(design.id)}
          triggerClassName={menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}
        />
      </div>
    </div>
  );
}

function StarButton({
  starred,
  onClick,
  className = "",
  plain = false,
}: {
  starred: boolean;
  onClick: () => void;
  className?: string;
  /** No white backing (for list rows). */
  plain?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={starred ? "Unstar" : "Star"}
      aria-pressed={starred}
      className={`z-10 grid h-8 w-8 place-items-center rounded-lg transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
        plain ? "relative hover:bg-slate-100" : "absolute bg-white/90 shadow-sm hover:bg-white"
      } ${starred ? "text-amber-400" : "text-slate-400 hover:text-slate-700"} ${className}`}
    >
      <StarIcon size={17} filled={starred} />
    </button>
  );
}

function RenameInput({ design, onDone }: { design: DesignMeta; onDone: () => void }) {
  const rename = useDesignStore((s) => s.rename);
  const [draft, setDraft] = useState(design.name);
  const finish = (save: boolean) => {
    if (save) rename(design.id, draft);
    onDone();
  };
  return (
    <input
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      aria-label="Plan name"
      maxLength={80}
      className="pointer-events-auto relative z-10 -my-0.5 -ml-1.5 h-7 w-full min-w-0 rounded-md bg-white px-1.5 text-sm font-semibold text-slate-900 outline-none ring-2 ring-brand-200"
    />
  );
}

function PlanMenu({
  design,
  open,
  onOpenChange,
  onRename,
  onDelete,
  triggerClassName = "",
}: {
  design: DesignMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const duplicate = useDesignStore((s) => s.duplicate);
  const toggleStar = useDesignStore((s) => s.toggleStar);
  const ref = useRef<HTMLDivElement>(null);
  // Opens upward when there isn't room for it below.
  const [up, setUp] = useState(false);
  useDismiss(open, ref, () => onOpenChange(false));

  const item = (label: string, icon: React.ReactNode, run: () => void, danger = false) => (
    <button
      onClick={() => {
        onOpenChange(false);
        run();
      }}
      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors ${
        danger ? "text-red-600 hover:bg-red-50" : "text-slate-700 hover:bg-slate-100"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="relative z-10" ref={ref}>
      <button
        onClick={(e) => {
          setUp(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 250);
          onOpenChange(!open);
        }}
        aria-label={`More for ${design.name}`}
        aria-expanded={open}
        className={`grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200 ${
          open ? "bg-slate-100 text-slate-900" : ""
        } ${triggerClassName}`}
      >
        <MoreIcon size={18} />
      </button>
      {open && (
        <div className={`absolute right-0 z-40 w-48 p-1.5 ${up ? "bottom-full mb-1" : "top-full mt-1"} ${POPOVER_SURFACE}`}>
          {item("Open", <OpenIcon size={17} />, () => router.push(`/plan/${design.id}`))}
          {item("Rename", <PencilIcon size={17} />, onRename)}
          {item("Duplicate", <CopyIcon size={17} />, () => duplicate(design.id))}
          {item(design.starred ? "Unstar" : "Star", <StarIcon size={17} />, () => toggleStar(design.id))}
          <div className="my-1 h-px bg-slate-100" />
          {item("Delete", <TrashIcon size={17} />, onDelete, true)}
        </div>
      )}
    </div>
  );
}

function EmptyState({ section, query, onNew }: { section: Section; query: string; onNew: () => void }) {
  const q = query.trim();
  const [title, body] = q
    ? [`No plans match “${q}”`, "Try another name."]
    : section === "starred"
      ? ["Nothing starred yet", "Star the plans you're working on to keep them here and in the sidebar."]
      : ["Your plans will show up here", "Start with a blank plan or one of the house shapes above."];
  return (
    <div className="mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-14 text-center">
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{body}</p>
      {!q && section === "all" && (
        <button
          onClick={onNew}
          className="mt-4 flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
        >
          <PlusIcon size={16} />
          New plan
        </button>
      )}
    </div>
  );
}
