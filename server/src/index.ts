// Entry point: an HTTP server that serves the built client, plus a WebSocket
// endpoint at /ws for the game. In development Vite serves the client instead
// and forwards /ws here (see client/vite.config.ts).

import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { ClientMsg, decodeClientMessage } from "@upperworld/shared";
import { Connection } from "./connection.ts";
import { startLoop } from "./loop.ts";
import { World } from "./world.ts";

const PORT = Number(process.env.PORT ?? 8081);
const CLIENT_DIR = resolve(fileURLToPath(import.meta.url), "../../../client/dist");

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

const http = createServer((req, res) => {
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
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});

// `--sandbox` (npm run dev:sandbox) starts a testing server; see WorldOptions.
const sandbox = process.argv.includes("--sandbox");
const world = new World({ sandbox });
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 1024 });

wss.on("connection", (ws: WebSocket) => {
  ws.binaryType = "nodebuffer";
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

startLoop(() => world.tick());
http.listen(PORT, () => {
  console.log(`upperworld server on http://localhost:${PORT} (${world.resources.length} resources${sandbox ? ", sandbox mode" : ""})`);
});
