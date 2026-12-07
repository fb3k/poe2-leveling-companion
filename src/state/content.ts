import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { loadContent } from "../data";
import type { Act, ContentProblem } from "../data/schema";
import { buildRoute, type RouteStep } from "../lib/progression";

interface ContentState {
  acts: Act[];
  route: RouteStep[];
  problems: ContentProblem[];
  /** Reloads bundled content plus every .json file in `dir` (if given). */
  reload: (dir: string) => Promise<void>;
}

const initial = loadContent();

export const useContent = create<ContentState>((set) => ({
  acts: initial.acts,
  route: buildRoute(initial.acts),
  problems: initial.problems,
  reload: async (dir) => {
    const extra: { source: string; data: unknown }[] = [];
    const problems = [];
    if (dir.trim()) {
      try {
        const files = await invoke<[string, string][]>("read_content_dir", { dir });
        for (const [name, text] of files) {
          try {
            extra.push({ source: name, data: JSON.parse(text) });
          } catch (e) {
            problems.push({ source: name, severity: "error" as const, message: `invalid JSON: ${e}` });
          }
        }
      } catch (e) {
        problems.push({ source: dir, severity: "error" as const, message: `cannot read content folder: ${e}` });
      }
    }
    const res = loadContent(extra);
    set({ acts: res.acts, route: buildRoute(res.acts), problems: [...problems, ...res.problems] });
  },
}));

/** Index of the active run's current step (0 if unset or no longer in the route). */
export function stepIndex(route: RouteStep[], stepKey: string | null): number {
  if (!stepKey) return 0;
  const i = route.findIndex((r) => r.key === stepKey);
  return i < 0 ? 0 : i;
}
