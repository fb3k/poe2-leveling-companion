import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useStore, useLive } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { matchArea, routeKnowsArea } from "../lib/progression";
import { inTauri } from "./useWindowEffects";

type LogEvent =
  | { type: "area"; areaId: string; areaLevel: number }
  | { type: "scene"; name: string }
  | { type: "level"; character: string; class: string; level: number };

/** Starts/stops the Rust log tailer and applies its events to the route. */
export function useLogWatcher() {
  const autoProgress = useStore((s) => s.settings.autoProgress);
  const trackLevel = useStore((s) => s.settings.trackLevel);
  const logPath = useStore((s) => s.settings.logPath);
  const setSettings = useStore((s) => s.setSettings);
  const enabled = autoProgress || trackLevel;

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

  useEffect(() => {
    if (!inTauri) return;
    const unStatus = listen<{ ok: boolean; error?: string }>("log-status", (e) =>
      useLive.getState().set({ logStatus: { ok: e.payload.ok, error: e.payload.error ?? undefined } }),
    );
    const unEvent = listen<LogEvent>("log-event", (e) => {
      const ev = e.payload;
      const { settings, setStep, updateRun } = useStore.getState();
      const run = useStore.getState().runs.find((r) => r.id === useStore.getState().activeRunId);
      const live = useLive.getState();
      const { route } = useContent.getState();

      const apply = (m: ReturnType<typeof matchArea>) => {
        if (m.action === "advance") {
          setStep(route[m.index].key);
          live.set({ suggestion: null });
        } else if (m.action === "suggest") live.set({ suggestion: m.index });
        else if (m.action === "stay") live.set({ suggestion: null });
      };

      if (ev.type === "area") {
        live.set({ area: { id: ev.areaId, level: ev.areaLevel } });
        if (!settings.autoProgress) return;
        if (routeKnowsArea(route, ev.areaId)) {
          pendingNameMatch.current = false;
          apply(matchArea(route, stepIndex(route, run?.stepKey ?? null), { areaId: ev.areaId }, settings.progressMode));
        } else pendingNameMatch.current = true;
      } else if (ev.type === "scene") {
        live.set({ area: { ...(live.area ?? {}), name: ev.name } });
        if (!settings.autoProgress || !pendingNameMatch.current) return;
        pendingNameMatch.current = false;
        apply(matchArea(route, stepIndex(route, run?.stepKey ?? null), { name: ev.name }, settings.progressMode));
      } else if (ev.type === "level" && settings.trackLevel && run) {
        // Bind the run to the first character seen; ignore other characters' level-ups.
        if (run.character && run.character !== ev.character) return;
        updateRun({ character: ev.character, charClass: ev.class, charLevel: ev.level });
      }
    });
    return () => {
      unStatus.then((f) => f());
      unEvent.then((f) => f());
    };
  }, []);
}
