import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore, useActiveRun, useLive } from "./state/store";
import { useContent, stepIndex } from "./state/content";
import { useLogWatcher } from "./hooks/useLogWatcher";
import { useWindowEffects, inTauri } from "./hooks/useWindowEffects";
import { TitleBar } from "./components/TitleBar";
import { CompactView } from "./components/CompactView";
import { OverviewView } from "./components/OverviewView";
import { SettingsPanel } from "./components/SettingsPanel";
import { ActBar } from "./components/ActBar";
import { RunStats } from "./components/RunStats";
import { useRunTimer } from "./hooks/useRunTimer";
import "./styles.css";

export default function App() {
  useLogWatcher();
  useWindowEffects();
  useRunTimer();
  const s = useStore((st) => st.settings);
  const run = useActiveRun();
  const route = useContent((c) => c.route);
  const { settingsOpen, clickThrough, toast } = useLive();
  const cur = route[stepIndex(route, run.stepKey)];

  const style = {
    "--bg-alpha": s.opacity,
    "--font-scale": s.fontScale,
  } as React.CSSProperties;

  const subtitle = cur ? `${cur.act.short} · ${cur.index + 1}/${route.length}${run.charLevel ? ` · lv ${run.charLevel}` : ""}` : undefined;

  return (
    <div className={`app theme-${s.theme} density-${s.density} view-${s.view} ${clickThrough ? "click-through" : ""}`} style={style}>
      <TitleBar title={cur?.act.name ?? "POE2 Leveling Companion"} subtitle={subtitle} />
      {!settingsOpen && (s.showActBar || s.view === "overview") && <ActBar />}
      {!settingsOpen && <RunStats />}
      <main className="content">{settingsOpen ? <SettingsPanel /> : s.view === "compact" ? <CompactView /> : <OverviewView />}</main>
      {toast && <div className="toast">{toast}</div>}
      {inTauri && (
        <div className="resize-grip" onMouseDown={(e) => { e.preventDefault(); getCurrentWindow().startResizeDragging("SouthEast"); }} title="Resize" />
      )}
    </div>
  );
}
