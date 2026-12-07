import { useState } from "react";
import { CATEGORY_INFO, KNOWN_TAGS, type Item } from "../data/schema";
import { useStore } from "../state/store";
import { isCheckable } from "../lib/filter";

const SHOWN_TAGS = new Set(["choice", "no-waypoint"]);

export function ItemRow({ item, checked, onToggle }: { item: Item; checked: boolean; onToggle: () => void }) {
  const s = useStore((st) => st.settings);
  const [open, setOpen] = useState(false);
  const permanent = item.tags?.includes("permanent");
  const checkable = isCheckable(item);
  if (!checkable) checked = false;
  return (
    <li className={`item cat-${item.category} ${checked ? "checked" : ""} ${permanent ? "permanent" : ""}`}>
      {checkable ? (
        <button className="check" onClick={onToggle} aria-label={checked ? "Uncheck" : "Check"}>
          {checked ? "✓" : ""}
        </button>
      ) : (
        <span className="check-spacer" aria-hidden />
      )}
      <div className="item-body">
        <div className="item-line" onClick={() => item.detail && setOpen(!open)} style={{ cursor: item.detail ? "pointer" : undefined }}>
          <span className="cat-badge" title={CATEGORY_INFO[item.category].label}>
            {CATEGORY_INFO[item.category].short}
          </span>
          <span className="item-text">{item.text}</span>
          {s.showRewardChips && item.reward && <span className="reward">{item.reward}</span>}
          {item.tags
            ?.filter((t) => SHOWN_TAGS.has(t))
            .map((t) => (
              <span key={t} className={`tag tag-${t}`}>
                {KNOWN_TAGS[t as keyof typeof KNOWN_TAGS] ?? t}
              </span>
            ))}
          {s.showVerifyMarks && item.verify && (
            <span className="verify" title="Not yet confirmed in game for the current patch">
              ?
            </span>
          )}
          {item.detail && <span className="more">{open ? "▾" : "▸"}</span>}
        </div>
        {open && item.detail && <div className="item-detail">{item.detail}</div>}
      </div>
    </li>
  );
}
