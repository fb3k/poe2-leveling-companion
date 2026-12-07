import { useState } from "react";
import { useActiveRun, useStore } from "../state/store";
import { itemKey, type RouteStep } from "../lib/progression";
import type { Act } from "../data/schema";

/** Permanent buffs in an act: collected vs. still missing. */
export function RewardsSummary({ act, route, defaultOpen = false }: { act: Act; route: RouteStep[]; defaultOpen?: boolean }) {
  const run = useActiveRun();
  const toggleChecked = useStore((s) => s.toggleChecked);
  const [open, setOpen] = useState(defaultOpen);
  const rows = route
    .filter((r) => r.act.id === act.id)
    .flatMap((r) => r.step.items.filter((i) => i.tags?.includes("permanent")).map((i) => ({ r, i, key: itemKey(r.key, i.id) })));
  if (rows.length === 0) return null;
  const done = rows.filter((x) => run.checked[x.key]).length;
  return (
    <div className="rewards">
      <button className="rewards-head" onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} Permanent buffs, {act.short}: {done}/{rows.length}
      </button>
      {open && (
        <ul>
          {rows.map(({ r, i, key }) => (
            <li key={key} className={run.checked[key] ? "got" : "missing"} onClick={() => toggleChecked(key)}>
              <span className="rw-mark">{run.checked[key] ? "✓" : "○"}</span>
              <span className="rw-reward">{i.reward ?? i.text}</span>
              <span className="rw-zone">{r.step.zone}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
