import { parseActs, type ContentProblem, type Act } from "./schema";

/**
 * Bundled content: every JSON file in ./acts is picked up automatically (sorted by each act's "order").
 * Adding an act = adding a file. Acts from the user's content folder (Settings → Content) are merged
 * on top at runtime and override bundled acts with the same id — no rebuild needed.
 */
const bundled = import.meta.glob("./acts/*.json", { eager: true, import: "default" });

export function loadContent(extra: { source: string; data: unknown }[] = []): { acts: Act[]; problems: ContentProblem[] } {
  const raw = Object.entries(bundled).map(([path, data]) => ({ source: path.replace("./acts/", ""), data }));
  return parseActs([...raw, ...extra]);
}
