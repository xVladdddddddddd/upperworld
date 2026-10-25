// `npm run dev:bots`: play singleplayer on a server full of bots, like
// `npm run dev` but with bots that farm, build, team up and fight (see
// BOTS.md). The server plays on its own for a few minutes first, so you join
// a server that has been running a while, with some players already levelled.
//
//   npm run dev:bots                 20 bots on moomoo's map
//   npm run dev:bots 40              40 bots
//   npm run dev:bots 30 island       30 bots on maps/island.ts
//   npm run dev:bots peaceful        no raiders or PvP hunters
//   npm run dev:bots warmup=45       play 45 minutes before opening (more veterans)
//   npm run dev:bots warmup=0        open straight away; everyone starts at age 1
//   npm run dev:bots sandbox         sandbox mode for you (the bots get it too)
//
// Plain JavaScript, so it runs with nothing but Node.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");
const args = process.argv.slice(2);

let count = 20;
let map = "";
let warmup = 20;
const flags = [];
for (const a of args) {
  if (/^\d+$/.test(a)) count = Number(a);
  else if (a.startsWith("warmup=")) warmup = Number(a.slice(7));
  else if (a === "sandbox") flags.push("--sandbox");
  else if (a === "peaceful") flags.push("--roles pvp=0,raider=0");
  else if (existsSync(resolve(ROOT, "maps", `${a}.ts`))) map = a;
  else {
    console.log(`Don't know "${a}". Usage: npm run dev:bots [count] [map] [peaceful] [sandbox] [warmup=minutes]`);
    process.exit(1);
  }
}
if (map) flags.push(`--map ${map}`);

const serverArgs = `--bots ${count} --warmup ${warmup} ${flags.join(" ")}`;
console.log(`[bots] ${count} bots${map ? ` on "${map}"` : ""}, ${warmup} minutes of warm-up before the server opens`);
console.log("[bots] then play at http://localhost:5173");
const child = spawn(
  "npx",
  ["concurrently", "-n", "server,client", "-c", "yellow,cyan", `"npm run dev -w server -- ${serverArgs}"`, `"npm run dev -w client"`],
  { cwd: ROOT, stdio: "inherit", shell: true },
);
child.on("exit", (code) => process.exit(code ?? 0));
