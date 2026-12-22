// Wires the pieces together: socket -> GameState -> Renderer and HUD, and
// Input -> socket. Two independent loops run here, as described in the
// architecture plan: network messages arrive whenever they arrive, and drawing
// runs once per monitor frame via requestAnimationFrame.

import "@fontsource-variable/fredoka";
import "@fontsource/hammersmith-one";
import {
  DT_MS, ITEMS, ItemGroup, MarkKind, NO_STATIC, PlayerFlag, RESOURCES, RULES, ServerMsg, isStructureKind,
  type InputMsg, type ServerMessage, type StatsMsg,
} from "@upperworld/shared";
import { Sound } from "./audio.ts";
import { bus } from "./bus.ts";
import { ChatBox } from "./chat.ts";
import { ChestPanel } from "./chest.ts";
import { MENU_ENABLED } from "./config.ts";
import { Hints } from "./hints.ts";
import { Hud } from "./hud.ts";
import { uiIcon } from "./icons.ts";
import { Input } from "./input.ts";
import { Menu } from "./menu.ts";
import { Minimap } from "./minimap.ts";
import { Network } from "./net.ts";
import { Renderer } from "./render/renderer.ts";
import { segmentPicker } from "./render/settlement.ts";
import { socketUrl } from "./servers.ts";
import { SettingsWindow } from "./settings-window.ts";
import { onSettingsChange, setSetting, settings } from "./settings.ts";
import { GameState, makeRoom } from "./state.ts";
import { HatShop, goldOf } from "./shop.ts";
import { TribePanel } from "./tribes.ts";
import { windows } from "./windows.ts";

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
const minimap = new Minimap();
const settingsWindow = new SettingsWindow();
const hints = new Hints();
const sound = new Sound(renderer);
/** The mark where you died: an id the server never uses, and how long it stays. */
const DEATH_MARK = -1, DEATH_MARK_S = 240;
/** How long a chat bubble stays up, as in moomoo. */
const CHAT_MS = 3000;

menu.onPlay = (name, skin) => net.join(name, skin);
menu.onServerChange = (server) => {
  leaveGame();
  net.connect(socketUrl(server));
};
hud.onSelect = (item) => net.selectItem(item);
hud.onChooseUpgrade = (item) => {
  net.chooseUpgrade(item);
  sound.card();
  hints.did("cards");
};
hud.onAbility = () => input.tapAbility();
input.onCard = (i) => hud.chooseSlot(i);
menu.onSettings = () => settingsWindow.toggle(true);
settingsWindow.onResetHints = () => hints.reset();
// Number keys follow the hotbar as drawn: weapons first, then the items.
input.onSlot = (slot) => {
  // While the settlement bar is open, number keys pick from it instead.
  const item = (hud.settlementOpen ? hud.settlementSlots : hud.slots)[slot];
  if (item !== undefined) net.selectItem(item);
};
input.onMute = () => setSetting("muted", !settings.muted);
const muteButton = document.getElementById("mute-button")!;
const showMute = () => (muteButton.innerHTML = uiIcon(settings.muted ? "muted" : "sound"));
muteButton.onclick = input.onMute;
onSettingsChange(showMute);
showMute();
const settingsButton = document.getElementById("settings-button")!;
settingsButton.innerHTML = uiIcon("gear");
settingsButton.onclick = () => settingsWindow.toggle();
// G: the building of yours nearest the cursor. The server checks reach and ownership.
input.onDemolish = () => {
  if (RULES.hurtOwnBuildings) return;
  const [wx, wy] = renderer.screenToWorld(input.mouseX, input.mouseY);
  let best = -1, bestD = 120;
  for (const s of state.statics.values()) {
    if (s.ownerId !== state.myId || !isStructureKind(s.kind)) continue;
    const d = Math.hypot(s.x - wx, s.y - wy) - s.size;
    if (d < bestD) { best = s.id; bestD = d; }
  }
  if (best >= 0) {
    net.demolish(best);
    hints.did("demolish");
  }
  else hud.notice("Point at one of your buildings to demolish it");
};
input.onSettlement = () => {
  hud.toggleSettlement();
  hints.did("settlement");
};
input.onMove = () => hints.did("move");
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
  hints.did("food");
};
input.onAutoAttackChange = (on) => {
  hud.setAutoAttack(on);
  hints.did("auto");
};
input.onLockAimChange = (on) => hud.setLockAim(on);
// F at your chest opens it; F again (or Escape) closes it.
input.onLead = () => (chest.isOpen ? chest.close() : net.lead());
// Escape closes what is open; with nothing open it is the way to the settings.
input.onEscape = () => {
  if (settingsWindow.isOpen) settingsWindow.toggle(false);
  else if (!windows.closeAll()) settingsWindow.toggle(true);
};
window.addEventListener("keydown", (e) => {
  // The menu and the death screen have settings too, but no game keys.
  if (e.code === "Escape" && !input.enabled) settingsWindow.toggle(false);
});
chest.onAction = (action, index, amount) => net.chest(action, index, amount);
tribes.onAction = (action, id, text) => net.tribe(action, id, text);
input.onTribe = () => tribes.toggle();
input.onShop = () => shop.toggle();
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
  windows.closeAll();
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
      hud.newLife();
      hud.setVisible(true);
      hints.show("move");
      hints.show("hit");
      break;
    case ServerMsg.Snapshot:
      state.onSnapshot(msg);
      if (msg.players.some((p) => p.id === state.myId && p.flags & PlayerFlag.Trapped)) hints.show("trapped", true);
      if (state.held !== lastHeld) {
        lastHeld = state.held;
        hud.updateHeld(state.held);
      }
      break;
    case ServerMsg.Stats:
      bus.emit("stats", { prev: state.stats, next: msg });
      showHints(state.stats, msg);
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
        state.addText(s.x, s.y - s.size, `Your weapon can't mine ${RESOURCES[s.kind].name.toLowerCase()} yet`, "#ddd");
      }
      break;
    }
    case ServerMsg.Upgrades:
      state.upgrades = msg;
      hud.showUpgrades(msg);
      if (msg.options.length) hints.show("cards");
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
      minimap.setMap(msg.coast, msg.features);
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
      if (msg.id) hints.show("ability");
      if (msg.leftMs > 0) hints.did("ability");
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
      windows.closeAll();
      settingsWindow.toggle(false);
      hud.setVisible(false);
      // Your buildings outlive you, so the map remembers where to go back to.
      state.marks.set(DEATH_MARK, {
        id: DEATH_MARK, kind: MarkKind.Death, x: renderer.cameraX, y: renderer.cameraY, seconds: DEATH_MARK_S, until: performance.now() + DEATH_MARK_S * 1000,
      });
      bus.emit("died", { x: renderer.cameraX, y: renderer.cameraY });
      menu.showDeath(msg, state.stats.placed.some((n) => n > 0));
      break;
    case ServerMsg.Leaderboard:
      state.leaderboard = msg.entries;
      hud.updateLeaderboard(msg.entries, state.myId);
      break;
  }
}

/** First-time hints that wait for something in your own numbers. */
function showHints(prev: StatsMsg, next: StatsMsg): void {
  const gained = (m: number) => next.materials[m] > prev.materials[m];
  if (gained(0) || gained(1) || gained(2)) {
    hints.did("hit");
    hints.show("auto");
  }
  const wall = next.items.find((i) => ITEMS[i].group === ItemGroup.Wall);
  if (wall !== undefined && ITEMS[wall].cost.every((c) => next.materials[c.material] >= c.amount * 2)) hints.show("build");
  if (next.placed.some((n, g) => n > (prev.placed[g] ?? 0))) hints.did("build");
  if (next.hp < next.maxHp * 0.6 && next.materials[1] >= 10) hints.show("food");
  if (hud.settlementSlots.length > 0) hints.show("settlement");
}
bus.on("staticHit", ({ target }) => {
  // Somebody is breaking your base: the moment to learn that your own hits repair it.
  if (!RULES.hurtOwnBuildings && target.ownerId === state.myId && target.hpPercent < 70) {
    hints.show("repair");
    hints.show("demolish");
  }
});

// Send input at most once per tick, and only when something changed. The
// server keeps applying the last input it got, so silence means "same as before".
// Keys and buttons go out at once (frame() below asks), so the prediction and
// the server start on the same tick; only the aim waits for the timer.
let lastSent: InputMsg | null = null;
function sendInput(): void {
  if (!net.connected || !state.alive) return;
  const cur = input.current();
  if (lastSent && cur.move === lastSent.move && cur.buttons === lastSent.buttons && Math.abs(cur.aim - lastSent.aim) < 0.01) return;
  net.input(cur);
  lastSent = cur;
}
setInterval(sendInput, DT_MS);

function frame(): void {
  const cur = input.current();
  if (cur.move !== lastSent?.move || cur.buttons !== lastSent.buttons) sendInput();
  state.predictor.update(cur, net.rtt, performance.now());
  renderer.aim = cur.aim;
  if (ITEMS[state.held]?.segment === undefined) segmentPicker.first = null;
  [renderer.mouseX, renderer.mouseY] = renderer.screenToWorld(input.mouseX, input.mouseY);
  renderer.draw(state);
  const now = performance.now();
  if (state.alive) {
    minimap.draw(state, renderer.cameraX, renderer.cameraY, renderer.aim, net.rtt, now);
    hud.frame(now);
  }
  sound.update(now, state.alive, state.darkness());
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
if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { state, renderer, net, chest, tribes, menu, hud, sound };
