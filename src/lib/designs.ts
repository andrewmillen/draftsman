import { create } from "zustand";
import { nanoid } from "nanoid";
import { blankPlan, restorePlan, toPersisted, usePlanStore, type PersistedPlan, type PlanState } from "./store";
import { useIssueStore } from "./issues";

/**
 * Your plans, each saved in this browser under its own key, with a small index of names and
 * dates that the home page lists. The open plan lives in the plan store (store.ts); this module
 * loads a plan into it and saves it back as you work.
 */

export type DesignMeta = {
  id: string;
  name: string;
  /** Times in ms since the epoch. */
  createdAt: number;
  /** Last change to the drawing itself (not to the view). */
  updatedAt: number;
  openedAt: number;
  starred: boolean;
  /** When it was put in the archive; null while it's among your plans. Only an archived plan can be deleted. */
  archivedAt: number | null;
};

const INDEX_KEY = "draftsman:designs";
/** Where the one plan was kept before there could be several. */
const LEGACY_KEY = "draftsman:plan";
const SAVE_DEBOUNCE_MS = 250;
export const UNTITLED = "Untitled plan";

const dataKey = (id: string) => `draftsman:design:${id}`;

function readJSON(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error("Draftsman: couldn't save", err);
  }
}

function isMeta(x: unknown): x is DesignMeta {
  const m = x as DesignMeta;
  return !!m && typeof m.id === "string" && typeof m.name === "string" && typeof m.updatedAt === "number";
}

/** The index, created on first visit, bringing along the plan from before there could be several. */
function loadIndex(): DesignMeta[] {
  const saved = readJSON(INDEX_KEY);
  if (Array.isArray(saved)) {
    return saved.filter(isMeta).map((m) => ({
      ...m,
      createdAt: typeof m.createdAt === "number" ? m.createdAt : m.updatedAt,
      openedAt: typeof m.openedAt === "number" ? m.openedAt : m.updatedAt,
      starred: !!m.starred,
      archivedAt: typeof m.archivedAt === "number" ? m.archivedAt : null,
    }));
  }
  const designs: DesignMeta[] = [];
  const legacy = readJSON(LEGACY_KEY) as { state?: unknown } | null;
  const plan = legacy?.state ? restorePlan(legacy.state) : null;
  if (plan && plan.floors.some((f) => f.walls.length > 0)) {
    const now = Date.now();
    const id = nanoid(10);
    writeJSON(dataKey(id), plan);
    designs.push({ id, name: "My first plan", createdAt: now, updatedAt: now, openedAt: now, starred: false, archivedAt: null });
    // The old copy stays put, untouched, in case it's ever needed.
  }
  writeJSON(INDEX_KEY, designs);
  return designs;
}

/** The next free "Untitled plan", "Untitled plan 2", ... */
function freeName(base: string, designs: DesignMeta[]): string {
  const taken = new Set(designs.map((d) => d.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

type DesignState = {
  designs: DesignMeta[];
  /** Bumped whenever a plan's drawing is saved, so previews redraw. */
  revision: number;
  /** Re-reads the index (another tab may have changed it). */
  reload: () => void;
  /**
   * Makes a plan and returns its id. Without a starting plan it's blank; one started from a plan
   * is framed to fit when first opened. `keep` carries over a plan's star, archive and dates (when
   * it comes in from a file).
   */
  create: (options?: { name?: string; plan?: PersistedPlan; keep?: Partial<Pick<DesignMeta, "starred" | "archivedAt" | "createdAt" | "updatedAt">> }) => string;
  rename: (id: string, name: string) => void;
  duplicate: (id: string) => string | null;
  toggleStar: (id: string) => void;
  /** Puts a plan away in the archive, out of the list but kept. */
  archive: (id: string) => void;
  /** Brings a plan back from the archive. */
  unarchive: (id: string) => void;
  /** Deletes a plan for good. Only one in the archive: anything else is left alone. Returns whether it went. */
  remove: (id: string) => boolean;
  touch: (id: string, patch: Partial<Pick<DesignMeta, "openedAt" | "updatedAt">>) => void;
};

export const useDesignStore = create<DesignState>()((set, get) => {
  const commit = (designs: DesignMeta[]) => {
    writeJSON(INDEX_KEY, designs);
    set({ designs });
  };

  return {
    designs: typeof window === "undefined" ? [] : loadIndex(),
    revision: 0,

    reload: () => set((s) => ({ designs: loadIndex(), revision: s.revision + 1 })),

    create: (options) => {
      const now = Date.now();
      const id = nanoid(10);
      const designs = get().designs;
      const name = options?.name?.trim() ? freeName(options.name.trim(), designs) : freeName(UNTITLED, designs);
      // A starting plan has no view of its own yet (undefined keys aren't saved).
      writeJSON(dataKey(id), options?.plan ? { ...options.plan, zoom: undefined, pan: undefined } : blankPlan());
      const keep = options?.keep ?? {};
      commit([
        {
          id,
          name,
          createdAt: keep.createdAt ?? now,
          updatedAt: keep.updatedAt ?? now,
          openedAt: now,
          starred: keep.starred ?? false,
          archivedAt: keep.archivedAt ?? null,
        },
        ...designs,
      ]);
      return id;
    },

    rename: (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      commit(get().designs.map((d) => (d.id === id ? { ...d, name: clean } : d)));
    },

    duplicate: (id) => {
      const source = get().designs.find((d) => d.id === id);
      const data = readJSON(dataKey(id));
      if (!source) return null;
      const now = Date.now();
      const copy: DesignMeta = {
        id: nanoid(10),
        name: freeName(`${source.name} copy`, get().designs),
        createdAt: now,
        updatedAt: now,
        openedAt: now,
        starred: false,
        archivedAt: null,
      };
      writeJSON(dataKey(copy.id), data ?? blankPlan());
      const designs = get().designs;
      const at = designs.indexOf(source);
      commit([...designs.slice(0, at + 1), copy, ...designs.slice(at + 1)]);
      return copy.id;
    },

    toggleStar: (id) => commit(get().designs.map((d) => (d.id === id ? { ...d, starred: !d.starred } : d))),

    archive: (id) => commit(get().designs.map((d) => (d.id === id && d.archivedAt === null ? { ...d, archivedAt: Date.now() } : d))),

    unarchive: (id) => commit(get().designs.map((d) => (d.id === id ? { ...d, archivedAt: null } : d))),

    remove: (id) => {
      const designs = get().designs;
      const design = designs.find((d) => d.id === id);
      if (!design || design.archivedAt === null) return false;
      window.localStorage.removeItem(dataKey(id));
      commit(designs.filter((d) => d.id !== id));
      return true;
    },

    touch: (id, patch) => {
      const designs = get().designs;
      if (!designs.some((d) => d.id === id)) return;
      commit(designs.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    },
  };
});

/** A saved plan, read for a preview. Null if it's missing. */
export function readDesign(id: string): PersistedPlan | null {
  const data = readJSON(dataKey(id));
  return data ? restorePlan(data) : null;
}

/**
 * Loads a plan into the editor. Returns false if there's no such plan. A plan saved without a
 * view of its own (a starter, say) is framed to fit once the canvas is ready.
 */
export function openDesign(id: string): boolean {
  if (!useDesignStore.getState().designs.some((d) => d.id === id)) return false;
  const data = readJSON(dataKey(id)) as Partial<PersistedPlan> | null;
  usePlanStore.getState().loadPlan(restorePlan(data), { fit: !data || typeof data.zoom !== "number" });
  // Issues belong to the plan that was open before.
  useIssueStore.setState({ issues: [], hubOpen: false, hoveredId: null });
  return true;
}

const SAVED_KEYS: (keyof PersistedPlan)[] = Object.keys(blankPlan()) as (keyof PersistedPlan)[];

/**
 * Saves the open plan as it changes (a moment after it stops changing, and right away if the
 * page is hidden or closed), and notes when it was opened and last edited. Returns a function
 * that saves anything pending and stops.
 */
export function startAutosave(id: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let edited = false;

  const save = () => {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    writeJSON(dataKey(id), toPersisted(usePlanStore.getState()));
    if (edited) {
      edited = false;
      useDesignStore.getState().touch(id, { updatedAt: Date.now() });
    }
  };

  const unsubscribe = usePlanStore.subscribe((state: PlanState, prev: PlanState) => {
    if (!SAVED_KEYS.some((k) => state[k] !== prev[k])) return;
    if (state.floors !== prev.floors || state.northAngle !== prev.northAngle) edited = true;
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DEBOUNCE_MS);
  });

  const onVisibility = () => document.visibilityState === "hidden" && save();
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", onVisibility);
  useDesignStore.getState().touch(id, { openedAt: Date.now() });

  return () => {
    save();
    unsubscribe();
    window.removeEventListener("pagehide", save);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

/** Keeps the list current when plans change in another tab. Returns a function that stops. */
export function followOtherTabs(): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith("draftsman:")) useDesignStore.getState().reload();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

// Handy for poking at the list from the browser console while developing.
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { draftsmanDesigns: typeof useDesignStore }).draftsmanDesigns = useDesignStore;
}
