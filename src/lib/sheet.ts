import { create } from "zustand";
import { setSheetStyle, type SheetStyle } from "./drafting";

/**
 * How the drawing sheet looks: ink on paper, a blueprint, or whichever matches the system's
 * light or dark setting. A preference for this browser, not part of any plan.
 */
export type SheetSetting = SheetStyle | "system";

const STORAGE_KEY = "draftsman:sheet";

const darkQuery = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

function readSetting(): SheetSetting {
  if (typeof window === "undefined") return "paper";
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === "paper" || saved === "blueprint" || saved === "system" ? saved : "paper";
}

function resolve(setting: SheetSetting): SheetStyle {
  if (setting !== "system") return setting;
  return darkQuery?.matches ? "blueprint" : "paper";
}

type SheetState = {
  setting: SheetSetting;
  /** The style in effect, with "system" worked out. */
  style: SheetStyle;
  setSetting: (setting: SheetSetting) => void;
};

const initial = readSetting();
setSheetStyle(resolve(initial));

export const useSheetStore = create<SheetState>()((set) => ({
  setting: initial,
  style: resolve(initial),
  setSetting: (setting) => {
    window.localStorage.setItem(STORAGE_KEY, setting);
    const style = resolve(setting);
    // Swap the drawing's colors before anything re-renders with them.
    setSheetStyle(style);
    set({ setting, style });
  },
}));

// "Match system" follows the system as it changes, e.g. at sunset.
darkQuery?.addEventListener("change", () => {
  const { setting, style: current } = useSheetStore.getState();
  const style = resolve(setting);
  if (style === current) return;
  setSheetStyle(style);
  useSheetStore.setState({ style });
});
