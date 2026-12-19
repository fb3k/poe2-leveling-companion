import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ToggleCategory } from "../data/schema";
import type { ProgressMode } from "../lib/progression";
import * as timer from "../lib/timer";
import type { RunTimer } from "../lib/timer";
import { migrateRun } from "../lib/migrate";

export type HotkeyAction =
  | "next"
  | "prev"
  | "toggleView"
  | "toggleOnTop"
  | "checkNext"
  | "toggleClickThrough"
  | "toggleVisible"
  | "toggleTimer";

export const HOTKEY_LABELS: Record<HotkeyAction, string> = {
  next: "Next zone",
  prev: "Previous zone",
  checkNext: "Check next item",
  toggleView: "Toggle compact / overview",
  toggleOnTop: "Toggle always on top",
  toggleClickThrough: "Toggle click-through",
  toggleVisible: "Show / hide window",
  toggleTimer: "Start / pause run timer",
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
  /** Tick permanent buffs off when Client.txt reports them ("has received …"). */
  autoCheckRewards: boolean;
  /** Run timer with act splits. */
  trackTimer: boolean;
  /** Start the timer when the character enters the first zone of the route. */
  autoStartTimer: boolean;
  /** Pause the timer after this many minutes without new log lines (0 = never). */
  idlePauseMinutes: number;
  trackDeaths: boolean;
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
    league: true,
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
  autoCheckRewards: true,
  trackTimer: true,
  autoStartTimer: true,
  idlePauseMinutes: 10,
  trackDeaths: true,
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
    toggleTimer: "CommandOrControl+Alt+P",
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
  /** Absent until the timer is started. */
  timer?: RunTimer;
  /** Deaths per route step key. */
  deaths?: Record<string, number>;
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
  /** Applies a timer change to the active run. `fn` receives the run's timer (undefined if not started). */
  updateTimer: (fn: (t: RunTimer | undefined, run: Run) => RunTimer | undefined) => void;
  /** Counts a death in the given route step. */
  addDeath: (stepKey: string) => void;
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
        setStep: (stepKey) =>
          patchActive((r) =>
            r.stepKey === stepKey
              ? r
              : { ...r, stepKey, timer: r.timer && timer.changeStep(r.timer, r.stepKey, stepKey, Date.now()) },
          ),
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
        resetRun: () =>
          // A fresh level-1 character at the first zone. The character binding is cleared too, so the next
          // character seen in the log (likely a new one) is picked up.
          patchActive((r) => ({
            ...newRun(r.name),
            id: r.id,
            charLevel: 1,
          })),
        updateTimer: (fn) => patchActive((r) => ({ ...r, timer: fn(r.timer, r) })),
        addDeath: (k) => patchActive((r) => ({ ...r, deaths: { ...r.deaths, [k]: (r.deaths?.[k] ?? 0) + 1 } })),
        importState: (imp) =>
          set((s) => {
            const runs = Array.isArray(imp.runs) && imp.runs.length ? imp.runs.map(migrateRun) : s.runs;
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
        // A timer still running from the last session was stopped by closing the app: its time up to the last
        // periodic commit is kept, and it resumes when the game is played again.
        const runs = p.runs
          ?.map((r) =>
            r.timer?.resumedAt != null ? { ...r, timer: { ...r.timer, resumedAt: null, paused: "closed" as const } } : r,
          )
          .map(migrateRun);
        return { ...current, ...p, ...(runs ? { runs } : {}), settings: mergeSettings(p.settings ?? {}) };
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
  /** Wall-clock time of the last new Client.txt lines (for the timer's idle pause). */
  lastActivity: number | null;
  /** Short message shown briefly at the bottom, e.g. when a reward is ticked off from the log. */
  toast: string | null;
  set: (p: Partial<Omit<LiveState, "set">>) => void;
}

export const useLive = create<LiveState>((set) => ({
  logStatus: null,
  area: null,
  suggestion: null,
  clickThrough: false,
  settingsOpen: false,
  browseAct: null,
  lastActivity: null,
  toast: null,
  set: (p) => set(p),
}));
