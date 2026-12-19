import { describe, expect, it } from "vitest";
import { buildRoute, matchArea, stepMatches } from "./progression";
import { loadContent } from "../data";
import type { Act } from "../data/schema";
import { isItemVisible, visibleItems } from "./filter";
import { DEFAULT_SETTINGS } from "../state/store";

const act = (id: string, order: number, steps: [string, string[], ("zone" | "town")?][]): Act => ({
  id,
  name: id,
  short: id,
  order,
  sources: [],
  steps: steps.map(([sid, areaIds, kind]) => ({ id: sid, zone: sid.replace(/-\d$/, ""), areaIds, kind: kind ?? "zone", items: [] })),
});

const route = buildRoute([
  act("a1", 10, [
    ["Riverbank", ["G1_1"]],
    ["Town", ["G1_town"], "town"],
    ["Clearfell", ["G1_2"]],
    ["Grelwood", ["G1_4"]],
    ["Red Vale", ["G1_5"]],
    ["Grelwood-2", ["G1_4"]],
    ["Grim Tangle", ["G1_6"]],
  ]),
  act("a2", 20, [["Outskirts", ["G2_1"]], ["Wolvenhold", []]]),
]);

describe("matchArea", () => {
  it("stays when already in the zone", () => {
    expect(matchArea(route, 2, { areaId: "G1_2" }, "forward")).toEqual({ action: "stay" });
  });
  it("advances to the next matching step", () => {
    expect(matchArea(route, 2, { areaId: "G1_4" }, "forward")).toEqual({ action: "advance", index: 3 });
  });
  it("picks the nearest forward duplicate (return visit)", () => {
    expect(matchArea(route, 4, { areaId: "G1_4" }, "forward")).toEqual({ action: "advance", index: 5 });
  });
  it("skips over steps the player skipped", () => {
    expect(matchArea(route, 0, { areaId: "G1_2" }, "forward")).toEqual({ action: "advance", index: 2 });
  });
  it("only accepts a town when it is the very next step", () => {
    expect(matchArea(route, 0, { areaId: "G1_town" }, "forward")).toEqual({ action: "advance", index: 1 });
    expect(matchArea(route, 3, { areaId: "G1_town" }, "forward")).toEqual({ action: "stay" });
  });
  it("suggests (forward mode) or jumps (anywhere mode) for backtracking", () => {
    expect(matchArea(route, 6, { areaId: "G1_2" }, "forward")).toEqual({ action: "suggest", index: 2 });
    expect(matchArea(route, 6, { areaId: "G1_2" }, "anywhere")).toEqual({ action: "advance", index: 2 });
  });
  it("ignores unknown areas (hideouts, maps)", () => {
    expect(matchArea(route, 2, { areaId: "HideoutCanal" }, "forward")).toEqual({ action: "none" });
  });
  it("crosses act boundaries", () => {
    expect(matchArea(route, 6, { areaId: "G2_1" }, "forward")).toEqual({ action: "advance", index: 7 });
  });
  it("falls back to scene-name matching for steps without area ids", () => {
    expect(matchArea(route, 7, { name: "Wolvenhold" }, "forward")).toEqual({ action: "advance", index: 8 });
    expect(stepMatches(route[8].step, { name: "the wolvenhold" })).toBe(true);
  });
});

describe("filter", () => {
  const base = { id: "x", text: "t" };
  it("always shows mandatory items", () => {
    const show = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.show).map((k) => [k, false])) as typeof DEFAULT_SETTINGS.show;
    expect(isItemVisible({ ...base, category: "mandatory" }, { show, hideChecked: false }, false)).toBe(true);
    expect(isItemVisible({ ...base, category: "layout" }, { show, hideChecked: false }, false)).toBe(false);
  });
  it("hides checked items only when asked", () => {
    const o = { show: DEFAULT_SETTINGS.show, hideChecked: true };
    expect(isItemVisible({ ...base, category: "mandatory" }, o, true)).toBe(false);
    // Layout tips can't be checked, so a stale check never hides them.
    expect(isItemVisible({ ...base, category: "layout" }, o, true)).toBe(true);
  });
  it("puts layout tips first and keeps the rest in authored order", () => {
    const step = {
      id: "s",
      zone: "Z",
      areaIds: [],
      kind: "zone" as const,
      items: [
        { id: "a", category: "mandatory" as const, text: "a" },
        { id: "nav", category: "layout" as const, text: "nav" },
        { id: "b", category: "quest" as const, text: "b" },
      ],
    };
    const ids = visibleItems(step, { show: DEFAULT_SETTINGS.show, hideChecked: false }, () => false).map((i) => i.id);
    expect(ids).toEqual(["nav", "a", "b"]);
  });
});

describe("bundled content", () => {
  const { acts, problems } = loadContent();
  it("parses with no errors", () => {
    expect(problems.filter((p) => p.severity === "error")).toEqual([]);
  });
  it("includes Acts 1-6 in order", () => {
    expect(acts.map((a) => a.id)).toEqual(["act1", "act2", "act3", "act4", "act5", "act6"]);
  });
  it("has no content warnings", () => {
    expect(problems).toEqual([]);
  });
  it("follows Acts 5 and 6 forward, through side areas, hubs and town trips", () => {
    const r = buildRoute(acts);
    const walk = (from: string, ids: string[]) => {
      let cur = r.findIndex((s) => s.key === from);
      for (const areaId of ids) {
        const m = matchArea(r, cur, { areaId }, "forward");
        expect(m.action, `entering ${areaId} from ${r[cur].key}`).not.toMatch(/suggest|none/);
        if (m.action === "advance") cur = m.index;
      }
      return r[cur].key;
    };
    const act5 = ["G5_1", "G5_town", "G5_2", "G5_3_1", "G5_town", "G5_5", "G5_6", "G5_town", "G5_5", "G5_7", "G5_8_1", "G5_8_2", "G5_town", "G5_8_1", "G5_9", "G5_10", "G5_11", "G5_12", "G5_4", "G5_12", "G5_13", "G5_14", "G5_15", "G5_16"];
    const act6 = ["G6_town", "G6_1", "G6_2", "G6_1", "G6_3", "G6_1", "G6_4", "G6_1", "G6_5", "G6_6_1", "G6_6_2", "G_Endgame_Town"];
    expect(walk("act4/heart", act5)).toBe("act5/square");
    expect(walk("act5/square", act6)).toBe("act6/refuge");
    // Skipping every side area also works.
    expect(walk("act5/cisterns", ["G5_5", "G5_7", "G5_8_1", "G5_9", "G5_10", "G5_11", "G5_12", "G5_13"])).toBe("act5/cradle");
  });
  it("totals 24 campaign passive points and 100 spirit", () => {
    const rewards = acts.flatMap((a) => a.steps.flatMap((s) => s.items.map((i) => i.reward ?? "")));
    const sum = (re: RegExp) => rewards.reduce((n, r) => n + Number(r.match(re)?.[1] ?? 0), 0);
    expect(sum(/\+(\d+) (?:Weapon Set )?Passive Points/)).toBe(24);
    expect(sum(/\+(\d+) Spirit/)).toBe(100);
  });
  it("routes a real Client.txt sequence forward without suggestions", () => {
    const r = buildRoute(acts);
    let cur = 0;
    for (const id of ["G1_1", "G1_town", "G1_2", "G1_3", "G1_4", "G1_5", "G1_town", "G1_4", "G1_6", "G1_7", "G1_9", "G1_8", "G1_7", "G1_11", "G1_12", "G1_13_1", "G1_13_2", "G1_14", "G1_15", "G2_1"]) {
      const m = matchArea(r, cur, { areaId: id }, "forward");
      expect(m.action === "suggest", `entering ${id} from ${r[cur].key}`).toBe(false);
      if (m.action === "advance") cur = m.index;
    }
    expect(r[cur].key).toBe("act2/outskirts");
  });
});
