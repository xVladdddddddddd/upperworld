// `npm run map <name>`: play maps/<name>.ts in development, like `npm run dev`
// but with the map loaded. Add `sandbox` for sandbox mode:
//   npm run map island
//   npm run map island sandbox
// With no name it lists the maps.
//
// Plain JavaScript, so it runs with nothing but Node.

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");
const MAPS = resolve(ROOT, "maps");
const [name, ...flags] = process.argv.slice(2);
const maps = readdirSync(MAPS).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3));

if (!name || !existsSync(resolve(MAPS, `${name}.ts`))) {
  if (name) console.log(`No map called "${name}".`);
  console.log(`Maps in maps/: ${maps.join(", ")}\nUsage: npm run map <name> [sandbox]`);
  process.exit(name ? 1 : 0);
}

const serverArgs = `--map ${name}${flags.includes("sandbox") ? " --sandbox" : ""}`;
console.log(`[map] playing "${name}"`);
console.log("[map] game:    http://localhost:5173");
console.log("[map] preview: http://localhost:5173/preview.html  (the whole map and every NPC's routine)");
const child = spawn(
  "npx",
  ["concurrently", "-n", "server,client", "-c", "yellow,cyan", `"npm run dev -w server -- ${serverArgs}"`, `"npm run dev -w client"`],
  { cwd: ROOT, stdio: "inherit", shell: true },
);
child.on("exit", (code) => process.exit(code ?? 0));
