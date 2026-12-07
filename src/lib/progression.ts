import type { Act, Step } from "../data/schema";

export interface RouteStep {
  /** Globally unique, stable key: "<actId>/<stepId>". */
  key: string;
  act: Act;
  step: Step;
  index: number;
}

export function buildRoute(acts: Act[]): RouteStep[] {
  const route: RouteStep[] = [];
  for (const act of acts) for (const step of act.steps) route.push({ key: `${act.id}/${step.id}`, act, step, index: route.length });
  return route;
}

export const itemKey = (stepKey: string, itemId: string) => `${stepKey}#${itemId}`;

const norm = (s: string) => s.trim().toLowerCase().replace(/^the /, "");

export function stepMatches(step: Step, ev: { areaId?: string; name?: string }): boolean {
  if (ev.areaId) return step.areaIds.includes(ev.areaId);
  if (ev.name) {
    const n = norm(ev.name);
    return norm(step.zone) === n || (step.aliases ?? []).some((a) => norm(a) === n);
  }
  return false;
}

/** True if any step in the route is keyed to this area id (otherwise fall back to the scene name). */
export function routeKnowsArea(route: RouteStep[], areaId: string): boolean {
  return route.some((r) => r.step.areaIds.includes(areaId));
}

export type ProgressMode = "forward" | "anywhere";

export type MatchResult =
  | { action: "none" } // zone not part of the route (hideout, map, unknown)
  | { action: "stay" } // already on a matching step
  | { action: "advance"; index: number }
  | { action: "suggest"; index: number }; // matched somewhere else; ask before jumping

export const LOOKAHEAD = 8;

/**
 * Decides how the route should react to entering a zone.
 *  - Already on a matching step → stay.
 *  - A matching step within the next LOOKAHEAD steps → advance to the nearest one.
 *    Town steps only match when they are the very next step, since players port to town constantly.
 *  - Otherwise: "anywhere" mode jumps to the nearest match; "forward" mode only suggests it.
 *    Towns never trigger a backward/far jump or suggestion.
 */
export function matchArea(
  route: RouteStep[],
  current: number,
  ev: { areaId?: string; name?: string },
  mode: ProgressMode,
): MatchResult {
  const matches = route.filter((r) => stepMatches(r.step, ev)).map((r) => r.index);
  if (matches.length === 0) return { action: "none" };
  if (matches.includes(current)) return { action: "stay" };

  for (let i = current + 1; i <= Math.min(route.length - 1, current + LOOKAHEAD); i++) {
    if (!matches.includes(i)) continue;
    if (route[i].step.kind === "town" && i !== current + 1) continue;
    return { action: "advance", index: i };
  }

  const nonTown = matches.filter((i) => route[i].step.kind !== "town");
  if (nonTown.length === 0) return { action: "stay" };
  const nearest = nonTown.reduce((best, i) => {
    const d = (x: number) => (x > current ? x - current : (current - x) * 1.5); // prefer forward
    return d(i) < d(best) ? i : best;
  });
  return mode === "anywhere" ? { action: "advance", index: nearest } : { action: "suggest", index: nearest };
}
