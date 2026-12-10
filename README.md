# POE2 Leveling Companion

A small always-on-top overlay that walks you through the Path of Exile 2 campaign zone by zone. It covers Acts 1–4 and all three Interludes (patch 0.5). It reads your `Client.txt` to follow you automatically.

## Features
- **Compact overlay**: the current zone's checklist, the next few zones, and (optionally) the last few zones, so you can flip back to one you just cleared. **Act overview**: every zone in the act, with the current one highlighted. Switch with ☰ or a hotkey.
- **Act bar**: one button per act along the top. In the compact view, a button opens that act's zone list so you can jump to any zone. In the overview, it picks which act is listed.
- **Detail toggles**: mandatory objectives and permanent buffs are always shown. Boss tips, navigation, recommended and other side objectives, quest reminders, ascendancy trials, vendor reminders, crafting tips and league mechanic rewards (the guaranteed gem or currency for doing the league mechanic in a zone) each have their own toggle.
- **Auto-progress**: tails `Client.txt` (`Generating level … area "G1_2"`) and moves to the matching zone. Towns only advance the route when they are the next step, so porting to town doesn't jump you around. Backtracking asks first (or jumps, if you choose that).
- **Level tracking**: reads `is now level N` and warns when you are over- or under-levelled for the zone.
- **Permanent-buff summary** for each act (passive points, spirit, resists and so on). Buffs **tick themselves off** when the log reports them (`has received +30 to Spirit`).
- **Run timer with act splits**: starts when a new character enters The Riverbank, pauses when the game closes or goes idle, and compares each act with your fastest finished run. Time spent per zone shows on past zones.
- **Death counter**: deaths per zone, per act and per run.
- Always on top, background opacity, click-through, text size, dark and light themes, density.
- Global hotkeys you can rebind (defaults: Ctrl+Alt+→/← next/previous, Ctrl+Alt+↓ check the next item, Ctrl+Alt+O overview, Ctrl+Alt+T always on top, Ctrl+Alt+X click-through, Ctrl+Alt+H show/hide, Ctrl+Alt+P start/pause the timer).
- Several runs or characters, each with its own progress. Export and import as JSON. A tray icon with show/hide, on-top and click-through toggles.
- New acts are **data only**: see [CONTENT_GUIDE.md](CONTENT_GUIDE.md). You can load extra acts from a folder without rebuilding.

> Always-on-top only works over the game in **Windowed** or **Windowed Fullscreen** mode. Exclusive fullscreen can't be overlaid.

## Install (Windows)
1. Download `POE2 Leveling Companion_x.y.z_x64-setup.exe` from the [Releases](../../releases) page.
2. Run it. Windows SmartScreen may warn that the app is unrecognised, because the installer isn't code-signed. Click **More info → Run anyway**.
3. Start **POE2 Leveling Companion** from the Start menu.

The app needs the Microsoft Edge WebView2 runtime. Windows 10 and 11 already have it; if not, the installer downloads it.

To update, run the newer installer. Your settings and progress are kept.

**Build it yourself instead:** install [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/), then run `npm install` and `npm run tauri build`. The installer appears in `src-tauri/target/release/bundle/nsis/`.

## Usage
### First-time setup
1. In PoE2, switch to **Windowed** or **Windowed Fullscreen** (Options → Graphics), so the overlay can sit on top of the game.
2. Open the companion and click **⚙** (Settings).
3. Under **Auto-progress (Client.txt)**, click **Auto-detect**. If it doesn't find the log, click **Browse…** and pick `Client.txt` in the game's `logs` folder. For Steam that's usually:
   `C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt`
4. The dot in the title bar turns green once the log is being read.
5. Drag the window by its title bar to where you want it, and resize it from the edges. Its position and size are remembered.

### While playing
- Enter a zone and the overlay moves there by itself. You can also step through zones with **‹ ›** in the title bar, or with **Ctrl+Alt+→ / ←**.
- Each zone lists navigation tips first, then what to do there. Tick items off as you go, or press **Ctrl+Alt+↓** to tick the next one.
- Click an item with **▸** to read more about it.
- **☰** switches to the act overview (**▭** switches back). The act buttons along the top let you jump to any zone.
- **📌** toggles always-on-top. **Ctrl+Alt+X** toggles click-through, so mouse clicks pass through the overlay to the game. Use the hotkey or the tray icon to turn it off again.
- **Ctrl+Alt+H** hides and shows the overlay.
- The bar under the act buttons shows the run timer, the current act's time (green when ahead of your best run, red when behind) and your deaths. Click **splits** for every act, **Finish run** and **Reset timer**. **▶ / ⏸** or **Ctrl+Alt+P** pauses it.
- Rewards, timer and deaths can each be turned off in **⚙ → Rewards, timer & deaths**.
- Starting a new character? **⚙ → Runs / characters → New run** gives it its own progress.

### Customising
Settings lets you choose which kinds of tips to show, opacity, text size and theme, and lets you rebind the hotkeys. **Backup** exports your settings and progress to a JSON file.

## Develop
```
npm install
npm run tauri dev      # run the app
npm test               # frontend tests (routing, filters, content validation)
cd src-tauri && cargo test   # log parser/tailer tests
npm run tauri build    # installer in src-tauri/target/release/bundle/nsis
```

To test auto-progress without the game: `node scripts/simulate-log.mjs C:\temp\Client.txt`, then point Settings → Client.txt path at that file.

Items marked **?** are not yet confirmed in game for the current patch. Fix them in the act JSON as you play.
