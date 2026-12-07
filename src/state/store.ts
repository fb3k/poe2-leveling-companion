import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ToggleCategory } from "../data/schema";
import type { ProgressMode } from "../lib/progression";

export type HotkeyAction = "next" | "prev" | "toggleView" | "toggleOnTop" | "checkNext" | "toggleClickThrough" | "toggleVisible";

export const HOTKEY_LABELS: Record<HotkeyAction, string> = {
  next: "Next zone",
  prev: "Previous zone",
  checkNext: "Check next item",
  toggleView: "Toggle compact / overview",
  toggleOnTop: "Toggle always on top",
  toggleClickThrough: "Toggle click-through",
  toggleVisible: "Show / hide window",
};

export interface Settings {
  show: Record<ToggleCategory, boolean>;
  // zone extras
  showWaypoint: boolean;
  showLevelWarning: boolean;
  showRewardsSummary: boolean;
  showVerifyMarks: boolean;
  showRewardChips: boolean;
  showStepNotes: boolean;
  hideChecked: boolean;
  previewCount: number;
  previousCount: number;
  showActBar: boolean;
  // window & appearance
  view: "compact" | "overview";
  alwaysOnTop: boolean;
  opacity: number; // background opacity 0.3..1
  fontScale: number; // 0.8..1.4
  theme: "dark" | "light";
  density: "compact" | "comfortable";
  windowSizes: Partial<Record<"compact" | "overview", { w: number; h: number }>>;
  // log
  autoProgress: boolean;
  logPath: string;
  progressMode: ProgressMode;
  trackLevel: boolean;
  // content
  contentDir: string;
  // hotkeys
  hotkeysEnabled: boolean;
  hotkeys: Record<HotkeyAction, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  show: {
    boss: true,
    layout: true,
    recommended: true,
    optional: false,
    quest: true,
    trial: true,
    vendor: true,
    craft: false,
  },
  showWaypoint: true,
  showLevelWarning: true,
  showRewardsSummary: true,
  showVerifyMarks: true,
  showRewardChips: true,
  showStepNotes: true,
  hideChecked: false,
  previewCount: 2,
  previousCount: 1,
  showActBar: true,
  view: "compact",
  alwaysOnTop: true,
  opacity: 0.92,
  fontScale: 1,
  theme: "dark",
  density: "compact",
  windowSizes: {},
  autoProgress: true,
  logPath: "",
  progressMode: "forward",
  trackLevel: true,
  contentDir: "",
  hotkeysEnabled: true,
  hotkeys: {
    next: "CommandOrControl+Alt+Right",
    prev: "CommandOrControl+Alt+Left",
    checkNext: "CommandOrControl+Alt+Down",
    toggleView: "CommandOrControl+Alt+O",
    toggleOnTop: "CommandOrControl+Alt+T",
    toggleClickThrough: "CommandOrControl+Alt+X",
    toggleVisible: "CommandOrControl+Alt+H",
  },
};

export interface Run {
  id: string;
  name: string;
  stepKey: string | null;
  checked: Record<string, true>;
  character?: string;
  charClass?: string;
  charLevel?: number;
  createdAt: number;
}

const newRun = (name: string): Run => ({
  id: Math.random().toString(36).slice(2, 10),
  name,
  stepKey: null,
  checked: {},
  createdAt: Date.now(),
});

interface PersistedState {
  settings: Settings;
  runs: Run[];
  activeRunId: string;
}

interface Actions {
  setSettings: (patch: Partial<Settings>) => void;
  setShow: (cat: ToggleCategory, on: boolean) => void;
  setHotkey: (action: HotkeyAction, accel: string) => void;
  resetSettings: () => void;
  setStep: (stepKey: string) => void;
  toggleChecked: (itemKey: string) => void;
  setChecked: (itemKeys: string[], on: boolean) => void;
  updateRun: (patch: Partial<Run>) => void;
  addRun: (name: string) => void;
  selectRun: (id: string) => void;
  deleteRun: (id: string) => void;
  resetRun: () => void;
  importState: (s: Partial<PersistedState>) => void;
}

const firstRun = newRun("Run 1");

export const useStore = create<PersistedState & Actions>()(
  persist(
    (set) => {
      const patchActive = (fn: (r: Run) => Run) =>
        set((s) => ({ runs: s.runs.map((r) => (r.id === s.activeRunId ? fn(r) : r)) }));
      return {
        settings: DEFAULT_SETTINGS,
        runs: [firstRun],
        activeRunId: firstRun.id,
        setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
        setShow: (cat, on) => set((s) => ({ settings: { ...s.settings, show: { ...s.settings.show, [cat]: on } } })),
        setHotkey: (action, accel) =>
          set((s) => ({ settings: { ...s.settings, hotkeys: { ...s.settings.hotkeys, [action]: accel } } })),
        resetSettings: () => set({ settings: DEFAULT_SETTINGS }),
        setStep: (stepKey) => patchActive((r) => ({ ...r, stepKey })),
        toggleChecked: (k) =>
          patchActive((r) => {
            const checked = { ...r.checked };
            if (checked[k]) delete checked[k];
            else checked[k] = true;
            return { ...r, checked };
          }),
        setChecked: (keys, on) =>
          patchActive((r) => {
            const checked = { ...r.checked };
            for (const k of keys) {
              if (on) checked[k] = true;
              else delete checked[k];
            }
            return { ...r, checked };
          }),
        updateRun: (patch) => patchActive((r) => ({ ...r, ...patch })),
        addRun: (name) =>
          set((s) => {
            const r = newRun(name);
            return { runs: [...s.runs, r], activeRunId: r.id };
          }),
        selectRun: (id) => set({ activeRunId: id }),
        deleteRun: (id) =>
          set((s) => {
            const runs = s.runs.filter((r) => r.id !== id);
            if (runs.length === 0) runs.push(newRun("Run 1"));
            return { runs, activeRunId: runs.some((r) => r.id === s.activeRunId) ? s.activeRunId : runs[0].id };
          }),
        resetRun: () => patchActive((r) => ({ ...r, stepKey: null, checked: {}, charLevel: undefined })),
        importState: (imp) =>
          set((s) => {
            const runs = Array.isArray(imp.runs) && imp.runs.length ? imp.runs : s.runs;
            return {
              settings: imp.settings ? mergeSettings(imp.settings) : s.settings,
              runs,
              activeRunId: runs.some((r) => r.id === imp.activeRunId) ? imp.activeRunId! : runs[0].id,
            };
          }),
      };
    },
    {
      name: "poe2-companion",
      version: 1,
      partialize: (s) => ({ settings: s.settings, runs: s.runs, activeRunId: s.activeRunId }),
      // New settings added in later versions get their defaults.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PersistedState>;
        return { ...current, ...p, settings: mergeSettings(p.settings ?? {}) };
      },
    },
  ),
);

function mergeSettings(s: Partial<Settings>): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    show: { ...DEFAULT_SETTINGS.show, ...(s.show ?? {}) },
    hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(s.hotkeys ?? {}) },
  };
}

export const useActiveRun = () => useStore((s) => s.runs.find((r) => r.id === s.activeRunId) ?? s.runs[0]);

/** Live, non-persisted state (log status, current area, pending jump suggestion). */
interface LiveState {
  logStatus: { ok: boolean; error?: string } | null;
  area: { id?: string; level?: number; name?: string } | null;
  suggestion: number | null;
  clickThrough: boolean;
  settingsOpen: boolean;
  /** Act picked in the act bar (null = follow the current act). */
  browseAct: string | null;
  set: (p: Partial<Omit<LiveState, "set">>) => void;
}

export const useLive = create<LiveState>((set) => ({
  logStatus: null,
  area: null,
  suggestion: null,
  clickThrough: false,
  settingsOpen: false,
  browseAct: null,
  set: (p) => set(p),
}));
