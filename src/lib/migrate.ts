import type { Run } from "../state/store";
import { actOf } from "./timer";

const AFTER_INTERLUDES = "act5/harbour";

/**
 * Patch 1.0 removed the Interludes. A run saved inside one would otherwise fall back to the first zone, so it
 * moves to the start of Act 5, which replaced them. Its time so far stays with the old act's split.
 */
export function migrateRun(r: Run): Run {
  if (!/^interlude\d$/.test(actOf(r.stepKey))) return r;
  const t = r.timer;
  const act5 = actOf(AFTER_INTERLUDES);
  return {
    ...r,
    stepKey: AFTER_INTERLUDES,
    timer: t && !t.finished && !(act5 in t.actStart) ? { ...t, actStart: { ...t.actStart, [act5]: t.elapsedMs } } : t,
  };
}
