import { create } from "zustand";
import type { Issue, IssueFix } from "./checks";
import { usePlanStore } from "./store";
import { PIXELS_PER_FOOT } from "./units";

/**
 * The plan's current issues, shared by the issues list in the header and the clouds on the
 * drawing. They're worked out once the plan settles (see IssueWatcher), so nothing new gets
 * flagged in the middle of a drag or while a wall is still being drawn.
 */
type IssueState = {
  /** Every issue on the active floor, ignored ones included, most serious first. */
  issues: Issue[];
  /** The issues list is open: every issue gets a cloud, not just the ones that won't work. */
  hubOpen: boolean;
  /** The issue under the pointer in the list, drawn heavier on the plan. */
  hoveredId: string | null;
  setIssues: (issues: Issue[]) => void;
  setHubOpen: (open: boolean) => void;
  setHovered: (id: string | null) => void;
};

export const useIssueStore = create<IssueState>()((set) => ({
  issues: [],
  hubOpen: false,
  hoveredId: null,
  setIssues: (issues) => set({ issues }),
  setHubOpen: (hubOpen) => set({ hubOpen, hoveredId: null }),
  setHovered: (hoveredId) => set({ hoveredId }),
}));

/** The issues still to deal with (not ignored), numbered in order: what the list and clouds show. */
export function useOpenIssues(): { issue: Issue; number: number }[] {
  const issues = useIssueStore((s) => s.issues);
  const ignored = usePlanStore((s) => s.ignoredIssues);
  const skip = new Set(ignored);
  return issues.filter((i) => !skip.has(i.id)).map((issue, i) => ({ issue, number: i + 1 }));
}

/** Applies an issue's fix as one undo step. */
export function applyFix(fix: IssueFix) {
  const store = usePlanStore.getState();
  store.transact(() => {
    for (const step of fix.steps) {
      if (step.type === "flip") usePlanStore.getState().flipDoor(step.openingId, step.part);
      else if (step.type === "move") usePlanStore.getState().moveNode(step.nodeId, step.point);
      else if (step.type === "fixture") usePlanStore.getState().updateFixture(step.fixtureId, step.patch);
      else if (step.type === "walls") usePlanStore.getState().restyleWalls(step.wallIds, step.pick);
      else usePlanStore.getState().updateOpening(step.openingId, step.patch);
    }
  });
}

/** Brings an issue into view and selects what it's about, so its menu opens with the details. */
export function showIssue(issue: Issue) {
  const store = usePlanStore.getState();
  if (issue.area.length > 0) {
    const xs = issue.area.map((p) => p.x);
    const ys = issue.area.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    // Room for the header, rails and the menu that opens beside it.
    const fit = Math.min((viewW - 260) / Math.max(1, w * PIXELS_PER_FOOT), (viewH - 320) / Math.max(1, h * PIXELS_PER_FOOT));
    const zoom = Math.min(2.5, Math.max(0.5, fit));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    store.setZoom(zoom);
    store.setPan({ x: viewW / 2 - cx * PIXELS_PER_FOOT * zoom, y: viewH / 2 - cy * PIXELS_PER_FOOT * zoom });
  }
  store.setTool("select");
  const opening = issue.targets.openings?.[0];
  const room = issue.targets.rooms?.[0];
  const wall = issue.targets.walls?.[0];
  const fixture = issue.targets.fixtures?.[0];
  const counter = issue.targets.counters?.[0];
  if (opening) store.selectOpening(opening);
  else if (fixture) store.selectFixture(fixture);
  else if (counter) store.selectCounter(counter);
  else if (room) store.selectRoom(room);
  else if (wall) store.selectWall(wall);
}

// Handy for poking at the checks from the browser console while developing.
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  (window as unknown as { draftsmanIssues: typeof useIssueStore }).draftsmanIssues = useIssueStore;
}
