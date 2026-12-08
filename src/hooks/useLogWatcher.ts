import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useStore, useLive } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { matchArea, routeKnowsArea, stepMatches } from "../lib/progression";
import { findRewardItem, isPairedWeaponSetLine, isPassiveLine } from "../lib/rewards";
import * as timer from "../lib/timer";
import { inTauri } from "./useWindowEffects";

type LogEvent =
  | { type: "area"; areaId: string; areaLevel: number }
  | { type: "scene"; name: string }
  | { type: "level"; character: string; class: string; level: number }
  | { type: "reward"; character: string | null; text: string }
  | { type: "death"; character: string }
  | { type: "gameClosed" }
  | { type: "activity" };

/** Starts/stops the Rust log tailer and applies its events to the route. */
export function useLogWatcher() {
  const logPath = useStore((st) => st.settings.logPath);
  const setSettings = useStore((st) => st.setSettings);
  const enabled = useStore(({ settings: s }) => s.autoProgress || s.trackLevel || s.autoCheckRewards || s.trackTimer || s.trackDeaths);

  // Auto-detect the log path on first run.
  useEffect(() => {
    if (logPath || !inTauri) return;
    invoke<string | null>("detect_log_path").then((p) => p && setSettings({ logPath: p }));
  }, [logPath, setSettings]);

  useEffect(() => {
    const live = useLive.getState();
    if (!inTauri) return;
    if (!enabled || !logPath) {
      invoke("stop_log_watch");
      live.set({ logStatus: null });
      return;
    }
    invoke("start_log_watch", { path: logPath }).catch((e) => live.set({ logStatus: { ok: false, error: String(e) } }));
    return () => {
      invoke("stop_log_watch");
    };
  }, [enabled, logPath]);

  // "area" lines carry the id; a following "scene" line carries the display name. If the route doesn't
  // know the id (content without areaIds), we fall back to matching the scene name.
  const pendingNameMatch = useRef(false);
  // Passive point rewards are logged as two lines (regular + weapon set); only the first one ticks an item.
  const lastPassiveAt = useRef(0);

  useEffect(() => {
    if (!inTauri) return;
    const unStatus = listen<{ ok: boolean; error?: string }>("log-status", (e) =>
      useLive.getState().set({ logStatus: { ok: e.payload.ok, error: e.payload.error ?? undefined } }),
    );
    const unEvent = listen<LogEvent>("log-event", (e) => {
      const ev = e.payload;
      const st = useStore.getState();
      const { settings, setStep, updateRun, updateTimer } = st;
      const run = st.runs.find((r) => r.id === st.activeRunId);
      const live = useLive.getState();
      const { route } = useContent.getState();
      const idx = stepIndex(route, run?.stepKey ?? null);
      const now = Date.now();
      // Events naming another character than the one this run follows are ignored.
      const otherChar = (c: string | null) => !!c && !!run?.character && c !== run.character;

      const apply = (m: ReturnType<typeof matchArea>) => {
        if (m.action === "advance") {
          setStep(route[m.index].key);
          live.set({ suggestion: null });
        } else if (m.action === "suggest") live.set({ suggestion: m.index });
        else if (m.action === "stay") live.set({ suggestion: null });
      };

      if (ev.type === "activity") {
        live.set({ lastActivity: now });
        // Idle pauses resume as soon as the game writes to the log again.
        if (settings.trackTimer && run?.timer?.paused === "idle") updateTimer((t) => t && timer.resume(t, now));
      } else if (ev.type === "gameClosed") {
        if (settings.trackTimer) updateTimer((t, r) => t && timer.pause(t, r.stepKey, "closed", now));
      } else if (ev.type === "area") {
        live.set({ area: { id: ev.areaId, level: ev.areaLevel }, lastActivity: now });
        if (settings.trackTimer) {
          const first = route[0];
          // Only a run that is still at the start: entering the first zone from mid-campaign is another character.
          if (!run?.timer && settings.autoStartTimer && first && idx <= 1 && stepMatches(first.step, { areaId: ev.areaId })) {
            if (!run?.stepKey) setStep(first.key);
            updateTimer(() => timer.startTimer(now, first.key));
          }
          else if (run?.timer && (run.timer.paused === "idle" || run.timer.paused === "closed"))
            updateTimer((t) => t && timer.resume(t, now));
        }
        if (!settings.autoProgress) return;
        if (routeKnowsArea(route, ev.areaId)) {
          pendingNameMatch.current = false;
          apply(matchArea(route, idx, { areaId: ev.areaId }, settings.progressMode));
        } else pendingNameMatch.current = true;
      } else if (ev.type === "scene") {
        live.set({ area: { ...(live.area ?? {}), name: ev.name } });
        if (!settings.autoProgress || !pendingNameMatch.current) return;
        pendingNameMatch.current = false;
        apply(matchArea(route, idx, { name: ev.name }, settings.progressMode));
      } else if (ev.type === "level" && settings.trackLevel && run) {
        // Bind the run to the first character seen; ignore other characters' level-ups.
        if (otherChar(ev.character)) return;
        updateRun({ character: ev.character, charClass: ev.class, charLevel: ev.level });
      } else if (ev.type === "reward" && settings.autoCheckRewards && run) {
        if (otherChar(ev.character)) return;
        if (isPairedWeaponSetLine(ev.text, now - lastPassiveAt.current)) return;
        if (isPassiveLine(ev.text)) lastPassiveAt.current = now;
        const key = findRewardItem(route, idx, ev.text, (k) => !!run.checked[k]);
        if (key) {
          st.setChecked([key], true);
          const [stepKey, id] = key.split("#");
          const item = route.find((r) => r.key === stepKey)?.step.items.find((i) => i.id === id);
          live.set({ toast: `✓ ${item?.reward ?? item?.text ?? "Reward"} (from the log)` });
        }
      } else if (ev.type === "death" && settings.trackDeaths && run && route[idx]) {
        if (otherChar(ev.character)) return;
        st.addDeath(route[idx].key);
      }
    });
    return () => {
      unStatus.then((f) => f());
      unEvent.then((f) => f());
    };
  }, []);
}
