import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { useStore, useLive, type HotkeyAction } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { isCheckable, visibleItems } from "./filter";
import { itemKey } from "./progression";
import * as timer from "./timer";

/** Shared actions, used by buttons, global hotkeys and the tray menu. */

const activeRun = () => {
  const s = useStore.getState();
  return s.runs.find((r) => r.id === s.activeRunId) ?? s.runs[0];
};

export function goToIndex(i: number) {
  const { route } = useContent.getState();
  if (route.length === 0) return;
  const idx = Math.max(0, Math.min(route.length - 1, i));
  useStore.getState().setStep(route[idx].key);
  useLive.getState().set({ suggestion: null });
}

export function step(delta: number) {
  const { route } = useContent.getState();
  goToIndex(stepIndex(route, activeRun().stepKey) + delta);
}

/** Checks the first unchecked visible item in the current zone; with none left, moves to the next zone. */
export function checkNext() {
  const { route } = useContent.getState();
  const { settings, setChecked } = useStore.getState();
  const run = activeRun();
  const cur = route[stepIndex(route, run.stepKey)];
  if (!cur) return;
  const items = visibleItems(cur.step, { show: settings.show, hideChecked: false }, (id) => !!run.checked[itemKey(cur.key, id)]);
  const next = items.find((it) => isCheckable(it) && !run.checked[itemKey(cur.key, it.id)]);
  if (next) setChecked([itemKey(cur.key, next.id)], true);
  else step(1);
}

export async function setView(view: "compact" | "overview") {
  const { settings, setSettings } = useStore.getState();
  if (view === settings.view) return;
  const sizes = { ...settings.windowSizes, [settings.view]: { w: window.innerWidth, h: window.innerHeight } };
  setSettings({ view, windowSizes: sizes });
  const target = sizes[view] ?? (view === "overview" ? { w: 760, h: 820 } : { w: 400, h: 680 });
  try {
    await getCurrentWindow().setSize(new LogicalSize(target.w, target.h));
  } catch {
    /* not running in Tauri (browser preview) */
  }
}

export const toggleView = () => setView(useStore.getState().settings.view === "compact" ? "overview" : "compact");

export function toggleOnTop() {
  const { settings, setSettings } = useStore.getState();
  setSettings({ alwaysOnTop: !settings.alwaysOnTop });
}

export function toggleClickThrough() {
  const live = useLive.getState();
  live.set({ clickThrough: !live.clickThrough });
}

export async function toggleVisible() {
  const w = getCurrentWindow();
  if (await w.isVisible()) await w.hide();
  else {
    await w.show();
    await w.setFocus();
  }
}

/** Key of the step the active run is on (the route's first step if unset). */
export function currentStepKey(): string | null {
  const { route } = useContent.getState();
  return route[stepIndex(route, activeRun().stepKey)]?.key ?? null;
}

/** Starts the timer if it hasn't been started, otherwise pauses or resumes it. A finished run is left alone. */
export function toggleTimer() {
  if (!useStore.getState().settings.trackTimer) return;
  const now = Date.now();
  const key = currentStepKey();
  // A fresh run has no step yet; pin it so the first zone's time is counted.
  if (key && !activeRun().stepKey) useStore.getState().setStep(key);
  useStore.getState().updateTimer((t) => {
    if (!t) return timer.startTimer(now, key);
    if (t.finished) return t;
    return timer.isRunning(t) ? timer.pause(t, key, "user", now) : timer.resume(t, now);
  });
}

export function finishTimer() {
  const key = currentStepKey();
  useStore.getState().updateTimer((t) => t && timer.finish(t, key, Date.now()));
}

export function resetTimer() {
  useStore.getState().updateTimer(() => undefined);
}

/** Asks first, then starts the active run over: level 1 at the first zone, no checkmarks, timer or deaths. */
export function confirmResetRun() {
  const ok = confirm(
    "Reset this run?\n\nThis clears all checkmarks, the timer, splits and deaths, and puts you back at the first zone as a level 1 character. It can't be undone.",
  );
  if (!ok) return;
  useStore.getState().resetRun();
  useLive.getState().set({ browseAct: null, toast: null });
}

export const HOTKEY_ACTIONS: Record<HotkeyAction, () => void> = {
  toggleTimer,
  next: () => step(1),
  prev: () => step(-1),
  checkNext,
  toggleView,
  toggleOnTop,
  toggleClickThrough,
  toggleVisible: () => void toggleVisible(),
};
