import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore, useLive } from "../state/store";
import { confirmResetRun, step, toggleOnTop, toggleView } from "../lib/actions";
import { inTauri } from "../hooks/useWindowEffects";

export function TitleBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const s = useStore((st) => st.settings);
  const live = useLive();
  const logState = !s.autoProgress && !s.trackLevel ? "off" : live.logStatus?.ok ? "ok" : live.logStatus ? "err" : "wait";
  const logTitle = {
    off: "Log tracking off",
    ok: `Watching Client.txt${live.area?.name ? ` · in ${live.area.name}` : ""}`,
    err: `Log error: ${live.logStatus?.error ?? ""}`,
    wait: s.logPath ? "Connecting to Client.txt…" : "Client.txt not found. Set the path in Settings",
  }[logState];

  return (
    <div className="titlebar" data-tauri-drag-region>
      <div className="title" data-tauri-drag-region>
        <span className="title-main" data-tauri-drag-region>
          {title}
        </span>
        {subtitle && (
          <span className="title-sub" data-tauri-drag-region>
            {subtitle}
          </span>
        )}
      </div>
      <span className={`log-dot ${logState}`} title={logTitle} />
      <button className="tb" title="Previous zone" onClick={() => step(-1)}>
        ‹
      </button>
      <button className="tb" title="Next zone" onClick={() => step(1)}>
        ›
      </button>
      <button className="tb" title={s.view === "compact" ? "Act overview" : "Compact view"} onClick={toggleView}>
        {s.view === "compact" ? "☰" : "▭"}
      </button>
      <button className="tb" title="Reset run (start over at level 1)" onClick={confirmResetRun}>
        ↺
      </button>
      <button className={`tb ${s.alwaysOnTop ? "on" : ""}`} title="Always on top" onClick={toggleOnTop}>
        📌
      </button>
      <button className="tb" title="Settings" onClick={() => live.set({ settingsOpen: !live.settingsOpen })}>
        ⚙
      </button>
      {inTauri && (
        <>
          <button className="tb" title="Minimize" onClick={() => getCurrentWindow().minimize()}>
            –
          </button>
          <button className="tb close" title="Close" onClick={() => getCurrentWindow().close()}>
            ×
          </button>
        </>
      )}
    </div>
  );
}
