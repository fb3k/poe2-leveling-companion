import { useEffect } from "react";
import { useStore, useLive, useActiveRun } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { itemKey } from "../lib/progression";
import * as timer from "../lib/timer";

/** How often a running timer is committed to storage and checked for idleness. */
const TICK_MS = 30_000;

/** Keeps the run timer saved, pauses it when the game goes quiet, finishes it at the end of the route, and clears toasts. */
export function useRunTimer() {
  const run = useActiveRun();
  const route = useContent((c) => c.route);
  const toast = useLive((l) => l.toast);

  useEffect(() => {
    const id = setInterval(() => {
      const { settings, updateTimer } = useStore.getState();
      const live = useLive.getState();
      const now = Date.now();
      if (!settings.trackTimer) return;
      // Without any log activity yet (e.g. right after the app started), count from now.
      if (live.lastActivity === null) live.set({ lastActivity: now });
      const last = useLive.getState().lastActivity ?? now;
      const idleMs = settings.idlePauseMinutes * 60_000;
      const idle = idleMs > 0 && !!live.logStatus?.ok && now - last > idleMs;
      updateTimer((t, r) => {
        if (!timer.isRunning(t)) return t;
        return idle ? timer.pause(t, r.stepKey, "idle", now, last) : timer.commit(t, r.stepKey, now);
      });
    }, TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, []);

  // The run is over once every mandatory item of the route's last step is checked.
  const last = route[route.length - 1];
  const onLast = !!last && stepIndex(route, run.stepKey) === last.index;
  const lastDone = onLast && last.step.items.filter((i) => i.category === "mandatory").every((i) => run.checked[itemKey(last.key, i.id)]);
  useEffect(() => {
    if (!lastDone) return;
    const { settings, updateTimer } = useStore.getState();
    if (settings.trackTimer) updateTimer((t, r) => (t && !t.finished ? timer.finish(t, r.stepKey, Date.now()) : t));
  }, [lastDone]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => useLive.getState().set({ toast: null }), 4000);
    return () => {
      clearTimeout(id);
    };
  }, [toast]);
}
