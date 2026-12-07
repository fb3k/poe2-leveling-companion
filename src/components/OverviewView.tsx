import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useStore, useActiveRun, useLive } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { goToIndex } from "../lib/actions";
import { ZoneCard } from "./ZoneCard";
import { RewardsSummary } from "./RewardsSummary";
import { SuggestBanner } from "./CompactView";
import { inTauri } from "../hooks/useWindowEffects";

export function OverviewView() {
  const settings = useStore((s) => s.settings);
  const run = useActiveRun();
  const { acts, route } = useContent();
  const suggestion = useLive((s) => s.suggestion);
  const idx = stepIndex(route, run.stepKey);
  const curAct = route[idx]?.act.id ?? acts[0]?.id;
  // The act bar (ActBar) picks the act; it falls back to the player's current act.
  const browseAct = useLive((s) => s.browseAct);
  const actId = browseAct ?? curAct;
  const [expandAll, setExpandAll] = useState(false);
  const curRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    curRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [idx, actId]);

  const act = acts.find((a) => a.id === actId) ?? acts[0];
  if (!act) return <div className="empty">No content loaded.</div>;
  const steps = route.filter((r) => r.act.id === act.id);

  return (
    <div className="overview">
      <div className="overview-body">
        <div className="act-head">
          <h2 className="act-title">{act.name}</h2>
          <span className="spacer" />
          <label className="small">
            <input type="checkbox" checked={expandAll} onChange={(e) => setExpandAll(e.target.checked)} /> expand all
          </label>
        </div>
        {suggestion !== null && route[suggestion] && <SuggestBanner index={suggestion} />}
        {settings.showRewardsSummary && <RewardsSummary act={act} route={route} defaultOpen />}
        <ol className="step-list">
          {steps.map((rs) => (
            <li key={rs.key} className={`${rs.index < idx ? "past" : ""}`}>
              <div ref={rs.index === idx ? curRef : undefined}>
                <ZoneCard rs={rs} current={rs.index === idx} collapsed={!expandAll && rs.index !== idx} onSelect={() => goToIndex(rs.index)} />
              </div>
            </li>
          ))}
        </ol>
        {act.sources.length > 0 && (
          <div className="sources">
            Sources{act.version ? ` (patch ${act.version})` : ""}:{" "}
            {act.sources.map((u) => (
              <a key={u} href={u} onClick={(e) => { if (inTauri) { e.preventDefault(); openUrl(u); } }} target="_blank" rel="noreferrer">
                {new URL(u).hostname.replace("www.", "")}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
