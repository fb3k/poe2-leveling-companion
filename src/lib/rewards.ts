import type { Item } from "../data/schema";
import { isPermanent } from "./filter";
import { itemKey, type RouteStep } from "./progression";

/**
 * Turns reward text into canonical keys such as "spirit:30" or "res-cold:10". It works on both a content
 * reward chip ("+30 Spirit + Uncut Spirit Gem", "+5 Int or +5% Cold Res") and a Client.txt reward line
 * ("+30 to Spirit", "5% increased maximum Life"). A chip that offers a choice yields one key per option.
 */
const KEY_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  // Weapon set points share the passive key: the log grants every quest's passive points as a pair of lines
  // ("2 Passive Skill Points" + "2 Weapon Set Passive Skill Points"), whichever of the two the content names.
  [/(\d+) (?:weapon set )?passive (?:skill )?points?/g, (m) => `passive:${m[1]}`],
  [/(\d+) ascendancy (?:skill )?points?/g, (m) => `ascendancy:${m[1]}`],
  [/(\d+) (?:to )?spirit\b(?! gem)/g, (m) => `spirit:${m[1]}`],
  [/(\d+)% (?:to )?(cold|fire|lightning|chaos) res/g, (m) => `res-${m[2]}:${m[1]}`],
  [/(\d+)% (?:increased )?max(?:imum)? (life|mana)/g, (m) => `${m[2]}%:${m[1]}`],
  [/(\d+) (?:to )?max(?:imum)? (life|mana)/g, (m) => `${m[2]}:${m[1]}`],
  [/(\d+) charm slots?/g, (m) => `charm-slot:${m[1]}`],
  [/(\d+)% (?:flask (?:life|mana)|increased (?:life|mana) recovery from flasks?)/g, (m) => `flask-recovery:${m[1]}`],
  [/(\d+) (?:to )?(str|dex|int)(?:ength|terity|elligence)?\b/g, (m) => `attr-${m[2]}:${m[1]}`],
];

export function rewardKeys(text: string): string[] {
  const t = text.toLowerCase().replace(/\s+/g, " ");
  const keys = new Set<string>();
  for (const [re, key] of KEY_PATTERNS) for (const m of t.matchAll(re)) keys.add(key(m));
  return [...keys];
}

type MatchKind = "keyed" | "fallback";

function itemMatch(item: Item, logText: string, logKeys: string[]): MatchKind | null {
  if (item.logMatch?.length) {
    const t = logText.toLowerCase();
    return item.logMatch.some((s) => t.includes(s.toLowerCase())) ? "keyed" : null;
  }
  const keys = rewardKeys(item.reward ?? item.text);
  if (keys.length) return keys.some((k) => logKeys.includes(k)) ? "keyed" : null;
  // Items such as "Choice of boon" can't be matched by text; they only take log lines nothing else understands.
  return logKeys.length === 0 ? "fallback" : null;
}

/** How far a keyed match may be from the current zone: this act and the one before it. */
const ACT_WINDOW = 1;
/** A text-less fallback match must be in the current act, and at most this many steps ahead. */
const FALLBACK_AHEAD = 2;
/** A Weapon Set points line this soon after a regular points line is the second half of the same reward. */
export const PAIR_WINDOW_MS = 3000;

/** True for the "Weapon Set Passive Skill Points" half of a passive point reward pair. */
export function isPairedWeaponSetLine(text: string, msSinceLastPassive: number): boolean {
  return /weapon set passive/i.test(text) && msSinceLastPassive <= PAIR_WINDOW_MS;
}

export const isPassiveLine = (text: string) => /^\d+ passive skill points?$/i.test(text.trim());

/**
 * Picks the unchecked permanent item that a Client.txt reward line most likely refers to, and returns its
 * check key ("<stepKey>#<itemId>"), or null. Rewards are often claimed a little after the zone (e.g. using
 * a skull back in town), so the nearest match wins, preferring zones already visited.
 */
export function findRewardItem(route: RouteStep[], current: number, logText: string, isChecked: (key: string) => boolean): string | null {
  const cur = route[current];
  if (!cur) return null;
  const actOrder = [...new Set(route.map((r) => r.act.id))];
  const curAct = actOrder.indexOf(cur.act.id);
  const logKeys = rewardKeys(logText);

  let best: { key: string; score: number } | null = null;
  for (const r of route) {
    const actDiff = curAct - actOrder.indexOf(r.act.id);
    if (actDiff < 0 || actDiff > ACT_WINDOW) continue;
    for (const item of r.step.items) {
      if (!isPermanent(item)) continue;
      const key = itemKey(r.key, item.id);
      if (isChecked(key)) continue;
      const kind = itemMatch(item, logText, logKeys);
      if (!kind) continue;
      if (kind === "fallback" && (actDiff !== 0 || r.index - current > FALLBACK_AHEAD)) continue;
      const dist = r.index <= current ? current - r.index : (r.index - current) * 1.5;
      const score = dist + (kind === "fallback" ? 1000 : 0);
      if (!best || score < best.score) best = { key, score };
    }
  }
  return best?.key ?? null;
}
