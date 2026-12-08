import { useStore, useActiveRun, useLive } from "../state/store";
import { isCheckable, visibleItems } from "../lib/filter";
import { itemKey, type RouteStep } from "../lib/progression";
import { ItemRow } from "./ItemRow";
import { formatMs } from "../lib/timer";

interface Props {
  rs: RouteStep;
  current?: boolean;
  collapsed?: boolean;
  onSelect?: () => void;
}

export function ZoneCard({ rs, current, collapsed, onSelect }: Props) {
  const settings = useStore((s) => s.settings);
  const toggleChecked = useStore((s) => s.toggleChecked);
  const setChecked = useStore((s) => s.setChecked);
  const run = useActiveRun();
  const area = useLive((s) => s.area);
  const { step } = rs;
  const isChecked = (id: string) => !!run.checked[itemKey(rs.key, id)];
  const items = visibleItems(step, { show: settings.show, hideChecked: settings.hideChecked }, isChecked);
  const mandatory = step.items.filter((i) => i.category === "mandatory");
  const mandatoryLeft = mandatory.filter((i) => !isChecked(i.id)).length;
  const hiddenChecked = settings.hideChecked ? step.items.filter((i) => isCheckable(i) && isChecked(i.id)).length : 0;

  const zoneLevel = current && area?.level && step.areaIds.includes(area.id ?? "") ? area.level : step.level;
  let levelWarn: string | null = null;
  if (current && settings.showLevelWarning && run.charLevel && zoneLevel && step.kind !== "town") {
    const diff = run.charLevel - zoneLevel;
    if (diff <= -3) levelWarn = `Under-levelled by ${-diff}`;
    else if (diff >= 6) levelWarn = `Over-levelled by ${diff}`;
  }

  return (
    <section className={`zone ${current ? "current" : ""} ${step.kind === "town" ? "town" : ""}`}>
      <header className="zone-head" onClick={onSelect}>
        <span className="zone-name">{step.zone}</span>
        {settings.showWaypoint && step.kind !== "town" && (
          <span className={`wp ${step.waypoint === false ? "no" : ""}`} title={step.waypoint === false ? "No waypoint" : "Waypoint"}>
            {step.waypoint === false ? "no WP" : step.waypoint ? "WP" : ""}
          </span>
        )}
        {zoneLevel && <span className="lvl">lv {zoneLevel}</span>}
        {settings.showVerifyMarks && step.verify && <span className="verify" title="Zone details not yet verified">?</span>}
        {collapsed && mandatoryLeft > 0 && <span className="count">{mandatoryLeft} must</span>}
        {settings.trackTimer && !current && (run.timer?.stepMs[rs.key] ?? 0) >= 1000 && (
          <span className="zone-time" title="Time spent here this run">
            {formatMs(run.timer!.stepMs[rs.key])}
          </span>
        )}
        {settings.trackDeaths && (run.deaths?.[rs.key] ?? 0) > 0 && (
          <span className="zone-deaths" title="Deaths here this run">
            ☠ {run.deaths![rs.key]}
          </span>
        )}
      </header>
      {levelWarn && <div className="level-warn">{levelWarn} (you: {run.charLevel})</div>}
      {!collapsed && (
        <>
          {settings.showStepNotes && step.note && <div className="note">{step.note}</div>}
          <ul className="items">
            {items.map((it) => (
              <ItemRow key={it.id} item={it} checked={isChecked(it.id)} onToggle={() => toggleChecked(itemKey(rs.key, it.id))} />
            ))}
            {items.length === 0 && <li className="empty">Nothing to do here, just move on.</li>}
          </ul>
          {hiddenChecked > 0 && (
            <button className="link small" onClick={() => setChecked(step.items.map((i) => itemKey(rs.key, i.id)), false)}>
              {hiddenChecked} done (hidden), clear checks
            </button>
          )}
        </>
      )}
    </section>
  );
}
