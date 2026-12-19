import { describe, expect, it } from "vitest";
import { loadContent } from "../data";
import type { Run } from "../state/store";
import { migrateRun } from "./migrate";
import { buildRoute } from "./progression";
import * as timer from "./timer";

const run = (stepKey: string | null, extra: Partial<Run> = {}): Run => ({ id: "r", name: "Run", stepKey, checked: {}, createdAt: 0, ...extra });

describe("migrateRun", () => {
  it("moves a run saved in a removed Interlude to the start of Act 5", () => {
    const key = migrateRun(run("interlude2/qimah")).stepKey;
    expect(buildRoute(loadContent().acts).find((r) => r.key === key)?.step.zone).toBe("Oriath Harbour");
  });
  it("starts the Act 5 split at the time already played", () => {
    const t = timer.pause(timer.startTimer(0, "act4/heart"), "act4/heart", "closed", 60_000);
    expect(migrateRun(run("interlude1/town", { timer: t })).timer?.actStart).toEqual({ act4: 0, act5: 60_000 });
  });
  it("leaves every other run alone", () => {
    for (const k of [null, "act4/heart", "act6/nexus"]) {
      const r = run(k);
      expect(migrateRun(r)).toBe(r);
    }
  });
});
