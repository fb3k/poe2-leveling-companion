# Content guide: adding or fixing acts

All guide content is data. **Adding an act needs no code changes.**

## Where content lives

| Location | When to use |
|---|---|
| `src/data/acts/*.json` | Built-in content. Every file here is picked up automatically, and acts are sorted by their `order` field. Rebuild the app after editing. |
| Your **extra content folder** (Settings → Content) | Drop `.json` act files here to add new acts or override built-in ones **without rebuilding**. An act whose `id` matches a built-in act replaces it. Click **Reload** after editing. |

The quickest way to fix a built-in act is to copy its file into your content folder and edit the copy.

## Act file format

```jsonc
{
  "id": "act7",                 // lowercase, unique; also used to save progress
  "name": "Act 7: Somewhere",
  "short": "A7",                // tab label
  "order": 70,                  // route position: act1=10 … act6=60. Leave gaps.
  "version": "1.1",             // patch the content was written for (shown in the overview)
  "sources": ["https://…"],     // shown as links in the overview
  "steps": [
    {
      "id": "some-zone",        // unique within the act. Keep it stable: checkmarks are saved by id.
      "zone": "Some Zone",      // display name; also matched against "[SCENE] Set Source [...]"
      "areaIds": ["G7_1"],      // from Client.txt: Generating level N area "G7_1" (see below)
      "aliases": ["The Some Zone"], // optional extra names to match
      "level": 65,
      "waypoint": true,         // false shows "no WP"
      "kind": "zone",           // or "town": towns only auto-advance when they're the very next step
      "note": "Why you're here on this visit",
      "verify": true,           // optional: shows a "?" (not yet confirmed in game)
      "items": [
        {
          "id": "boss",
          "category": "mandatory",   // see categories below
          "text": "Kill The Boss",
          "detail": "Optional longer text, shown when the item is clicked",
          "reward": "+2 Passive Points",   // optional highlighted chip
          "tags": ["permanent", "passive"], // "permanent" lists the item in the buff summary
          "logMatch": ["Movement Speed"],   // optional: log text that auto-checks this permanent item (see below)
          "verify": true
        }
      ]
    }
  ]
}
```

### Categories
`mandatory` is always shown. The others each have a toggle in Settings:

| category | meaning |
|---|---|
| `mandatory` | Progress-gating bosses and objectives, permanent buffs |
| `boss` | Boss mechanic tips |
| `layout` | Navigation and layout tips |
| `recommended` | Optional but commonly recommended (easy gems, strong rewards) |
| `optional` | Available but usually not worth it |
| `quest` | Quest reminders: go back to town, talk to an NPC, turn in an item |
| `trial` | Ascendancy trial reminders |
| `vendor` | Shopping reminders |
| `craft` | Crafting and currency tips |
| `league` | Guaranteed one-time reward for completing the current league mechanic in a zone (item id `league`). Patch-specific: replace them all when the league mechanic changes. |

### Tags
`permanent`, `choice`, `passive`, `spirit`, `resist`, `life`, `mana`, `attribute`, `charm`, `gem`, `support`, `spirit-gem`, `currency`, `rune`, `unique`, `gear`, `flask`, `bench`. Any other string is allowed too. Only `permanent` changes behaviour: it puts the item in the per-act buff summary. `choice` shows a badge.

### Auto-checking permanent buffs
When Client.txt reports a buff (`: Name has received +30 to [Spirit|Spirit].`), the app ticks off the nearest unchecked `permanent` item whose `reward` matches. Passive points, spirit, single resists, flat and % life or mana, charm slots, flask recovery and attributes are recognised from the reward text, so most items need nothing extra. For anything else, add `logMatch`: one or more case-insensitive pieces of the log text (markup removed, e.g. `"Elemental Ailment Threshold"`). A permanent item with neither a recognised reward nor `logMatch` (e.g. "Permanent choice") takes any unrecognised buff line in its act.

### A zone visited twice
Add it as two steps with different `id`s (e.g. `grelwood`, `grelwood-2`) and the same `areaIds`. Do this for hubs and zones with a dead-end side area too, or the app asks to jump back when the player returns. Auto-progress always picks the nearest matching step ahead of you.

## Finding area IDs

Play into the zone, then search your log:

```powershell
Select-String -Path "C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt" -Pattern 'Generating level' | Select-Object -Last 5
```

The ID is the quoted value, e.g. `Generating level 54 area "G5_1"`. If you don't know the ID yet, leave `areaIds` empty and the zone matches by its display name instead.

## Checking your work

* Settings → Content lists every schema error and warning (duplicate ids, area IDs shared between acts).
* `npm test` validates the built-in content and checks the campaign totals (24 passive points, 100 spirit). Update that test if a patch changes the totals.
