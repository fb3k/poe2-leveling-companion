import { useEffect, useState } from "react";
import { useStore, useActiveRun } from "../state/store";
import { useContent } from "../state/content";
import { toggleTimer, finishTimer, resetTimer } from "../lib/actions";
import { actOf, actSplits, elapsed, formatDelta, formatMs, isRunning, type ActSplit } from "../lib/timer";

/** Re-renders every second while `active`. */
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(id);
    };
  }, [active]);
  return active ? now : Date.now();
}

const PAUSE_LABEL = { user: "paused", idle: "paused (idle)", closed: "paused (game closed)" } as const;

/** One line under the act bar: run timer, current act split vs. personal best, deaths. Click to see all splits. */
export function RunStats() {
  const settings = useStore((s) => s.settings);
  const runs = useStore((s) => s.runs);
  const run = useActiveRun();
  const { acts, route } = useContent();
  const [open, setOpen] = useState(false);
  const t = run.timer;
  const now = useNow(settings.trackTimer && isRunning(t));

  if (!settings.trackTimer && !settings.trackDeaths) return null;

  const deaths = run.deaths ?? {};
  const totalDeaths = Object.values(deaths).reduce((a, b) => a + b, 0);
  const actDeaths = (actId: string) => Object.entries(deaths).reduce((n, [k, v]) => (actOf(k) === actId ? n + v : n), 0);
  const actName = (id: string) => acts.find((a) => a.id === id);

  // Personal best: the fastest finished run other than this one.
  const pb = runs
    .filter((r) => r.id !== run.id && r.timer?.finished)
    .sort((a, b) => a.timer!.elapsedMs - b.timer!.elapsedMs)[0];
  const pbSplits = new Map<string, ActSplit>(pb?.timer ? actSplits(pb.timer, now).map((s) => [s.actId, s]) : []);
  const splits = t ? actSplits(t, now) : [];
  const cur = splits[splits.length - 1];
  const delta = (s: ActSplit) => {
    const p = pbSplits.get(s.actId);
    if (!p) return null;
    const d = s.ms - p.ms;
    return <span className={`delta ${d <= 0 ? "ahead" : "behind"}`}>{formatDelta(d)}</span>;
  };

  const status = !t ? null : t.finished ? "done" : t.paused ? PAUSE_LABEL[t.paused] : null;
  const firstZone = route[0]?.step.zone;

  return (
    <div className="runstats-wrap">
      <div className="runstats">
        {settings.trackTimer && (
          <>
            <button
              className="tb timer-btn"
              onClick={toggleTimer}
              disabled={t?.finished}
              title={!t ? "Start the run timer" : isRunning(t) ? "Pause the timer" : "Resume the timer"}
            >
              {!t || !isRunning(t) ? "▶" : "❚❚"}
            </button>
            {t ? (
              <>
                <span className={`timer-total ${isRunning(t) ? "" : "stopped"}`}>{formatMs(elapsed(t, now))}</span>
                {cur && !t.finished && (
                  <span className="timer-act" title={`Time in ${actName(cur.actId)?.name ?? cur.actId}`}>
                    {actName(cur.actId)?.short ?? cur.actId} {formatMs(cur.ms)} {delta(cur)}
                  </span>
                )}
                {status && <span className="timer-status">{status}</span>}
              </>
            ) : (
              <span className="hint">{settings.autoStartTimer && firstZone ? `Starts in ${firstZone}` : "Timer not started"}</span>
            )}
          </>
        )}
        <span className="spacer" />
        {settings.trackDeaths && (
          <span className="deaths" title="Deaths this run">
            ☠ {totalDeaths}
          </span>
        )}
        {settings.trackTimer && t && (
          <button className="link small" onClick={() => setOpen(!open)} title="Act splits">
            splits {open ? "▾" : "▸"}
          </button>
        )}
      </div>
      {open && t && (
        <div className="splits">
          <table>
            <thead>
              <tr>
                <th>Act</th>
                <th>Time</th>
                {pb && <th title={`Compared with ${pb.name}`}>vs PB</th>}
                {settings.trackDeaths && <th>☠</th>}
              </tr>
            </thead>
            <tbody>
              {splits.map((s) => (
                <tr key={s.actId} className={s.done ? "" : "live"}>
                  <td title={actName(s.actId)?.name}>{actName(s.actId)?.short ?? s.actId}</td>
                  <td>{formatMs(s.ms)}</td>
                  {pb && <td>{delta(s)}</td>}
                  {settings.trackDeaths && <td>{actDeaths(s.actId)}</td>}
                </tr>
              ))}
              <tr className="total">
                <td>Total</td>
                <td>{formatMs(elapsed(t, now))}</td>
                {pb?.timer && (
                  <td>
                    {t.finished && (
                      <span className={`delta ${t.elapsedMs <= pb.timer.elapsedMs ? "ahead" : "behind"}`}>
                        {formatDelta(t.elapsedMs - pb.timer.elapsedMs)}
                      </span>
                    )}
                  </td>
                )}
                {settings.trackDeaths && <td>{totalDeaths}</td>}
              </tr>
            </tbody>
          </table>
          <div className="btns">
            {!t.finished && <button onClick={finishTimer}>Finish run</button>}
            <button onClick={() => confirm("Reset the timer and splits for this run? (Checkmarks and deaths are kept.)") && resetTimer()}>
              Reset timer
            </button>
          </div>
          {pb && <div className="hint">PB: {pb.name} ({formatMs(pb.timer!.elapsedMs)})</div>}
        </div>
      )}
    </div>
  );
}
