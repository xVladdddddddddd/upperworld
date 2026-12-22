// Entry point: an HTTP server that serves the built client, plus a WebSocket
// endpoint at /ws for the game. In development Vite serves the client instead
// and forwards /ws here (see client/vite.config.ts).

import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { BinaryWriter, ClientMsg, TICK_RATE, decodeClientMessage, encodePong, type MapDef } from "@upperworld/shared";
import { Connection } from "./connection.ts";
import { startLoop } from "./loop.ts";
import { World } from "./world.ts";
import { mapPreview } from "./mappreview.ts";

const PORT = Number(process.env.PORT ?? 8081);
/** Moomoo servers held about 40 to 50 players; more than this are turned away. */
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS ?? 50);
/** How often to ping each socket; one that doesn't answer by the next ping is dropped. */
const HEARTBEAT_MS = 30_000;
const CLIENT_DIR = resolve(fileURLToPath(import.meta.url), "../../../client/dist");
const MAPS_DIR = resolve(fileURLToPath(import.meta.url), "../../../maps");

/** Anti-flood: more messages than this in one second gets the client kicked. */
const MAX_MESSAGES_PER_SECOND = 60;
/** A client that cannot keep up with this much unsent data is dropped rather than buffered forever. */
const MAX_BUFFERED_BYTES = 1 << 20;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
};

const startedAt = Date.now();

const http = createServer((req, res) => {
  // For uptime monitors and hosting health checks, and the menu's server list
  // (client/src/servers.ts), which may ask from another server's page, hence
  // the access-control header.
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" })
      .end(JSON.stringify({ ok: true, players: humans(), maxPlayers: MAX_PLAYERS, bots: world.bots?.list.length ?? 0, map: map?.name ?? null, uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) }));
    return;
  }
  // The map preview page (preview.html) draws whatever this returns.
  if (req.url === "/map.json") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-cache" }).end(JSON.stringify(mapPreview(world)));
    return;
  }
  let file: string;
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    file = normalize(join(CLIENT_DIR, decodeURIComponent(url.pathname)));
  } catch {
    res.writeHead(400).end(); // malformed URL or %-escape
    return;
  }
  // normalize + this prefix check keep "/../" requests inside CLIENT_DIR.
  if (file !== CLIENT_DIR && !file.startsWith(CLIENT_DIR + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404, { "content-type": "text/plain" })
      .end(existsSync(CLIENT_DIR) ? "Not found" : "Client not built. Run `npm run build`, or use `npm run dev` during development.");
    return;
  }
  // Vite puts a content hash in every asset's name, so those can be cached
  // forever; index.html must be fetched fresh so a new build is picked up.
  const cache = file.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": cache });
  createReadStream(file).pipe(res);
});

// `--sandbox` (npm run dev:sandbox) starts a testing server; see WorldOptions.
const sandbox = process.argv.includes("--sandbox");
const arg = (flag: string) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

// `--bots 20` (or BOTS=20) keeps 20 bots on the server (bots/). Before opening,
// the server plays `--warmup` minutes on its own (default 20), so you join a
// server that has been running for a while. `--roles pvp=0,raider=0` changes
// the mix of bots.
const botCount = Number(arg("--bots") ?? process.env.BOTS ?? 0);
const warmupMinutes = botCount > 0 ? Number(arg("--warmup") ?? process.env.WARMUP ?? 20) : 0;
const roleMix = Object.fromEntries((arg("--roles") ?? process.env.BOT_ROLES ?? "").split(",").filter(Boolean)
  .map((kv) => kv.split("=")).map(([k, v]) => [k.trim(), Number(v)]));

// `--map island` (or MAP=island) plays maps/island.ts instead of moomoo's map.
const mapName = arg("--map") ?? process.env.MAP;
let map: MapDef | undefined;
if (mapName) {
  const file = resolve(MAPS_DIR, `${mapName}.ts`);
  if (!existsSync(file)) {
    const known = readdirSync(MAPS_DIR).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3));
    console.error(`No map called "${mapName}". Maps in maps/: ${known.join(", ")}`);
    process.exit(1);
  }
  map = (await import(pathToFileURL(file).href)).default as MapDef;
}
const world = new World({
  sandbox, map,
  bots: botCount > 0 ? {
    count: botCount, staggerTicks: Math.round(warmupMinutes * 60 * TICK_RATE * 0.9), roles: roleMix,
    // A different crowd every time the server starts.
    seed: Date.now() >>> 0,
  } : undefined,
});
if (warmupMinutes > 0) {
  console.log(`warming up: ${botCount} bots play ${warmupMinutes} minutes before the server opens...`);
  const start = Date.now();
  for (let i = 0; i < warmupMinutes * 60 * TICK_RATE; i++) world.tick();
  const ages = [...world.players.values()].filter((p) => !p.npc).map((p) => p.age).sort((a, b) => b - a);
  console.log(`warmed up in ${((Date.now() - start) / 1000).toFixed(1)}s: ${ages.length} playing, ages ${ages.join(" ")}`);
}
/** Real people connected (map NPCs and bots are connections too, but don't count). */
const humans = () => [...world.connections].filter((c) => !c.headless).length;
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 1024 });

const pongWriter = new BinaryWriter(16);
/** Sockets that answered the last ping; see the heartbeat below. */
const alive = new WeakSet<WebSocket>();

wss.on("connection", (ws: WebSocket) => {
  if (humans() >= MAX_PLAYERS) {
    ws.close(1013, "server full");
    return;
  }
  ws.binaryType = "nodebuffer";
  alive.add(ws);
  ws.on("pong", () => alive.add(ws));
  const conn = new Connection(
    (data) => {
      if (ws.readyState !== ws.OPEN) return;
      if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        ws.close(1008, "too slow");
        return;
      }
      ws.send(data);
    },
    (reason) => ws.close(1008, reason),
  );
  world.addConnection(conn);

  let windowStart = Date.now();
  let messagesInWindow = 0;

  ws.on("message", (raw, isBinary) => {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      messagesInWindow = 0;
    }
    if (++messagesInWindow > MAX_MESSAGES_PER_SECOND || !isBinary) {
      conn.kick("flood");
      return;
    }
    try {
      const data = raw instanceof Buffer ? raw : Buffer.concat(raw as Buffer[]);
      const msg = decodeClientMessage(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      // Only queue. The world applies these at the start of the next tick.
      switch (msg.type) {
        case ClientMsg.Join:
          conn.pendingJoin = msg;
          break;
        case ClientMsg.Input:
          conn.input = msg;
          conn.tapped |= msg.buttons;
          break;
        case ClientMsg.SelectItem:
          conn.pendingSelect = msg.item;
          break;
        case ClientMsg.ChooseUpgrade:
          conn.pendingUpgrade = msg.item;
          break;
        case ClientMsg.Lead:
          conn.pendingLead = true;
          break;
        case ClientMsg.PlaceSegment:
          conn.pendingSegment = { item: msg.item, a: msg.a, b: msg.b };
          break;
        case ClientMsg.Chest:
          // A few clicks per tick is plenty; more is spam.
          if (conn.pendingChest.length < 8) conn.pendingChest.push({ action: msg.action, index: msg.index, amount: msg.amount });
          break;
        case ClientMsg.Tribe:
          if (conn.pendingTribe.length < 4) conn.pendingTribe.push({ action: msg.action, id: msg.id, text: msg.text });
          break;
        case ClientMsg.Chat:
          conn.pendingChat = msg.text;
          break;
        case ClientMsg.Demolish:
          conn.pendingDemolish = msg.id;
          break;
        case ClientMsg.Ping:
          // Answered at once, not at the next tick: the client uses it to know how far ahead to predict.
          conn.send(encodePong(pongWriter, msg.time));
          break;
        case ClientMsg.Hat:
          if (conn.pendingHat.length < 4) conn.pendingHat.push({ action: msg.action, hat: msg.hat });
          break;
      }
    } catch {
      conn.kick("malformed message");
    }
  });

  ws.on("close", () => world.removeConnection(conn));
});

// A phone that loses signal never says goodbye; ping everyone now and then
// and drop whoever didn't answer the last one, so their player leaves.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) {
      ws.terminate();
      continue;
    }
    alive.delete(ws);
    ws.ping();
  }
}, HEARTBEAT_MS);

startLoop(() => world.tick());
http.listen(PORT, () => {
  const extra = [
    sandbox ? "sandbox mode" : "", map ? `map "${map.name}", ${map.npcs?.length ?? 0} NPCs` : "", botCount ? `${botCount} bots` : "",
  ].filter(Boolean).join(", ");
  console.log(`upperworld server on http://localhost:${PORT} (${world.resources.length} resources${extra ? ", " + extra : ""})`);
});

// Hosts stop a server with SIGTERM: close sockets cleanly, then exit.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.close(1001, "server restarting");
    http.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
