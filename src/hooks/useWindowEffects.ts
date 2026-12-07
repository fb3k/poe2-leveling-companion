import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { useStore, useLive, type HotkeyAction } from "../state/store";
import { useContent } from "../state/content";
import { HOTKEY_ACTIONS, toggleClickThrough, toggleOnTop } from "../lib/actions";

const inTauri = "__TAURI_INTERNALS__" in window;

/** Syncs window flags, global hotkeys, tray actions and the content folder with settings. */
export function useWindowEffects() {
  const alwaysOnTop = useStore((s) => s.settings.alwaysOnTop);
  const hotkeys = useStore((s) => s.settings.hotkeys);
  const hotkeysEnabled = useStore((s) => s.settings.hotkeysEnabled);
  const contentDir = useStore((s) => s.settings.contentDir);
  const clickThrough = useLive((s) => s.clickThrough);

  useEffect(() => {
    if (inTauri) getCurrentWindow().setAlwaysOnTop(alwaysOnTop).catch(console.error);
  }, [alwaysOnTop]);

  useEffect(() => {
    if (inTauri) getCurrentWindow().setIgnoreCursorEvents(clickThrough).catch(console.error);
  }, [clickThrough]);

  useEffect(() => {
    useContent.getState().reload(contentDir);
  }, [contentDir]);

  useEffect(() => {
    if (!inTauri) return;
    let cancelled = false;
    (async () => {
      await unregisterAll();
      if (!hotkeysEnabled || cancelled) return;
      for (const [action, accel] of Object.entries(hotkeys) as [HotkeyAction, string][]) {
        if (!accel) continue;
        try {
          await register(accel, (e) => {
            if (e.state === "Pressed") HOTKEY_ACTIONS[action]();
          });
        } catch (err) {
          console.warn(`hotkey ${accel} for ${action} failed:`, err);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hotkeys, hotkeysEnabled]);

  useEffect(() => {
    if (!inTauri) return;
    const un = listen<string>("tray-action", (e) => {
      if (e.payload === "toggleOnTop") toggleOnTop();
      if (e.payload === "toggleClickThrough") toggleClickThrough();
    });
    return () => {
      un.then((f) => f());
    };
  }, []);
}

export { inTauri };
