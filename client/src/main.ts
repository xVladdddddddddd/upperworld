// Wires the pieces together: socket -> GameState -> Renderer and HUD, and
// Input -> socket. Two independent loops run here, as described in the
// architecture plan: network messages arrive whenever they arrive, and drawing
// runs once per monitor frame via requestAnimationFrame.

import {
  DT_MS, ITEMS, ItemGroup, NO_STATIC, RESOURCES, ServerMsg, isStructureKind,
  type InputMsg, type ServerMessage,
} from "@upperworld/shared";
import { bus } from "./bus.ts";
import { settings, setSetting } from "./settings.ts";
import { ChatBox } from "./chat.ts";
import { ChestPanel } from "./chest.ts";
import { MENU_ENABLED } from "./config.ts";
import { Hud } from "./hud.ts";
import { Input } from "./input.ts";
import { Menu } from "./menu.ts";
import { Network } from "./net.ts";
import { Renderer } from "./render/renderer.ts";
import { segmentPicker } from "./render/settlement.ts";
import { socketUrl } from "./servers.ts";
import { GameState, makeRoom } from "./state.ts";
import { HatShop, goldOf } from "./shop.ts";
import { TribePanel } from "./tribes.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const state = new GameState();
const net = new Network();
const input = new Input(canvas);
const hud = new Hud();
const menu = new Menu();
const renderer = new Renderer(canvas);
const chest = new ChestPanel();
const tribes = new TribePanel();
const chatBox = new ChatBox();
const shop = new HatShop();
/** How long a chat bubble stays up, as in moomoo. */
const CHAT_MS = 3000;

menu.onPlay = (name, skin) => net.join(name, skin);
menu.onServerChange = (server) => {
  leaveGame();
  net.connect(socketUrl(server));
};
hud.onSelect = (item) => net.selectItem(item);
hud.onChooseUpgrade = (item) => net.chooseUpgrade(item);
// Number keys follow the hotbar as drawn: weapons first, then the items.
input.onSlot = (slot) => {
  // While the settlement bar is open, number keys pick from it instead.
  const item = (hud.settlementOpen ? hud.settlementSlots : hud.slots)[slot];
  if (item !== undefined) net.selectItem(item);
};
input.onMute = () => setSetting("muted", !settings.muted);
// G: the building of yours nearest the cursor. The server checks reach and ownership.
input.onDemolish = () => {
  const [wx, wy] = renderer.screenToWorld(input.mouseX, input.mouseY);
  let best = -1, bestD = 120;
  for (const s of state.statics.values()) {
    if (s.ownerId !== state.myId || !isStructureKind(s.kind)) continue;
    const d = Math.hypot(s.x - wx, s.y - wy) - s.size;
    if (d < bestD) { best = s.id; bestD = d; }
  }
  if (best >= 0) net.demolish(best);
  else hud.notice("Point at one of your buildings to demolish it");
};
input.onSettlement = () => hud.toggleSettlement();
// Holding a segment: clicks pick posts instead of swinging (settlement.ts).
input.onClick = (sx, sy) => {
  const def = ITEMS[state.held];
  if (!def || def.segment === undefined) return false;
  const [wx, wy] = renderer.screenToWorld(sx, sy);
  const node = segmentPicker.nodeAt(state, wx, wy);
  if (node === null) segmentPicker.first = null;
  else if (segmentPicker.first === null || segmentPicker.first === node) segmentPicker.first = node;
  else {
    net.placeSegment(state.held, segmentPicker.first, node);
    segmentPicker.first = node; // keep going from here, so a loop is one click per side
  }
  return true;
};
input.onFood = () => {
  const food = hud.slots.find((i) => ITEMS[i]?.group === ItemGroup.Food);
  if (food !== undefined) net.selectItem(food);
};
input.onAutoAttackChange = (on) => hud.setAutoAttack(on);
input.onLockAimChange = (on) => hud.setLockAim(on);
// F at your chest opens it; F again (or Escape) closes it.
input.onLead = () => (chest.isOpen ? chest.close() : net.lead());
input.onEscape = () => {
  chest.close();
  tribes.toggle(false);
  shop.toggle(false);
};
chest.onAction = (action, index, amount) => net.chest(action, index, amount);
tribes.onAction = (action, id, text) => net.tribe(action, id, text);
input.onTribe = () => tribes.toggle();
tribes.onOpen = () => shop.toggle(false);
input.onShop = () => shop.toggle();
// The shop and the tribe window share a spot on screen: one at a time.
shop.onOpen = () => tribes.toggle(false);
shop.onAction = (action, hat) => net.hat(action, hat);
input.onChat = () => chatBox.open();
chatBox.onSend = (text) => net.chat(text);

net.onOpen = () => {
  menu.setConnected(true);
  // With the menu off, join as soon as the socket is up.
  if (!MENU_ENABLED) menu.play();
};
let reconnectTimer = 0;
net.onClose = (reason) => {
  leaveGame();
  menu.setConnected(false);
  const full = reason === "server full";
  menu.show(full ? "The server is full. Trying again…" : "Disconnected from the server. Reconnecting…");
  clearTimeout(reconnectTimer);
  reconnectTimer = window.setTimeout(() => net.connect(socketUrl(menu.server)), full ? 5000 : 2000);
};
net.onMessage = handleMessage;

let lastHeld = -1;

/** Forgets the world we were in: after a disconnect, or when switching servers. */
function leaveGame(): void {
  state.reset();
  chest.show({ id: NO_STATIC, slots: [] });
  input.enabled = false;
  hud.setVisible(false);
}

function handleMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case ServerMsg.Welcome:
      state.myId = msg.playerId;
      state.alive = true;
      state.setTribes(state.tribes); // now we know which one is ours
      tribes.setTribes(state.tribes, state.myId);
      input.enabled = true;
      menu.hide();
      hud.setVisible(true);
      break;
    case ServerMsg.Snapshot:
      state.onSnapshot(msg);
      if (state.held !== lastHeld) {
        lastHeld = state.held;
        hud.updateHeld(state.held);
      }
      break;
    case ServerMsg.Stats:
      bus.emit("stats", { prev: state.stats, next: msg });
      state.stats = msg;
      hud.updateStats(msg);
      chest.setMaterials(msg.materials);
      shop.setGold(goldOf(msg.materials));
      break;
    case ServerMsg.StaticHit: {
      const s = state.statics.get(msg.id);
      if (!s) break;
      s.wiggleAngle = msg.angle;
      s.wiggleStart = performance.now();
      s.hpPercent = msg.hpPercent;
      bus.emit("staticHit", { target: s, angle: msg.angle, blocked: msg.blocked });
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
      bus.emit("notice", msg);
      break;
    case ServerMsg.ProjectileAdd:
      state.onProjectileAdd(msg);
      break;
    case ServerMsg.ProjectileRemove:
      state.onProjectileRemove(msg.id, msg.traveled);
      break;
    case ServerMsg.RoomAdd:
      state.rooms.set(msg.id, makeRoom(msg.id, msg.ownerId, msg.roofed, msg.points));
      break;
    case ServerMsg.RoomRemove:
      state.rooms.delete(msg.id);
      break;
    case ServerMsg.Chest:
      chest.show(msg);
      break;
    case ServerMsg.Tribes:
      state.setTribes(msg.tribes);
      tribes.setTribes(msg.tribes, state.myId);
      break;
    case ServerMsg.TribeRequest:
      tribes.showRequest(msg.id, msg.name);
      break;
    case ServerMsg.Chat:
      state.chat.set(msg.id, { text: msg.text, until: performance.now() + CHAT_MS });
      break;
    case ServerMsg.Hats:
      shop.setHats(msg);
      break;
    case ServerMsg.Allies:
      state.allies = msg.points;
      break;
    case ServerMsg.MapInfo:
      state.coast = msg.coast;
      state.features = msg.features;
      hud.setMap(msg.coast, msg.features);
      break;
    case ServerMsg.Effect:
      bus.emit("effect", msg);
      break;
    case ServerMsg.Feed:
      hud.feed(msg);
      bus.emit("feed", msg);
      break;
    case ServerMsg.Mark:
      if (msg.seconds === 0) state.marks.delete(msg.id);
      else state.marks.set(msg.id, { ...msg, until: performance.now() + msg.seconds * 1000 });
      bus.emit("mark", msg);
      break;
    case ServerMsg.Goal:
      state.goal = msg;
      hud.setGoal(msg);
      bus.emit("goal", msg);
      break;
    case ServerMsg.Ability:
      state.ability = { ...msg, readyAt: performance.now() + msg.leftMs };
      hud.setAbility(state.ability);
      bus.emit("ability", msg);
      break;
    case ServerMsg.Pong:
      net.onPong(msg.time);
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
      chest.close();
      hud.setVisible(false);
      // As in moomoo: "You died" over the world, then back to the menu.
      bus.emit("died", { x: renderer.cameraX, y: renderer.cameraY });
      menu.showDeath(msg, () => (MENU_ENABLED ? menu.show(null) : menu.play()));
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
  if (ITEMS[state.held]?.segment === undefined) segmentPicker.first = null;
  [renderer.mouseX, renderer.mouseY] = renderer.screenToWorld(input.mouseX, input.mouseY);
  renderer.draw(state);
  hud.drawMinimap(state.alive ? renderer.cameraX : null, state.alive ? renderer.cameraY : null, state.allies);
  requestAnimationFrame(frame);
}

hud.setVisible(false);
requestAnimationFrame(frame);
void menu.loadServers().then(() => {
  if (MENU_ENABLED) menu.show(null);
  net.connect(socketUrl(menu.server));
});

// In development, expose the state for poking at in the browser console
// (try `__game.state.statics.size`). Vite strips this from production builds.
if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { state, renderer, net, chest, tribes, menu };
