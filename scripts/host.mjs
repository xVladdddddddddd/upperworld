// `npm run host`: put the game online from this computer.
//
// 1. Builds the client (npm run build).
// 2. Starts the production server on PORT (default 8081), the same as `npm start`.
// 3. Waits for its /health check to answer.
// 4. Opens a Cloudflare quick tunnel to it and prints the public https link.
//
// The tunnel forwards WebSockets too, and the client connects to /ws on
// whatever host served the page (wss:// on an https page), so nothing in the
// game needs to know it is behind a tunnel. Ctrl+C stops both processes.
//
// Plain JavaScript, not TypeScript, so it runs with nothing but Node.

import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");
const PORT = Number(process.env.PORT ?? 8081);
const CLOUDFLARED = process.env.CLOUDFLARED ?? "cloudflared";
const isWindows = process.platform === "win32";

const children = [];
let stopping = false;

function log(msg) {
  console.log(`[host] ${msg}`);
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  log("stopping the tunnel and the server...");
  for (const child of children) if (child.exitCode === null) child.kill("SIGINT");
  // Give the server a moment to close sockets cleanly, then make sure.
  setTimeout(() => {
    for (const child of children) if (child.exitCode === null) child.kill("SIGKILL");
    process.exit(code);
  }, 3000).unref();
  Promise.all(children.map((c) => (c.exitCode === null ? new Promise((r) => c.once("exit", r)) : null))).then(() =>
    process.exit(code),
  );
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

// --- 0. Is cloudflared installed? -------------------------------------------

function hasCloudflared() {
  const r = spawnSync(CLOUDFLARED, ["--version"], { stdio: "ignore" });
  return r.status === 0;
}

if (!hasCloudflared()) {
  console.error(`
cloudflared is not installed (or not on your PATH). It is Cloudflare's free
tunnel program; install it once, open a NEW terminal, and run npm run host again.

  Windows:  winget install --id Cloudflare.cloudflared
  macOS:    brew install cloudflared
  Linux:    see https://pkg.cloudflare.com/ or download the binary from
            https://github.com/cloudflare/cloudflared/releases/latest

Full steps are in HOSTING.md.
`);
  process.exit(1);
}

// --- 1. Build the client -----------------------------------------------------

if (!process.argv.includes("--no-build")) {
  log("building the client (npm run build)...");
  // npm is a .cmd script on Windows, which only runs through a shell.
  const build = spawnSync("npm", ["run", "build"], { cwd: ROOT, stdio: "inherit", shell: isWindows });
  if (build.status !== 0) {
    console.error("[host] the build failed; fix the error above and try again.");
    process.exit(1);
  }
}

// --- 2. Start the game server -----------------------------------------------

// Run Node with tsx directly instead of through `npm start`, so Ctrl+C reaches
// the server itself (an npm/cmd wrapper on Windows would swallow it).
log(`starting the game server on port ${PORT}...`);
const server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
  cwd: resolve(ROOT, "server"),
  env: { ...process.env, PORT: String(PORT) },
  stdio: "inherit",
});
children.push(server);
server.on("exit", (code) => {
  if (!stopping) {
    console.error(`[host] the game server exited (code ${code}).`);
    stop(1);
  }
});

async function waitForHealth() {
  // Two minutes: with BOTS set, the server plays its warm-up before it opens.
  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/health`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("the server did not answer /health within 2 minutes");
}

try {
  await waitForHealth();
} catch (e) {
  console.error(`[host] ${e.message}. Is another copy of the game (npm run dev or npm start) already running? Close it first`);
  stop(1);
}

// --- 3. Open the tunnel ------------------------------------------------------

log("opening a Cloudflare tunnel (takes a few seconds)...");
const tunnel = spawn(CLOUDFLARED, ["tunnel", "--no-autoupdate", "--url", `http://localhost:${PORT}`], {
  stdio: ["ignore", "pipe", "pipe"],
});
children.push(tunnel);

// cloudflared prints its chatty log on stderr; we only want the link out of it,
// plus the last few lines in case it dies, so the reason gets shown.
let announced = false;
const recent = [];
const verbose = process.argv.includes("--verbose");
function scan(chunk) {
  const text = chunk.toString();
  if (verbose) process.stderr.write(text);
  recent.push(...text.split("\n").filter(Boolean));
  recent.splice(0, recent.length - 8);
  const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
  if (match && !announced) {
    announced = true;
    const url = match[0];
    const line = "=".repeat(url.length + 8);
    console.log(`
${line}
    ${url}
${line}

The game is online. Send that link to your friends; you can play at it too
(or at http://localhost:${PORT}). It may take up to a minute before the link
works everywhere.

It stays online only while this window is open and this computer is awake.
Press Ctrl+C to stop. Next time you run this you get a NEW link.
`);
  }
}
tunnel.stdout.on("data", scan);
tunnel.stderr.on("data", scan);
tunnel.on("exit", (code) => {
  if (!stopping) {
    if (!verbose) console.error(recent.join("\n"));
    console.error(`[host] cloudflared exited (code ${code}); its last messages are above.`);
    stop(1);
  }
});

setTimeout(() => {
  if (!announced && !stopping) {
    log("still waiting for a link from Cloudflare. If nothing appears, check your internet or run: npm run host -- --verbose");
  }
}, 30_000).unref();
