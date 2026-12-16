"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { followOtherTabs, readDesign, useDesignStore, type DesignMeta } from "@/lib/designs";
import { PLAN_FILE_ACCEPT, exportAllPlans, exportPlan, importPlanFiles } from "@/lib/planFiles";
import { STARTER_NAME, starterPlan } from "@/lib/starter";
import { measureRoom } from "@/lib/rooms";
import type { PersistedPlan } from "@/lib/store";
import PlanThumbnail from "./PlanThumbnail";
import { POPOVER_SURFACE, Tooltip } from "../ui/primitives";
import {
  ArchiveIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  GridViewIcon,
  HomeIcon,
  ImportIcon,
  InfoIcon,
  ListViewIcon,
  LogoMark,
  MoreIcon,
  OpenIcon,
  PencilIcon,
  PlusIcon,
  RestoreIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
} from "../ui/Icons";

type Section = "all" | "starred" | "archive";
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
/** A note at the foot of the page, with maybe one thing to do about it (Undo, Open). */
type Toast = { message: React.ReactNode; action?: { label: string; run: () => void } };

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
 * The home page: start a new plan (blank, or the first time from a small finished house), and
 * find, open, rename, star, duplicate or archive the ones you have. A plan is only deleted from
 * the archive, and only after a warning. Laid out like a whiteboard app's dashboard: a sidebar,
 * then your plans as cards or a list.
 */
export default function Home() {
  const router = useRouter();
  const designs = useDesignStore((s) => s.designs);
  const revision = useDesignStore((s) => s.revision);
  const create = useDesignStore((s) => s.create);
  const archive = useDesignStore((s) => s.archive);
  const unarchive = useDesignStore((s) => s.unarchive);
  const remove = useDesignStore((s) => s.remove);

  const [section, setSection] = useState<Section>("all");
  const [query, setQuery] = useState("");
  const [prefs, setPrefs] = useState(loadPrefs);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<Toast | null>(null);
  /** Files are being dragged over the page. */
  const [dropping, setDropping] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The archived plan being deleted, while the warning is up. */
  const [deleting, setDeleting] = useState<DesignMeta | null>(null);

  useEffect(() => followOtherTabs(), []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const updatePrefs = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  };

  const startPlan = () => {
    const id = create();
    router.push(`/plan/${id}`);
  };

  const startFromHouse = () => {
    const id = create({ name: STARTER_NAME, plan: starterPlan() });
    router.push(`/plan/${id}`);
  };

  /** Adds the plans in some files, then says what came in (and what didn't). */
  const importFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const { added, failed } = await importPlanFiles(files);
    const bad = failed.length === 1 ? `“${failed[0]}” isn't a Draftsman plan` : `${failed.length} files weren't Draftsman plans`;
    if (added.length === 0) {
      setToast({ message: failed.length > 0 ? `Nothing imported: ${bad}` : "Nothing imported" });
      return;
    }
    const kept = new Set(added.map((a) => a.id));
    const anyActive = useDesignStore.getState().designs.some((d) => kept.has(d.id) && d.archivedAt === null);
    setSection(anyActive ? "all" : "archive");
    setQuery("");
    const one = added.length === 1 ? added[0] : null;
    setToast({
      message: (
        <>
          Imported {one ? <span className="font-semibold">{one.name}</span> : `${added.length} plans`}
          {failed.length > 0 && <span className="text-slate-300"> · {bad}</span>}
        </>
      ),
      action: one ? { label: "Open", run: () => router.push(`/plan/${one.id}`) } : undefined,
    });
  };

  const exportAll = () => {
    const n = exportAllPlans();
    setToast({ message: n > 0 ? `Exported ${n} plan${n === 1 ? "" : "s"} to one file` : "No plans to export yet" });
  };

  const actions: PlanActions = {
    onArchive: (design) => {
      archive(design.id);
      setToast({
        message: (
          <>
            Archived <span className="font-semibold">{design.name}</span>
          </>
        ),
        action: { label: "Undo", run: () => unarchive(design.id) },
      });
    },
    onRestore: (design) => unarchive(design.id),
    onDelete: setDeleting,
  };

  const active = designs.filter((d) => d.archivedAt === null);
  const putAway = designs.filter((d) => d.archivedAt !== null);
  const starred = active.filter((d) => d.starred);
  const q = query.trim().toLowerCase();
  const shown = sortDesigns(section === "starred" ? starred : section === "archive" ? putAway : active, prefs.sort).filter(
    (d) => !q || d.name.toLowerCase().includes(q)
  );
  // Nothing drawn yet: offer somewhere to start, instead of an empty list.
  const fresh = section === "all" && active.length === 0 && !q;

  return (
    <div
      className="relative flex h-screen bg-paper text-slate-800"
      onDragEnter={(e) => hasFiles(e) && setDropping(true)}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        // Only when leaving the page, not when moving between things on it.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        void importFiles([...e.dataTransfer.files]);
      }}
    >
      <input
        ref={fileInput}
        type="file"
        accept={PLAN_FILE_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void importFiles(files);
        }}
      />
      <Sidebar
        section={section}
        onSection={setSection}
        allCount={active.length}
        archivedCount={putAway.length}
        starred={sortDesigns(starred, "name")}
        onNew={() => startPlan()}
        onImport={() => fileInput.current?.click()}
        onExportAll={exportAll}
        canExport={designs.length > 0}
      />

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-10 pb-24 pt-8">
          <div className="flex items-center justify-between gap-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {section === "all" ? "Plans" : section === "starred" ? "Starred" : "Archive"}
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

          {fresh ? (
            <FirstPlan first={designs.length === 0} onBlank={() => startPlan()} onHouse={startFromHouse} />
          ) : (
            <>
              <div className="mt-7 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  {section === "all" ? "Your plans" : section === "starred" ? "Starred plans" : "Archived plans"}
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
                <EmptyState section={section} query={query} />
              ) : prefs.view === "grid" ? (
                <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-5">
                  {shown.map((d) => (
                    <PlanCard key={d.id} design={d} now={now} sort={prefs.sort} revision={revision} actions={actions} />
                  ))}
                </div>
              ) : (
                <PlanList designs={shown} now={now} revision={revision} actions={actions} />
              )}
            </>
          )}
        </div>
      </main>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
          <div
            role="status"
            className={`pointer-events-auto flex max-w-xl animate-pop-in items-center gap-3 rounded-xl bg-slate-900 py-2 pl-4 text-sm text-white shadow-pop ${
              toast.action ? "pr-2" : "pr-4"
            }`}
          >
            <span className="min-w-0">{toast.message}</span>
            {toast.action && (
              <button
                onClick={() => {
                  toast.action!.run();
                  setToast(null);
                }}
                className="shrink-0 rounded-lg px-2.5 py-1 font-semibold text-brand-200 transition-colors hover:bg-white/10"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        </div>
      )}

      {dropping && (
        <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-paper/80 p-6">
          <div className="flex animate-pop-in flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-white px-12 py-10 text-center shadow-pop">
            <ImportIcon size={28} className="text-slate-500" />
            <div className="mt-3 text-sm font-semibold text-slate-900">Drop to import</div>
            <p className="mt-1 text-sm text-slate-500">Each plan comes in as a new plan. Nothing you have is changed.</p>
          </div>
        </div>
      )}

      {deleting && (
        <DeleteDialog
          design={deleting}
          onCancel={() => setDeleting(null)}
          onDelete={() => {
            remove(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

function Sidebar({
  section,
  onSection,
  allCount,
  archivedCount,
  starred,
  onNew,
  onImport,
  onExportAll,
  canExport,
}: {
  section: Section;
  onSection: (s: Section) => void;
  allCount: number;
  archivedCount: number;
  starred: DesignMeta[];
  onNew: () => void;
  onImport: () => void;
  onExportAll: () => void;
  canExport: boolean;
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
        <span className="font-hand text-lg leading-none text-ink">DRAFTSMAN</span>
      </div>

      <button
        onClick={onNew}
        className="mt-5 flex h-10 items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-white transition-colors hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        <PlusIcon size={18} />
        New plan
      </button>
      <button
        onClick={onImport}
        className="mt-2 flex h-9 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
      >
        <ImportIcon size={18} />
        Import
      </button>

      <nav className="mt-5 flex flex-col gap-0.5">
        {navItem("all", "All plans", <HomeIcon size={18} />, allCount)}
        {navItem("starred", "Starred", <StarIcon size={18} />, starred.length)}
        {navItem("archive", "Archive", <ArchiveIcon size={18} />, archivedCount)}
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
        <span>
          Plans save as you draw, in this browser. Another browser or computer won&apos;t see them
          {canExport ? (
            <>
              : to move them or keep a copy,{" "}
              <button
                onClick={onExportAll}
                className="font-semibold text-slate-700 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-slate-900 hover:decoration-slate-500"
              >
                export them all
              </button>
              .
            </>
          ) : (
            "."
          )}
        </span>
      </div>
    </aside>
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

/** Whether a drag carries files (not text or a link dragged from the page). */
const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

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

/** What a plan's menu can do to it beyond itself: put it away, bring it back, or (from the archive) delete it. */
type PlanActions = {
  onArchive: (design: DesignMeta) => void;
  onRestore: (design: DesignMeta) => void;
  onDelete: (design: DesignMeta) => void;
};

function PlanCard({
  design,
  now,
  sort,
  revision,
  actions,
}: {
  design: DesignMeta;
  now: number;
  sort: Sort;
  revision: number;
  actions: PlanActions;
}) {
  const plan = useSavedPlan(design, revision);
  const toggleStar = useDesignStore((s) => s.toggleStar);
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const when =
    design.archivedAt !== null
      ? `Archived ${ago(design.archivedAt, now)}`
      : sort === "edited"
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

      {design.archivedAt === null && (
        <StarButton
          starred={design.starred}
          onClick={() => toggleStar(design.id)}
          className={`right-2.5 top-2.5 ${design.starred || menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
        />
      )}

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
          actions={actions}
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
  actions,
}: {
  designs: DesignMeta[];
  now: number;
  revision: number;
  actions: PlanActions;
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
        <PlanRow key={d.id} design={d} now={now} revision={revision} actions={actions} />
      ))}
    </div>
  );
}

function PlanRow({
  design,
  now,
  revision,
  actions,
}: {
  design: DesignMeta;
  now: number;
  revision: number;
  actions: PlanActions;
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
        {design.archivedAt === null && (
          <StarButton
            starred={design.starred}
            onClick={() => toggleStar(design.id)}
            plain
            className={design.starred || menuOpen ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}
          />
        )}
        <PlanMenu
          design={design}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onRename={() => setRenaming(true)}
          actions={actions}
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
  actions,
  triggerClassName = "",
}: {
  design: DesignMeta;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRename: () => void;
  actions: PlanActions;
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
          setUp(window.innerHeight - e.currentTarget.getBoundingClientRect().bottom < 290);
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
          {design.archivedAt === null ? (
            <>
              {item("Rename", <PencilIcon size={17} />, onRename)}
              {item("Duplicate", <CopyIcon size={17} />, () => duplicate(design.id))}
              {item("Export", <DownloadIcon size={17} />, () => exportPlan(design.id))}
              {item(design.starred ? "Unstar" : "Star", <StarIcon size={17} />, () => toggleStar(design.id))}
              <div className="my-1 h-px bg-slate-100" />
              {item("Archive", <ArchiveIcon size={17} />, () => actions.onArchive(design))}
            </>
          ) : (
            <>
              {item("Restore", <RestoreIcon size={17} />, () => actions.onRestore(design))}
              {item("Export", <DownloadIcon size={17} />, () => exportPlan(design.id))}
              <div className="my-1 h-px bg-slate-100" />
              {item("Delete", <TrashIcon size={17} />, () => actions.onDelete(design), true)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function EmptyState({ section, query }: { section: Section; query: string }) {
  const q = query.trim();
  const [title, body] = q
    ? [`No plans match “${q}”`, "Try another name."]
    : section === "starred"
      ? ["Nothing starred yet", "Star the plans you're working on to keep them here and in the sidebar."]
      : section === "archive"
        ? ["Nothing in the archive", "Archive a plan to put it away. It's kept here until you delete it."]
        : ["No plans here", "Start one, and it saves as you draw."];
  return (
    <div className="mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-14 text-center">
      <div className="text-sm font-semibold text-slate-900">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{body}</p>
    </div>
  );
}

/** Before there are any plans: two ways to begin, a blank sheet or a small house already drawn. */
function FirstPlan({ first, onBlank, onHouse }: { first: boolean; onBlank: () => void; onHouse: () => void }) {
  const house = useMemo(() => starterPlan(), []);
  const card =
    "group flex w-[260px] flex-col rounded-2xl bg-white text-left shadow-float transition-shadow hover:shadow-pop focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200";
  return (
    <div className="mt-7">
      <h2 className="text-sm font-semibold text-slate-900">{first ? "Start your first plan" : "Start a plan"}</h2>
      <p className="mt-1 text-sm text-slate-500">It saves as you draw.</p>
      <div className="mt-4 flex flex-wrap gap-5">
        <button onClick={onBlank} className={card}>
          <span className="relative block overflow-hidden rounded-t-2xl border-b border-slate-100">
            <PlanThumbnail plan={null} bare className="block aspect-[4/3] w-full" />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white shadow-float transition-transform group-hover:scale-105">
                <PlusIcon size={22} />
              </span>
            </span>
          </span>
          <span className="block px-3.5 py-2.5">
            <span className="block text-sm font-semibold text-slate-900">Blank plan</span>
            <span className="block text-xs text-slate-500">An empty sheet. Draw your own walls.</span>
          </span>
        </button>
        <button onClick={onHouse} className={card}>
          <span className="block overflow-hidden rounded-t-2xl border-b border-slate-100">
            <PlanThumbnail plan={house} className="block aspect-[4/3] w-full" />
          </span>
          <span className="block px-3.5 py-2.5">
            <span className="block text-sm font-semibold text-slate-900">{STARTER_NAME}</span>
            <span className="block text-xs text-slate-500">A small finished house to look around and change.</span>
          </span>
        </button>
      </div>
    </div>
  );
}

/** The warning before a plan is deleted for good. Cancel is the easy way out: it has the focus, and Escape or a click outside does the same. */
function DeleteDialog({ design, onCancel, onDelete }: { design: DesignMeta; onCancel: () => void; onDelete: () => void }) {
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancelRef.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-plan-title"
        aria-describedby="delete-plan-body"
        className="w-full max-w-sm animate-pop-in rounded-2xl bg-white p-5 shadow-pop"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-600">
            <TrashIcon size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="delete-plan-title" className="break-words text-base font-semibold text-slate-900">
              Delete “{design.name}”?
            </h2>
            <p id="delete-plan-body" className="mt-1 text-sm leading-snug text-slate-500">
              The plan will be gone for good. This can&apos;t be undone.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            autoFocus
            onClick={onCancel}
            className="h-9 rounded-xl px-3.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-200"
          >
            Cancel
          </button>
          <button
            onClick={onDelete}
            className="h-9 rounded-xl bg-red-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-200"
          >
            Delete plan
          </button>
        </div>
      </div>
    </div>
  );
}
