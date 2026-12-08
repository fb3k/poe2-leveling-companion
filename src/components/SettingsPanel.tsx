import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { useStore, useLive, useActiveRun, HOTKEY_LABELS, type HotkeyAction, type Settings } from "../state/store";
import { useContent } from "../state/content";
import { CATEGORY_INFO, type ToggleCategory } from "../data/schema";
import { inTauri } from "../hooks/useWindowEffects";

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [openS, setOpen] = useState(defaultOpen);
  return (
    <section className="set-section">
      <h3 onClick={() => setOpen(!openS)}>
        {openS ? "▾" : "▸"} {title}
      </h3>
      {openS && <div className="set-body">{children}</div>}
    </section>
  );
}

function Toggle({ k, label, hint }: { k: keyof Settings; label: string; hint?: string }) {
  const v = useStore((s) => s.settings[k]) as boolean;
  const setSettings = useStore((s) => s.setSettings);
  return (
    <label className="row" title={hint}>
      <input type="checkbox" checked={v} onChange={(e) => setSettings({ [k]: e.target.checked } as Partial<Settings>)} />
      <span>{label}</span>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function Slider({ k, label, min, max, step, fmt }: { k: keyof Settings; label: string; min: number; max: number; step: number; fmt: (v: number) => string }) {
  const v = useStore((s) => s.settings[k]) as number;
  const setSettings = useStore((s) => s.setSettings);
  return (
    <label className="row">
      <span className="lbl">{label}</span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => setSettings({ [k]: Number(e.target.value) } as Partial<Settings>)} />
      <span className="val">{fmt(v)}</span>
    </label>
  );
}

const KEY_MAP: Record<string, string> = {
  ArrowRight: "Right", ArrowLeft: "Left", ArrowUp: "Up", ArrowDown: "Down", " ": "Space",
  PageUp: "PageUp", PageDown: "PageDown", Home: "Home", End: "End", Insert: "Insert", Delete: "Delete",
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
};

function toAccelerator(e: React.KeyboardEvent): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  let key = KEY_MAP[e.key] ?? KEY_MAP[e.code];
  if (!key) {
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^Numpad\d$/.test(e.code)) key = "num" + e.code.slice(6);
    else if (/^F\d{1,2}$/.test(e.key)) key = e.key;
    else return null;
  }
  const mods = [e.ctrlKey && "CommandOrControl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean);
  // Bare letters/digits would steal normal typing in game, so require a modifier for them.
  if (mods.length === 0 && !/^F\d+$/.test(key) && !key.startsWith("num")) return null;
  return [...mods, key].join("+");
}

function HotkeyInput({ action }: { action: HotkeyAction }) {
  const accel = useStore((s) => s.settings.hotkeys[action]);
  const setHotkey = useStore((s) => s.setHotkey);
  const [rec, setRec] = useState(false);
  return (
    <div className="row">
      <span className="lbl">{HOTKEY_LABELS[action]}</span>
      <input
        className={`hotkey ${rec ? "rec" : ""}`}
        readOnly
        value={rec ? "Press keys… (Esc clears)" : accel.replace("CommandOrControl", "Ctrl") || "(none)"}
        onFocus={() => setRec(true)}
        onBlur={() => setRec(false)}
        onKeyDown={(e) => {
          e.preventDefault();
          if (e.key === "Escape") {
            setHotkey(action, "");
            (e.target as HTMLInputElement).blur();
            return;
          }
          const a = toAccelerator(e);
          if (a) {
            setHotkey(action, a);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </div>
  );
}

export function SettingsPanel() {
  const s = useStore((st) => st.settings);
  const st = useStore();
  const run = useActiveRun();
  const live = useLive();
  const problems = useContent((c) => c.problems);
  const [msg, setMsg] = useState("");

  const browseLog = async () => {
    const p = await open({ filters: [{ name: "Client log", extensions: ["txt"] }], multiple: false });
    if (typeof p === "string") st.setSettings({ logPath: p });
  };
  const detectLog = async () => {
    const p = await invoke<string | null>("detect_log_path");
    if (p) st.setSettings({ logPath: p });
    setMsg(p ? `Found ${p}` : "Could not find Client.txt automatically. Use Browse.");
  };
  const browseContent = async () => {
    const p = await open({ directory: true, multiple: false });
    if (typeof p === "string") st.setSettings({ contentDir: p });
  };
  const exportState = async () => {
    const p = await save({ defaultPath: "poe2-companion-backup.json", filters: [{ name: "JSON", extensions: ["json"] }] });
    if (!p) return;
    const data = JSON.stringify({ settings: st.settings, runs: st.runs, activeRunId: st.activeRunId }, null, 2);
    await invoke("write_text_file", { path: p, contents: data });
    setMsg("Exported.");
  };
  const importState = async () => {
    const p = await open({ filters: [{ name: "JSON", extensions: ["json"] }], multiple: false });
    if (typeof p !== "string") return;
    try {
      st.importState(JSON.parse(await invoke<string>("read_text_file", { path: p })));
      setMsg("Imported.");
    } catch (e) {
      setMsg(`Import failed: ${e}`);
    }
  };

  return (
    <div className="settings">
      <div className="settings-head">
        <b>Settings</b>
        <button className="link" onClick={() => live.set({ settingsOpen: false })}>
          Done
        </button>
      </div>
      {msg && <div className="msg">{msg}</div>}

      <Section title="What to show in each zone">
        <label className="row disabled" title="Always shown">
          <input type="checkbox" checked disabled />
          <span>{CATEGORY_INFO.mandatory.label}</span>
          <span className="hint">always on</span>
        </label>
        {(Object.keys(s.show) as ToggleCategory[]).map((c) => (
          <label className="row" key={c} title={CATEGORY_INFO[c].description}>
            <input type="checkbox" checked={s.show[c]} onChange={(e) => st.setShow(c, e.target.checked)} />
            <span>
              <span className={`cat-badge cat-${c}`}>{CATEGORY_INFO[c].short}</span> {CATEGORY_INFO[c].label}
            </span>
          </label>
        ))}
        <hr />
        <Toggle k="showRewardChips" label="Reward chips (e.g. +30 Spirit)" />
        <Toggle k="showWaypoint" label="Waypoint indicator" />
        <Toggle k="showLevelWarning" label="Warn when over- or under-levelled" />
        <Toggle k="showRewardsSummary" label="Permanent-buff summary per act" />
        <Toggle k="showStepNotes" label="Zone purpose notes" />
        <Toggle k="showVerifyMarks" label='Mark unverified info with "?"' />
        <Toggle k="hideChecked" label="Hide checked items" />
        <Slider k="previewCount" label="Upcoming zones shown" min={0} max={5} step={1} fmt={(v) => String(v)} />
        <Slider k="previousCount" label="Previous zones shown" min={0} max={5} step={1} fmt={(v) => String(v)} />
        <Toggle k="showActBar" label="Act buttons along the top" />
      </Section>

      <Section title="Window & appearance">
        <Toggle k="alwaysOnTop" label="Always on top" hint="Needs the game in windowed or borderless mode" />
        <label className="row">
          <input type="checkbox" checked={live.clickThrough} onChange={(e) => live.set({ clickThrough: e.target.checked })} />
          <span>Click-through</span>
          <span className="hint">The mouse passes through the window. Turn this off with the hotkey or the tray menu.</span>
        </label>
        <Slider k="opacity" label="Background opacity" min={0.3} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Slider k="fontScale" label="Text size" min={0.8} max={1.4} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} />
        <label className="row">
          <span className="lbl">Theme</span>
          <select value={s.theme} onChange={(e) => st.setSettings({ theme: e.target.value as Settings["theme"] })}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label className="row">
          <span className="lbl">Density</span>
          <select value={s.density} onChange={(e) => st.setSettings({ density: e.target.value as Settings["density"] })}>
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
          </select>
        </label>
      </Section>

      <Section title="Auto-progress (Client.txt)">
        <Toggle k="autoProgress" label="Advance to the next zone automatically" />
        <Toggle k="trackLevel" label="Track character level from the log" />
        <label className="row">
          <span className="lbl">When you enter a zone off-route</span>
          <select value={s.progressMode} onChange={(e) => st.setSettings({ progressMode: e.target.value as Settings["progressMode"] })}>
            <option value="forward">Ask before jumping</option>
            <option value="anywhere">Jump automatically</option>
          </select>
        </label>
        <div className="row col">
          <span className="lbl">Client.txt path</span>
          <input className="path" value={s.logPath} onChange={(e) => st.setSettings({ logPath: e.target.value })} placeholder="…\Path of Exile 2\logs\Client.txt" />
          {inTauri && (
            <div className="btns">
              <button onClick={browseLog}>Browse…</button>
              <button onClick={detectLog}>Auto-detect</button>
            </div>
          )}
          {live.logStatus && !live.logStatus.ok && <span className="err">{live.logStatus.error}</span>}
        </div>
      </Section>

      <Section title="Rewards, timer & deaths (Client.txt)">
        <Toggle k="autoCheckRewards" label="Tick off permanent buffs when the log reports them" />
        <Toggle k="trackTimer" label="Run timer with act splits" />
        {s.trackTimer && (
          <>
            <Toggle k="autoStartTimer" label="Start the timer when a new character enters the first zone" />
            <Slider
              k="idlePauseMinutes"
              label="Pause when the game is idle for"
              min={0}
              max={30}
              step={1}
              fmt={(v) => (v === 0 ? "never" : `${v} min`)}
            />
          </>
        )}
        <Toggle k="trackDeaths" label="Count deaths" />
        <span className="hint">
          The timer also pauses when the game closes, and resumes when you play again. A run's splits are compared with your fastest finished run.
        </span>
      </Section>

      <Section title="Global hotkeys" defaultOpen={false}>
        <Toggle k="hotkeysEnabled" label="Enable global hotkeys" />
        {(Object.keys(HOTKEY_LABELS) as HotkeyAction[]).map((a) => (
          <HotkeyInput key={a} action={a} />
        ))}
      </Section>

      <Section title="Runs / characters" defaultOpen={false}>
        <div className="row">
          <span className="lbl">Active run</span>
          <select value={st.activeRunId} onChange={(e) => st.selectRun(e.target.value)}>
            {st.runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.character ? ` (${r.character}${r.charLevel ? ` lv${r.charLevel}` : ""})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <span className="lbl">Name</span>
          <input value={run.name} onChange={(e) => st.updateRun({ name: e.target.value })} />
        </div>
        {run.character && (
          <div className="row">
            <span className="hint">
              Tracking {run.character} ({run.charClass}).{" "}
              <button className="link" onClick={() => st.updateRun({ character: undefined, charClass: undefined, charLevel: undefined })}>
                Unlink
              </button>
            </span>
          </div>
        )}
        <div className="btns">
          <button onClick={() => st.addRun(`Run ${st.runs.length + 1}`)}>New run</button>
          <button onClick={() => confirm("Clear all progress and checkmarks for this run?") && st.resetRun()}>Reset run</button>
          <button onClick={() => confirm(`Delete "${run.name}"?`) && st.deleteRun(run.id)}>Delete run</button>
        </div>
      </Section>

      <Section title="Content" defaultOpen={false}>
        <div className="row col">
          <span className="lbl">Extra content folder (optional)</span>
          <span className="hint">
            Any act .json files in this folder load on top of the built-in guide. An act with the same id replaces the built-in one, so you can add new acts or fix
            zones without rebuilding. See CONTENT_GUIDE.md.
          </span>
          <input className="path" value={s.contentDir} onChange={(e) => st.setSettings({ contentDir: e.target.value })} />
          {inTauri && (
            <div className="btns">
              <button onClick={browseContent}>Browse…</button>
              <button onClick={() => useContent.getState().reload(s.contentDir)}>Reload</button>
            </div>
          )}
        </div>
        {problems.length > 0 ? (
          <ul className="problems">
            {problems.map((p, i) => (
              <li key={i} className={p.severity}>
                [{p.source}] {p.message}
              </li>
            ))}
          </ul>
        ) : (
          <div className="hint">Content OK.</div>
        )}
      </Section>

      <Section title="Backup" defaultOpen={false}>
        {inTauri && (
          <div className="btns">
            <button onClick={exportState}>Export settings & progress…</button>
            <button onClick={importState}>Import…</button>
          </div>
        )}
        <button onClick={() => confirm("Reset all settings to defaults? (Progress is kept.)") && st.resetSettings()}>Reset settings to defaults</button>
      </Section>
    </div>
  );
}
