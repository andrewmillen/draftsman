import { readDesign, useDesignStore, type DesignMeta } from "./designs";
import { restorePlan, type PersistedPlan } from "./store";

/**
 * Plans as files, to keep a copy, move plans to another browser or computer, or send one to
 * someone. A file holds one plan or many (all of them, as a backup), each with its name, star,
 * archive and dates. Bringing a file in always adds new plans beside the ones you have: it never
 * replaces one.
 */

export const PLAN_FILE_EXT = ".draftsman";
/** What the file picker offers: our own files, and plain JSON (a plan saved by hand, say). */
export const PLAN_FILE_ACCEPT = `${PLAN_FILE_EXT},.json,application/json`;
const FILE_VERSION = 1;

type FilePlan = {
  name: string;
  starred?: boolean;
  /** When it was archived, or null if it wasn't. */
  archivedAt?: number | null;
  createdAt?: number;
  updatedAt?: number;
  plan: PersistedPlan;
};

type PlanFile = { draftsman: number; exportedAt: string; plans: FilePlan[] };

function filePlan(design: DesignMeta): FilePlan | null {
  const plan = readDesign(design.id);
  if (!plan) return null;
  return {
    name: design.name,
    starred: design.starred,
    archivedAt: design.archivedAt,
    createdAt: design.createdAt,
    updatedAt: design.updatedAt,
    plan,
  };
}

/** A name that's safe as a file name everywhere. */
function fileName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${clean || "Plan"}${PLAN_FILE_EXT}`;
}

function download(file: PlanFile, name: string) {
  const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const wrap = (plans: FilePlan[]): PlanFile => ({ draftsman: FILE_VERSION, exportedAt: new Date().toISOString(), plans });

/**
 * Saves one plan as a file named after it. `current` is the drawing as it is in the editor this
 * moment (ahead of the autosave); otherwise the saved copy is used.
 */
export function exportPlan(id: string, current?: PersistedPlan): boolean {
  const design = useDesignStore.getState().designs.find((d) => d.id === id);
  if (!design) return false;
  const entry = filePlan(design);
  if (!entry) return false;
  download(wrap([{ ...entry, plan: current ?? entry.plan }]), fileName(design.name));
  return true;
}

/** Saves every plan, archived ones too, as one file: a backup, or a way to move them all. */
export function exportAllPlans(): number {
  const plans = useDesignStore
    .getState()
    .designs.map(filePlan)
    .filter((p): p is FilePlan => p !== null);
  if (plans.length === 0) return 0;
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  download(wrap(plans), fileName(`Draftsman plans ${day}`));
  return plans.length;
}

const isPlanData = (x: unknown): x is PersistedPlan => {
  const floors = (x as PersistedPlan | null)?.floors;
  return Array.isArray(floors) && floors.length > 0 && floors.every((f) => f && typeof f === "object" && Array.isArray(f.walls));
};

const time = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : undefined);

/** The plans in a file's text, or null if it isn't a plan file. A bare plan (as kept in the browser) counts too. */
function readPlanFile(text: string, fallbackName: string): FilePlan[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (isPlanData(data)) return [{ name: fallbackName, plan: data }];
  const plans = (data as PlanFile | null)?.plans;
  if (!Array.isArray(plans)) return null;
  const found = plans
    .filter((p) => p && typeof p === "object" && isPlanData(p.plan))
    .map((p) => ({ ...p, name: typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 80) : fallbackName }));
  return found.length > 0 ? found : null;
}

export type ImportResult = {
  /** The plans added, in the order they were in the files. */
  added: { id: string; name: string }[];
  /** Files that weren't plans, by name. */
  failed: string[];
};

/** Adds the plans in some files as new plans. Nothing you already have is changed. */
export async function importPlanFiles(files: Iterable<File>): Promise<ImportResult> {
  const result: ImportResult = { added: [], failed: [] };
  const create = useDesignStore.getState().create;
  for (const file of files) {
    const base = file.name.replace(/\.(draftsman|json)$/i, "").trim() || "Imported plan";
    const plans = readPlanFile(await file.text().catch(() => ""), base);
    if (!plans) {
      result.failed.push(file.name);
      continue;
    }
    for (const p of plans) {
      const archivedAt = time(p.archivedAt) ?? null;
      const id = create({
        name: p.name,
        plan: restorePlan(p.plan),
        keep: { starred: archivedAt === null && !!p.starred, archivedAt, createdAt: time(p.createdAt), updatedAt: time(p.updatedAt) },
      });
      const name = useDesignStore.getState().designs.find((d) => d.id === id)?.name ?? p.name;
      result.added.push({ id, name });
    }
  }
  return result;
}
