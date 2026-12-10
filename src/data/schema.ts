import { z } from "zod";

/**
 * Item categories. "mandatory" is always shown; every other category has a display toggle.
 * To add a category: add it here, give it a label in CATEGORY_INFO, and add a default in the settings store.
 */
export const CATEGORIES = [
  "mandatory", // progress-gating bosses/objectives and permanent buffs
  "boss", // tips for fighting a boss
  "layout", // navigation / layout tips
  "recommended", // optional but commonly recommended (easy gems, strong rewards)
  "optional", // technically available, usually not worth it
  "quest", // quest reminders: return to town, talk to NPC, turn-ins
  "trial", // ascendancy trial reminders
  "vendor", // vendor / shopping reminders
  "craft", // crafting & currency tips
  "league", // guaranteed one-time rewards for doing the current league mechanic in a zone
] as const;
export type Category = (typeof CATEGORIES)[number];
export type ToggleCategory = Exclude<Category, "mandatory">;

export const CATEGORY_INFO: Record<Category, { label: string; short: string; description: string }> = {
  mandatory: { label: "Mandatory", short: "!", description: "Bosses that block progress and permanent buffs. Always shown." },
  boss: { label: "Boss tips", short: "B", description: "Key mechanics for bosses." },
  layout: { label: "Layout & navigation", short: "N", description: "How to find exits, bosses and landmarks." },
  recommended: { label: "Recommended side objectives", short: "+", description: "Easy gems, strong rewards, worth-it detours." },
  optional: { label: "Other optional objectives", short: "o", description: "Available but usually not worth the time." },
  quest: { label: "Quest reminders", short: "Q", description: "Return to town, talk to NPCs, turn in items." },
  trial: { label: "Ascendancy trials", short: "A", description: "When and how to do the ascendancy trials." },
  vendor: { label: "Vendor reminders", short: "$", description: "Check vendors for key items (boots, gems, resists)." },
  craft: { label: "Crafting & currency tips", short: "C", description: "Benches, currency use, crafting reminders." },
  league: {
    label: "League mechanic rewards",
    short: "L",
    description: "Guaranteed one-time rewards (gems, currency) for completing the league mechanic in a zone.",
  },
};

/** Tags add badges and drive the rewards summary. Unknown tags are allowed (shown as plain badges). */
export const KNOWN_TAGS = {
  permanent: "Permanent",
  choice: "Choice",
  passive: "Passive pts",
  spirit: "Spirit",
  resist: "Resist",
  life: "Life",
  mana: "Mana",
  attribute: "Attribute",
  charm: "Charm",
  gem: "Skill gem",
  support: "Support gem",
  "spirit-gem": "Spirit gem",
  currency: "Currency",
  rune: "Rune",
  unique: "Unique",
  gear: "Gear",
  flask: "Flask",
  bench: "Bench",
  "no-waypoint": "No WP",
} as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/, "ids use lowercase letters, digits, - and _");

export const ItemSchema = z.object({
  id,
  category: z.enum(CATEGORIES),
  text: z.string().min(1),
  detail: z.string().optional(),
  tags: z.array(z.string()).optional(),
  /** Short reward text shown as a highlighted chip, e.g. "+30 Spirit". */
  reward: z.string().optional(),
  /**
   * Text of the Client.txt reward line ("has received …") that auto-checks this permanent item, matched as a
   * case-insensitive substring. Only needed when the reward chip can't be matched automatically (see lib/rewards.ts).
   */
  logMatch: z.array(z.string().min(1)).optional(),
  /** Content not yet confirmed in game; shows a "?" marker. */
  verify: z.boolean().optional(),
});

export const StepSchema = z.object({
  id,
  zone: z.string().min(1),
  /** Area IDs from Client.txt ("Generating level N area "<ID>""). Empty = match by zone name only. */
  areaIds: z.array(z.string()).default([]),
  /** Extra zone names to match from "[SCENE] Set Source [...]" (the zone name is always matched). */
  aliases: z.array(z.string()).optional(),
  level: z.number().int().positive().optional(),
  waypoint: z.boolean().optional(),
  kind: z.enum(["zone", "town"]).default("zone"),
  /** One-line purpose of this visit, e.g. "Return after Red Vale to place the Runed Spikes". */
  note: z.string().optional(),
  items: z.array(ItemSchema).default([]),
  verify: z.boolean().optional(),
});

export const ActSchema = z.object({
  id,
  name: z.string().min(1),
  /** Short label for tabs, e.g. "A1", "I2". */
  short: z.string().min(1),
  /** Sort order of the act in the route. Leave gaps (10, 20, …) so new acts can be inserted. */
  order: z.number(),
  version: z.string().optional(),
  sources: z.array(z.string()).default([]),
  steps: z.array(StepSchema).min(1),
});

export type Item = z.infer<typeof ItemSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Act = z.infer<typeof ActSchema>;

export interface ContentProblem {
  source: string;
  message: string;
  severity: "error" | "warning";
}

/** Parses raw act JSON. Invalid acts are dropped with an error; soft problems are reported as warnings. */
export function parseActs(raw: { source: string; data: unknown }[]): { acts: Act[]; problems: ContentProblem[] } {
  const problems: ContentProblem[] = [];
  const byId = new Map<string, Act>();
  for (const { source, data } of raw) {
    const res = ActSchema.safeParse(data);
    if (!res.success) {
      for (const issue of res.error.issues.slice(0, 5)) {
        problems.push({ source, severity: "error", message: `${issue.path.join(".")}: ${issue.message}` });
      }
      continue;
    }
    if (byId.has(res.data.id)) {
      problems.push({ source, severity: "warning", message: `act "${res.data.id}" overrides an earlier definition` });
    }
    byId.set(res.data.id, res.data);
  }
  const acts = [...byId.values()].sort((a, b) => a.order - b.order);
  problems.push(...lintActs(acts));
  return { acts, problems };
}

export function lintActs(acts: Act[]): ContentProblem[] {
  const problems: ContentProblem[] = [];
  const areaOwners = new Map<string, string>();
  for (const act of acts) {
    const stepIds = new Set<string>();
    for (const step of act.steps) {
      if (stepIds.has(step.id)) problems.push({ source: act.id, severity: "error", message: `duplicate step id "${step.id}"` });
      stepIds.add(step.id);
      const itemIds = new Set<string>();
      for (const item of step.items) {
        if (itemIds.has(item.id))
          problems.push({ source: act.id, severity: "error", message: `${step.id}: duplicate item id "${item.id}"` });
        itemIds.add(item.id);
      }
      // Towns are legitimately revisited across acts (e.g. Kingsmarch after the Interludes).
      if (step.kind !== "town") for (const a of step.areaIds) {
        const owner = areaOwners.get(a);
        if (owner && owner !== act.id)
          problems.push({ source: act.id, severity: "warning", message: `area id ${a} also used in ${owner}` });
        areaOwners.set(a, act.id);
      }
    }
  }
  return problems;
}
