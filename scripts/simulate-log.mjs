#!/usr/bin/env node
// Appends realistic Client.txt lines to a file so you can watch auto-progress, reward auto-checks,
// the run timer and the death counter without playing.
// Usage: node scripts/simulate-log.mjs <path-to-fake-Client.txt> [delayMs=2500] [areaId ...]
// Then in the app: Settings → Auto-progress → Client.txt path = that file.
import { appendFileSync, existsSync, writeFileSync } from "node:fs";

const [, , file, delayArg, ...ids] = process.argv;
if (!file) {
  console.error("usage: node scripts/simulate-log.mjs <file> [delayMs] [areaId ...]");
  process.exit(1);
}
const delay = Number(delayArg ?? 2500);
const route = ids.length
  ? ids.map((id) => [id, id, []])
  : [
      ["G1_1", "The Riverbank"],
      ["G1_town", "Clearfell Encampment"],
      ["G1_2", "Clearfell", ["has received +10% to [Resistances|Cold Resistance]."]],
      ["G1_3", "Mud Burrow"],
      ["G1_4", "The Grelwood"],
      ["G1_5", "The Red Vale", ["has been slain."]],
      ["G1_town", "Clearfell Encampment"],
      ["G1_4", "The Grelwood"],
      ["G1_6", "The Grim Tangle"],
      ["HideoutCanal", "Canal Hideout"],
      ["G1_7", "Cemetery of the Eternals"],
    ];

if (!existsSync(file)) writeFileSync(file, "");
const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19).replaceAll("-", "/");
let tick = 1000;
const line = (lvl, msg) => `${stamp()} ${(tick += 7)} 2caa22f9 [${lvl} Client 1234] ${msg}\n`;

let level = 1;
for (const [id, name, extra = []] of route) {
  appendFileSync(file, line("DEBUG", `Generating level ${level + 1} area "${id}" with seed 1`));
  appendFileSync(file, line("INFO", "[SCENE] Set Source [(null)]"));
  appendFileSync(file, line("INFO", `[SCENE] Set Source [${name}]`));
  appendFileSync(file, line("INFO", `: TestChar (Warrior) is now level ${++level}`));
  for (const msg of extra) appendFileSync(file, line("INFO", `: TestChar ${msg}`));
  console.log(`entered ${id} (${name}), char level ${level}${extra.length ? `, ${extra.join(" ")}` : ""}`);
  await new Promise((r) => setTimeout(r, delay));
}
appendFileSync(file, line("INFO", "Closing game gracefully"));
console.log("closed the game");
