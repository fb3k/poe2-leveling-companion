import { useEffect } from "react";
import { useStore, useActiveRun, useLive } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { goToIndex } from "../lib/actions";

/**
 * Act buttons along the top. In the overview, a button picks which act is listed.
 * In the compact view, it opens a zone picker for that act (click a zone to jump to it).
 */
export function ActBar() {
  const view = useStore((s) => s.settings.view);
  const run = useActiveRun();
  const { acts, route } = useContent();
  const browseAct = useLive((s) => s.browseAct);
  const set = useLive((s) => s.set);
  const idx = stepIndex(route, run.stepKey);
  const curAct = route[idx]?.act.id ?? null;

  // Follow the player into a new act, and close any open picker when the view changes.
  useEffect(() => {
    set({ browseAct: null });
  }, [curAct, view, set]);

  if (acts.length === 0) return null;
  const shownAct = view === "overview" ? (browseAct ?? curAct) : browseAct;
  const pickerSteps = view === "compact" && browseAct ? route.filter((r) => r.act.id === browseAct) : [];

  const onAct = (id: string) => {
    if (view === "overview") set({ browseAct: id === curAct ? null : id });
    else set({ browseAct: browseAct === id ? null : id });
  };

  return (
    <div className="actbar">
      <nav className="act-tabs">
        {acts.map((a) => (
          <button
            key={a.id}
            className={`tab ${a.id === shownAct ? "active" : ""} ${a.id === curAct ? "here" : ""}`}
            onClick={() => onAct(a.id)}
            title={a.name}
          >
            {a.short}
          </button>
        ))}
      </nav>
      {pickerSteps.length > 0 && (
        <div className="zone-picker">
          {pickerSteps.map((rs) => (
            <button
              key={rs.key}
              className={`zone-chip ${rs.index === idx ? "active" : ""} ${rs.index < idx ? "past" : ""} ${rs.step.kind === "town" ? "town" : ""}`}
              onClick={() => {
                goToIndex(rs.index);
                set({ browseAct: null });
              }}
              title={rs.step.zone}
            >
              {rs.step.zone}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
