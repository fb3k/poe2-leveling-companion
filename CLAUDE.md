# CLAUDE.md

This file guides Claude Code (claude.ai/code) when working in this repository.

## What this is
A local Windows desktop overlay (Tauri 2 + React 19 + TypeScript + Vite) that guides a player through the Path of Exile 2 campaign zone by zone. It covers Acts 1–4 and Interludes 1–3 (patch 0.5). It tails the game's `Client.txt` to auto-advance. 1.0 will add more acts, so **content must stay data-only**: adding an act must never need code changes.

## Commands
```
npm run tauri dev          # run the app (Vite on :1420 + Rust backend)
npm test                   # vitest: routing logic, filters, bundled-content validation
npm run build              # tsc type-check + vite build (frontend only)
cd src-tauri && cargo test # Rust log parser + tailer tests
npm run tauri build        # release exe + NSIS installer → src-tauri/target/release/bundle/nsis
node scripts/simulate-log.mjs <fake Client.txt> [delayMs] [areaId...]   # fake log lines for auto-progress testing
```
`npm run dev` alone runs the UI in a browser. Tauri APIs are guarded by `inTauri` (src/hooks/useWindowEffects.ts), so the UI renders without the backend.

**Rebuild the app after every change.** The user runs the release build at `src-tauri/target/release/poe2-companion.exe`; it isn't installed. After any code or content change, once the tests pass, run `npm run tauri build` so that exe is up to date. Tell the user to restart the app if it's open.

## Architecture
**Rust (`src-tauri/src/`)**
- `log_watcher.rs`: polls `Client.txt` every 400 ms. It starts at EOF and re-reads from the start if the file shrinks. It parses `LogEvent`s: `area`, `scene`, `level`, `reward` (`has received …` / `You have received …`, `[Tag|Label]` markup stripped), `death` (`has been slain`), `gameClosed`, and a throttled `activity` (any new lines, at most every 20 s). The regexes are anchored to the log line header (`PREFIX`) so chat or whisper text can't spoof events. Keep them anchored.
- `lib.rs`: Tauri commands (`detect_log_path`, `start_log_watch`, `stop_log_watch`, `read_text_file`, `write_text_file`, `read_content_dir`), the tray menu, and plugins (dialog, global-shortcut, window-state, opener). Events go to the frontend as `log-event`, `log-status` and `tray-action`.
- Window permissions live in `src-tauri/capabilities/default.json`. Any new window or plugin API call needs a permission added there.

**Frontend (`src/`)**
- `data/schema.ts`: the zod schema (Act → Step → Item), `CATEGORIES`/`CATEGORY_INFO`, `KNOWN_TAGS`, and `parseActs`/`lintActs` (invalid acts are dropped and reported, never crash).
- `data/acts/*.json`: bundled content, auto-loaded through `import.meta.glob` and sorted by `order`. `data/index.ts` merges acts from the user's content folder on top; the same `id` overrides.
- `lib/progression.ts`: `buildRoute` flattens acts into a route keyed `"<actId>/<stepId>"`. `matchArea` is the auto-progress policy: stay if already there; advance to the nearest match within `LOOKAHEAD`; towns only when they are the very next step; otherwise suggest (forward mode) or jump (anywhere mode). Area ID first, scene-name fallback when the route has no step with that ID.
- `lib/rewards.ts`: auto-check policy for permanent buffs. `rewardKeys` turns a reward chip or a log line into canonical keys (`spirit:30`, `res-cold:10`, `passive:2`, …). `findRewardItem` picks the nearest unchecked permanent item in the current or previous act, preferring zones already visited. An item's `logMatch` overrides the keys; keyless items ("Permanent choice", "Choice of boon") take unreadable lines in the current act. Passive point rewards are logged as a pair (regular + weapon set): the weapon set line within `PAIR_WINDOW_MS` is skipped.
- `lib/timer.ts`: pure run-timer functions (`RunTimer` on each run: committed `elapsedMs`, `resumedAt`, pause reason, `stepMs` per zone, `actStart` per act). `setStep` in the store calls `changeStep`, so act splits come from the first time a run enters an act.
- `lib/filter.ts`: item visibility. `mandatory` is always shown; every other category has a toggle in `settings.show`. `layout` items are not checkable (`isCheckable`): no checkbox, skipped by "check next", and always listed first in a zone.
- `lib/actions.ts`: shared actions for buttons, global hotkeys and the tray (next/prev, checkNext, view toggle, on-top, click-through, timer, and `confirmResetRun`: the title bar's ↺ button, which asks first, then starts the run over as a level 1 character at the first zone with no checkmarks, timer, deaths or character binding).
- `state/store.ts`: a zustand store persisted to localStorage (`poe2-companion`). It holds settings and runs (per-character progress; checkmarks keyed `"<stepKey>#<itemId>"`). `mergeSettings` fills in defaults for settings added later; add every new setting to `DEFAULT_SETTINGS`. `useLive` holds live, non-persisted state.
- `state/content.ts`: the loaded acts, route and problems; `reload(dir)`.
- `hooks/useRunTimer.ts`: commits a running timer every 30 s (a timer left running when the app closes is paused at load with reason `closed`), idle-pauses after `idlePauseMinutes` without log activity, finishes the run when the last step's mandatory items are checked, and clears toasts.
- `hooks/useLogWatcher.ts` and `hooks/useWindowEffects.ts`: wire the backend events, hotkeys, always-on-top and click-through to the stores.
- `ActBar` (below the title bar) sets `useLive.browseAct`. Compact view: it opens a zone picker for that act. Overview: it chooses the act listed. It resets to null when the player's act or the view changes.
- Write effects with a block body (`useEffect(() => { … })`). WebView2's `scrollIntoView` returns a Promise, and an expression-bodied effect that returns it crashes React.
- `RunStats` (below the act bar): timer, current act split vs. the fastest finished run, deaths, and the splits table.
- Components: `ActBar`, `RunStats`, `CompactView`, `OverviewView`, `ZoneCard`, `ItemRow`, `RewardsSummary`, `SettingsPanel`, `TitleBar`. The window is frameless and transparent: `TitleBar` is the drag region, and the background alpha comes from the `--bg-alpha` CSS var.

## Content rules
- Format and workflow: see `CONTENT_GUIDE.md`. Step and item `id`s must stay stable, because saved checkmarks reference them.
- Area IDs come from real `Client.txt` lines (`Generating level N area "G1_2"`). The Steam log is at `C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt`. Zones with unknown IDs leave `areaIds` empty and are marked `"verify": true`.
- Mark anything unconfirmed for the current patch with `"verify": true` (shown as "?").
- Items tagged `permanent` feed the per-act buff summary and are auto-checked from the log by their `reward` text. Give an item `logMatch` (substrings of the log line) when its reward can't be matched; `src/lib/rewards.test.ts` checks the key pairs. The content test asserts campaign totals of 24 passive points and 100 spirit; update it if a patch changes these.
- To add a category: update `CATEGORIES` and `CATEGORY_INFO` in schema.ts and `DEFAULT_SETTINGS.show` in the store. The settings UI picks it up automatically.
- Current sources: the Maxroll campaign and leveling guides (0.5/0.5.5) and the BoostMatch 0.5 checklist. Mobalytics blocks automated fetches.
- League mechanic rewards (`league` category, item id `league`) are the 0.5 Runes of Aldur "Bonus Rewards" from the Maxroll Campaign League Mechanic Rewards Cheat Sheet (0.5.4): one guaranteed reward per listed zone, first completion only. Older lists from Mobalytics or VULKK name other zones (e.g. Red Vale, Ogham Farmlands); they appear to be the 0.4 rewards (VULKK's list predates 0.5), so don't use them. When a new league or 1.0 changes the mechanic, replace every `league` item. The item text stays generic ("Complete the League Mechanic (first time only)"). Never name the league in the UI, because it changes regularly.
- Layout (`layout` category) tips for Acts 1–4 come from the "Campaign Layouts Quick & Dirty Tips PoE 2 1.0" video transcript (2026-12-07), with corrections from the user.

## Unverified content ("?" markers)
These entries still have `"verify": true`. When the user asks to see the unverified or "?" items, show this list. If the JSON has changed since, rebuild the list from `src/data/acts/*.json`. When one is resolved, remove its `verify` flag and delete it from this list.

### Open questions
| # | Act | Zone | What's unverified | Key (`act/step#item`) |
|---|---|---|---|---|
| 1 | A4 | Trial of the Ancestors | The ascendancy arrives in 1.0, but the unlock criteria are unknown. Update once 1.0 is out. | `act4/ancestors#asc` |

### Won't fix: Interludes are being removed in 1.0
The user said not to correct the Interlude entries. Their `verify` flags remain in the data (`interlude1/wolvenhold`, `interlude2/town#asc2`, `interlude3/{tarn,caves,peaks,ravine,vault}`, `interlude3/finale#asc3`). When 1.0 lands, remove or replace the interlude files (`src/data/acts/50-…`, `60-…`, `70-…`) and update the campaign totals test.

### Resolved (2026-12-05, confirmed by the user in game)
- A1 Clearfell and Grelwood navigation tips are correct.
- Crowbell (A1) and Mighty Silverfist (A3) give **Weapon Set** passive points. The other +2 passive rewards are still listed as regular points: unconfirmed, but not flagged.
- The A2 Lightless Passage / Well of Souls detour is optional. It's now recommended, not mandatory.
- The A3 "summon Alva in the Infested Barrens" step was not needed and has been removed.
- A3: the Large Soul Core goes back to the Jungle Ruins Soul Core altar to open the Matlan Waterways. Added a return step `act3/jungle-2`.
- A4: Yama the White is in the Halls of the Dead. The item moved to `act4/halls#yama`.
- A2: L'im the Impaler (Halani Gates) has no gem drop. The item is kept as optional, with no reward.
- A2: the Golden Tomb (Lost City) does give an Uncut Spirit Gem.
