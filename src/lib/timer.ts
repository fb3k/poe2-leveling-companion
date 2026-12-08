/**
 * Run timer with act splits. All functions are pure: they take a timer and the wall-clock time and return a
 * new timer. Time is committed (added to `elapsedMs` and the current zone's `stepMs`) on every zone change,
 * pause and periodic tick, so at most one tick of time is lost if the app is closed while running.
 */

export type PauseReason = "user" | "idle" | "closed";

export interface RunTimer {
  /** Time committed so far. */
  elapsedMs: number;
  /** Wall-clock start of the uncommitted segment; null while paused. */
  resumedAt: number | null;
  /** Why the timer is paused. Idle and closed pauses resume by themselves when the game is played again. */
  paused: PauseReason | null;
  finished: boolean;
  /** Time spent per route step key. */
  stepMs: Record<string, number>;
  /** Elapsed time when the run first entered each act. */
  actStart: Record<string, number>;
}

export const actOf = (stepKey: string | null) => stepKey?.split("/")[0] ?? "";

export function startTimer(now: number, stepKey: string | null): RunTimer {
  return { elapsedMs: 0, resumedAt: now, paused: null, finished: false, stepMs: {}, actStart: { [actOf(stepKey)]: 0 } };
}

export const isRunning = (t: RunTimer | undefined): t is RunTimer => !!t && t.resumedAt !== null;

export function elapsed(t: RunTimer, now: number): number {
  return t.elapsedMs + (t.resumedAt !== null ? Math.max(0, now - t.resumedAt) : 0);
}

/** Adds the running segment (up to `until`) to the total and to the zone the player is in. */
export function commit(t: RunTimer, stepKey: string | null, until: number): RunTimer {
  if (t.resumedAt === null) return t;
  const dt = Math.max(0, until - t.resumedAt);
  const stepMs = stepKey ? { ...t.stepMs, [stepKey]: (t.stepMs[stepKey] ?? 0) + dt } : t.stepMs;
  return { ...t, elapsedMs: t.elapsedMs + dt, resumedAt: Math.max(until, t.resumedAt), stepMs };
}

/** Pauses at `at` (defaults to now). Idle pauses pass the time of the last log activity, so the idle time isn't counted. */
export function pause(t: RunTimer, stepKey: string | null, reason: PauseReason, now: number, at = now): RunTimer {
  if (t.resumedAt === null) return t.paused === "user" ? t : { ...t, paused: reason };
  return { ...commit(t, stepKey, Math.min(at, now)), resumedAt: null, paused: reason };
}

export function resume(t: RunTimer, now: number): RunTimer {
  if (t.finished || t.resumedAt !== null) return t;
  return { ...t, resumedAt: now, paused: null };
}

/** Moving to another zone: the time so far belongs to the old zone, and a new act gets its split. */
export function changeStep(t: RunTimer, from: string | null, to: string, now: number): RunTimer {
  if (t.resumedAt === null) return t;
  const c = commit(t, from, now);
  const act = actOf(to);
  if (act in c.actStart) return c;
  return { ...c, actStart: { ...c.actStart, [act]: c.elapsedMs } };
}

export function finish(t: RunTimer, stepKey: string | null, now: number): RunTimer {
  return { ...commit(t, stepKey, now), resumedAt: null, paused: null, finished: true };
}

export interface ActSplit {
  actId: string;
  /** Time spent in the act; for the act in progress, time so far. */
  ms: number;
  done: boolean;
}

/** One split per reached act, in the order the acts were reached. */
export function actSplits(t: RunTimer, now: number): ActSplit[] {
  const total = elapsed(t, now);
  const starts = Object.entries(t.actStart).sort((a, b) => a[1] - b[1]);
  return starts.map(([actId, start], i) => {
    const next = starts[i + 1];
    return { actId, ms: (next ? next[1] : total) - start, done: !!next || t.finished };
  });
}

export function formatMs(ms: number): string {
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return `${ms < 0 ? "-" : ""}${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${ss}`;
}

/** "+1:05" / "-0:42" for a difference against a personal best. */
export const formatDelta = (ms: number) => (ms >= 0 ? "+" : "") + formatMs(ms);
