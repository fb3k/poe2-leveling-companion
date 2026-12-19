import { describe, expect, it } from "vitest";
import { loadContent } from "../data";
import { buildRoute } from "./progression";
import { findRewardItem, isPairedWeaponSetLine, isPassiveLine, rewardKeys } from "./rewards";
import * as timer from "./timer";

const route = buildRoute(loadContent().acts);
const at = (key: string) => route.findIndex((r) => r.key === key);

describe("rewardKeys", () => {
  it("reads the same key from a reward chip and the log line", () => {
    const pairs: [string, string][] = [
      ["+10% Cold Res", "+10% to Cold Resistance"],
      ["+30 Spirit + Uncut Spirit Gem", "+30 to Spirit"],
      ["+2 Passive Points", "2 Passive Skill Points"],
      ["+2 Weapon Set Passive Points", "2 Weapon Set Passive Skill Points"],
      ["+20 Max Life", "+20 to maximum Life"],
      ["+5% Max Life", "5% increased maximum Life"],
      ["+5% Max Mana", "5% increased maximum Mana"],
      ["+1 Charm Slot", "+1 Charm Slot"],
      ["+30% Flask Life or Mana Recovery", "30% increased Life Recovery from Flasks"],
      ["+5 Int or +5% Cold Res", "+5% to Cold Resistance"],
      ["+5 Str or +5% Fire Res", "+5 to Strength"],
    ];
    for (const [chip, log] of pairs) expect(rewardKeys(chip), `${chip} ↔ ${log}`).toEqual(expect.arrayContaining(rewardKeys(log)));
  });
  it("treats the regular + weapon set line pair as one passive reward", () => {
    expect(rewardKeys("2 Weapon Set Passive Skill Points")).toEqual(["passive:2"]);
    expect(isPassiveLine("2 Passive Skill Points")).toBe(true);
    expect(isPassiveLine("2 Weapon Set Passive Skill Points")).toBe(false);
    expect(isPairedWeaponSetLine("2 Weapon Set Passive Skill Points", 5)).toBe(true);
    expect(isPairedWeaponSetLine("2 Weapon Set Passive Skill Points", 60_000)).toBe(false);
  });
  it("yields nothing for unknown rewards", () => {
    expect(rewardKeys("30% increased Charm Effect Duration")).toEqual([]);
    expect(rewardKeys("Uncut Spirit Gem")).toEqual([]);
  });
});

describe("findRewardItem", () => {
  const none = () => false;
  it("matches the permanent buff in the current zone", () => {
    expect(findRewardItem(route, at("act1/clearfell"), "+10% to Cold Resistance", none)).toBe("act1/clearfell#beira");
  });
  it("matches a reward claimed after leaving the zone", () => {
    expect(findRewardItem(route, at("act1/freythorn") + 2, "+30 to Spirit", none)).toBe("act1/freythorn#king");
  });
  it("picks the nearest unchecked one of several identical rewards", () => {
    const cur = at("act2/deshar");
    expect(findRewardItem(route, cur, "2 Passive Skill Points", none)).toBe("act2/deshar#letter");
    const checked = (k: string) => k === "act2/deshar#letter";
    expect(findRewardItem(route, cur, "2 Passive Skill Points", checked)).toBe("act2/keth#kabala");
  });
  it("ignores rewards from acts far away", () => {
    // Every Act 1 resist is already taken; Act 4 tattoo resists must not match from Act 1.
    expect(findRewardItem(route, at("act1/clearfell"), "+5% to Fire Resistance", none)).toBeNull();
  });
  it("matches every Act 5 and 6 permanent buff in its own zone", () => {
    const points = "2 Passive Skill Points";
    const cases: [string, string, string][] = [
      ["act5/cisterns", "5% increased maximum Life", "act5/cisterns#waterwheel"],
      ["act5/arena", points, "act5/arena#thrax"],
      ["act5/crypt", "+40 to Spirit", "act5/crypt#heart"],
      ["act5/den", points, "act5/den#armando"],
      ["act6/oriana", points, "act6/oriana#oriana"],
      ["act6/refuge", points, "act6/refuge#doryani"],
    ];
    const checked = new Set<string>();
    for (const [zone, log, key] of cases) {
      expect(findRewardItem(route, at(zone), log, (k) => checked.has(k)), zone).toBe(key);
      checked.add(key);
    }
  });
  it("uses a choice item in the current zone for rewards it can't read", () => {
    expect(findRewardItem(route, at("act3/crypts"), "30% increased Elemental Ailment Threshold", none)).toBe("act3/crypts#venom");
    expect(findRewardItem(route, at("act1/clearfell"), "+3% increased Movement Speed", none)).toBeNull();
  });
});

describe("timer", () => {
  it("accumulates time per zone and splits acts", () => {
    let t = timer.startTimer(0, "act1/riverbank");
    t = timer.changeStep(t, "act1/riverbank", "act1/clearfell", 60_000);
    t = timer.pause(t, "act1/clearfell", "idle", 500_000, 120_000); // idle since 2:00
    expect(t.elapsedMs).toBe(120_000);
    t = timer.resume(t, 900_000);
    t = timer.changeStep(t, "act1/clearfell", "act2/outskirts", 960_000);
    expect(t.stepMs).toEqual({ "act1/riverbank": 60_000, "act1/clearfell": 120_000 });
    expect(t.actStart).toEqual({ act1: 0, act2: 180_000 });
    expect(timer.actSplits(t, 1_000_000)).toEqual([
      { actId: "act1", ms: 180_000, done: true },
      { actId: "act2", ms: 40_000, done: false },
    ]);
    t = timer.finish(t, "act2/outskirts", 1_000_000);
    expect(timer.elapsed(t, 5_000_000)).toBe(220_000);
    expect(timer.resume(t, 2_000_000)).toBe(t);
  });
  it("keeps a user pause when the game closes", () => {
    const t = timer.pause(timer.startTimer(0, "a/b"), "a/b", "user", 10);
    expect(timer.pause(t, "a/b", "closed", 20).paused).toBe("user");
  });
  it("formats times", () => {
    expect(timer.formatMs(65_000)).toBe("1:05");
    expect(timer.formatMs(3_725_000)).toBe("1:02:05");
    expect(timer.formatDelta(-42_000)).toBe("-0:42");
    expect(timer.formatDelta(42_000)).toBe("+0:42");
  });
});
