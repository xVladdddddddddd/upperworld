// Wires the pieces together: socket -> GameState -> Renderer and HUD, and
// Input -> socket. Two independent loops run here, as described in the
// architecture plan: network messages arrive whenever they arrive, and drawing
// runs once per monitor frame via requestAnimationFrame.

import {
  DT_MS, ITEMS, ItemGroup, RESOURCES, ServerMsg, isStructureKind,
  type InputMsg, type ServerMessage,
} from "@upperworld/shared";
import { Hud } from "./hud.ts";
import { Input } from "./input.ts";
import { Network } from "./net.ts";
import { Renderer } from "./render/renderer.ts";
import { GameState } from "./state.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const state = new GameState();
const net = new Network();
const input = new Input(canvas);
const hud = new Hud();
const renderer = new Renderer(canvas);

hud.onPlay = (name, skin) => net.join(name, skin);
hud.onSelect = (item) => net.selectItem(item);
hud.onChooseUpgrade = (item) => net.chooseUpgrade(item);
// Number keys follow the hotbar as drawn: weapons first, then the items.
input.onSlot = (slot) => {
  const item = hud.slots[slot];
  if (item !== undefined) net.selectItem(item);
};
input.onFood = () => {
  const food = hud.slots.find((i) => ITEMS[i]?.group === ItemGroup.Food);
  if (food !== undefined) net.selectItem(food);
};
input.onAutoAttackChange = (on) => hud.setAutoAttack(on);
input.onLockAimChange = (on) => hud.setLockAim(on);
input.onLead = () => net.lead();

net.onOpen = () => hud.setConnected(true);
net.onClose = () => {
  state.reset();
  input.enabled = false;
  hud.setConnected(false);
  hud.showMenu("Disconnected from the server. Reconnecting…");
  setTimeout(() => net.connect(), 2000);
};
net.onMessage = handleMessage;

let lastHeld = -1;

function handleMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case ServerMsg.Welcome:
      state.myId = msg.playerId;
      state.alive = true;
      input.enabled = true;
      hud.showGame();
      break;
    case ServerMsg.Snapshot:
      state.onSnapshot(msg);
      if (state.held !== lastHeld) {
        lastHeld = state.held;
        hud.updateHeld(state.held);
      }
      break;
    case ServerMsg.Stats:
      state.stats = msg;
      hud.updateStats(msg);
      break;
    case ServerMsg.StaticHit: {
      const s = state.statics.get(msg.id);
      if (!s) break;
      s.wiggleAngle = msg.angle;
      s.wiggleStart = performance.now();
      if (msg.blocked && !isStructureKind(s.kind)) {
        state.addText(s.x, s.y - s.size, `Needs a tier ${RESOURCES[s.kind].toolTier} tool`, "#ddd");
      }
      break;
    }
    case ServerMsg.Upgrades:
      state.upgrades = msg;
      hud.showUpgrades(msg);
      break;
    case ServerMsg.Notice:
      hud.notice(msg.text);
      break;
    case ServerMsg.ProjectileAdd:
      state.onProjectileAdd(msg);
      break;
    case ServerMsg.ProjectileRemove:
      state.onProjectileRemove(msg.id, msg.traveled);
      break;
    case ServerMsg.DamageText:
      state.addDamageText(msg.x, msg.y, msg.amount);
      break;
    case ServerMsg.Died:
      state.alive = false;
      input.enabled = false;
      input.autoAttack = false;
      input.lockAim = false;
      hud.setAutoAttack(false);
      hud.setLockAim(false);
      hud.hideUpgrades();
      hud.showMenu(msg.killer ? `You were killed by ${msg.killer}` : "You died");
      break;
    case ServerMsg.Leaderboard:
      state.leaderboard = msg.entries;
      hud.updateLeaderboard(msg.entries, state.myId);
      break;
  }
}

// Send input at most once per tick, and only when something changed. The
// server keeps applying the last input it got, so silence means "same as before".
let lastSent: InputMsg | null = null;
setInterval(() => {
  if (!net.connected || !state.alive) return;
  const cur = input.current();
  if (lastSent && cur.move === lastSent.move && cur.buttons === lastSent.buttons && Math.abs(cur.aim - lastSent.aim) < 0.01) return;
  net.input(cur);
  lastSent = cur;
}, DT_MS);

function frame(): void {
  renderer.aim = input.current().aim;
  renderer.draw(state);
  hud.drawMinimap(state.alive ? renderer.cameraX : null, state.alive ? renderer.cameraY : null);
  requestAnimationFrame(frame);
}

hud.showMenu(null);
net.connect();
requestAnimationFrame(frame);

// In development, expose the state for poking at in the browser console
// (try `__game.state.statics.size`). Vite strips this from production builds.
if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { state, renderer, net };
