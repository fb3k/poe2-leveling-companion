import type { Item, Step, ToggleCategory } from "../data/schema";

export type CategoryToggles = Record<ToggleCategory, boolean>;

export interface FilterOptions {
  show: CategoryToggles;
  hideChecked: boolean;
}

/** Layout tips are reference text, not tasks: they have no checkbox and are never hidden as "checked". */
export function isCheckable(item: Item): boolean {
  return item.category !== "layout";
}

export function isItemVisible(item: Item, opts: FilterOptions, checked: boolean): boolean {
  if (checked && opts.hideChecked && isCheckable(item)) return false;
  if (item.category === "mandatory") return true;
  return opts.show[item.category];
}

/**
 * Layout tips come first, so you can navigate before reading objectives. Everything else keeps its
 * authored order (it usually follows the zone's route).
 */
export function visibleItems(step: Step, opts: FilterOptions, isChecked: (id: string) => boolean): Item[] {
  const items = step.items.filter((it) => isItemVisible(it, opts, isChecked(it.id)));
  return [...items.filter((it) => !isCheckable(it)), ...items.filter(isCheckable)];
}


export function isPermanent(item: Item): boolean {
  return item.tags?.includes("permanent") ?? false;
}
