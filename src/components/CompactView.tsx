import { useStore, useActiveRun, useLive } from "../state/store";
import { useContent, stepIndex } from "../state/content";
import { goToIndex } from "../lib/actions";
import { ZoneCard } from "./ZoneCard";
import { RewardsSummary } from "./RewardsSummary";

export function CompactView() {
  const settings = useStore((s) => s.settings);
  const run = useActiveRun();
  const route = useContent((s) => s.route);
  const suggestion = useLive((s) => s.suggestion);
  const idx = stepIndex(route, run.stepKey);
  const cur = route[idx];
  if (!cur) return <div className="empty">No content loaded.</div>;
  const preview = route.slice(idx + 1, idx + 1 + settings.previewCount);
  const previous = route.slice(Math.max(0, idx - settings.previousCount), idx);

  return (
    <div className="compact">
      {suggestion !== null && route[suggestion] && <SuggestBanner index={suggestion} />}
      {previous.length > 0 && (
        <div className="preview previous">
          <div className="preview-label">Previously</div>
          {previous.map((p) => (
            <ZoneCard key={p.key} rs={p} collapsed onSelect={() => goToIndex(p.index)} />
          ))}
        </div>
      )}
      <ZoneCard rs={cur} current />
      {preview.length > 0 && (
        <div className="preview">
          <div className="preview-label">Up next</div>
          {preview.map((p) => (
            <ZoneCard key={p.key} rs={p} collapsed onSelect={() => goToIndex(p.index)} />
          ))}
        </div>
      )}
      {settings.showRewardsSummary && <RewardsSummary act={cur.act} route={route} />}
    </div>
  );
}

export function SuggestBanner({ index }: { index: number }) {
  const route = useContent((s) => s.route);
  const set = useLive((s) => s.set);
  const target = route[index];
  return (
    <div className="suggest">
      <span>
        You entered <b>{target.step.zone}</b> ({target.act.short}). Jump there?
      </span>
      <button onClick={() => goToIndex(index)}>Jump</button>
      <button className="link" onClick={() => set({ suggestion: null })}>
        Ignore
      </button>
    </div>
  );
}
