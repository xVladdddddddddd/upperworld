// A player in moomoo.io style: a round body with two round hands in front,
// facing the mouse. Fists punch with alternating hands, melee weapons are held
// pointing forward in the right hand and swung by turning the whole player,
// and bows are drawn and released.

import { HELD_SECONDARY, HELD_WEAPON, ITEMS, PLAYER_RADIUS, PlayerFlag, SKINS, SKIN_COLORS, WEAPONS, WeaponId, isBuilding } from "@upperworld/shared";
import type { RenderPlayer } from "../state.ts";
import { drawBar, drawLabel, labelWidth } from "./bars.ts";
import { CREAM, ENEMY, GOLD, MINE, PLAYER_OUTLINE, TRIBE } from "./colors.ts";
import { TAU, circle, clamp01, paint, type Ctx } from "./kit.ts";
import { BLADES_HALF, bladesSprite, itemSprite } from "./items.ts";
import { HAT_HALF, drawHat } from "./hats.ts";
import { SHADOW_X, SHADOW_Y, cachedSprite } from "./sprites.ts";
import { WEAPON_HALF, WEAPON_LENGTH, drawBack, drawHelmet, drawWeapon, isBow, weaponSprite } from "./weapons.ts";

const HAND_RADIUS = 15;
const HAND_SPREAD = 0.78;
const HAND_DIST = PLAYER_RADIUS;
const LINE = 5.5;
/** Moomoo's melee swing: turn this far left, fast (the first quarter), then back slowly. */
const SWING_ANGLE = Math.PI / 2;
const SWING_OUT = 0.25;
/** Moomoo holds melee weapons at a slant: turned this far outward (away from the body) from straight ahead. */
const WEAPON_TILT = Math.PI / 7;
/** Being hit flashes you white this long (ms). */
const HURT_MS = 160;

const SHADOW = "rgba(22, 32, 40, 0.24)";

function hand(ctx: Ctx, x: number, y: number, skin: string): void {
  circle(ctx, x, y, HAND_RADIUS, skin, LINE, PLAYER_OUTLINE);
}

/** Body, what the class carries on its back, and hat or helmet: everything that never moves on its own. */
function bodySprite(skin: number, cls: number, hat: number): HTMLCanvasElement {
  const r = PLAYER_RADIUS;
  return cachedSprite(`y${skin}:${cls}:${hat}`, r * HAT_HALF, (ctx) => {
    drawBack(ctx, cls, r);
    const color = SKIN_COLORS[skin] ?? SKIN_COLORS[0];
    circle(ctx, 0, 0, r, color, LINE, PLAYER_OUTLINE);
    // A stat hat draws over the class helmet, so everyone can see who wears one (design doc).
    if (hat) drawHat(ctx, hat, r);
    else drawHelmet(ctx, cls, r, skin);
  });
}

/** The same body in plain white, for the flash when you are hit. */
function flashSprite(skin: number, cls: number, hat: number): HTMLCanvasElement {
  const body = bodySprite(skin, cls, hat);
  return cachedSprite(`f${skin}:${cls}:${hat}`, PLAYER_RADIUS * HAT_HALF, (ctx) => {
    const half = PLAYER_RADIUS * HAT_HALF;
    ctx.drawImage(body, -half, -half, half * 2, half * 2);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-half, -half, half * 2, half * 2);
  });
}

/** The item in your hands: buildings are held out in front, food in the right hand. */
function drawHeldItem(ctx: Ctx, item: number): void {
  const def = ITEMS[item];
  if (!def) return;
  if (isBuilding(def)) {
    const full = def.segment === undefined ? def.scale! : 40, s = full * 0.6;
    const x = PLAYER_RADIUS + s * 0.7, half = s * 1.15;
    ctx.drawImage(itemSprite(item, full), x - half, -half, half * 2, half * 2);
    if (def.pps) ctx.drawImage(bladesSprite(item, full), x - s * BLADES_HALF, -s * BLADES_HALF, s * BLADES_HALF * 2, s * BLADES_HALF * 2);
  } else {
    const x = HAND_DIST * Math.cos(HAND_SPREAD) + 13, y = HAND_DIST * Math.sin(HAND_SPREAD) + 3, half = 17 * 1.15;
    ctx.drawImage(itemSprite(item, 40), x - half, y - half, half * 2, half * 2);
  }
}

/** How far through its swing a player is, 0 to 1; outside that range they aren't swinging. */
function swingPhase(p: RenderPlayer, weapon: number, melee: boolean, renderTime: number): number {
  const reloadMs = WEAPONS[weapon]?.reloadMs ?? 250;
  return (renderTime - p.swingTime) / (melee ? reloadMs : Math.min(reloadMs, 300));
}

export function drawPlayerShadow(ctx: Ctx, p: RenderPlayer): void {
  ctx.beginPath();
  ctx.arc(p.x + 13 * SHADOW_X, p.y + 13 * SHADOW_Y, PLAYER_RADIUS + 3, 0, TAU);
  ctx.fillStyle = SHADOW;
  ctx.fill();
}

/** `renderTime` is server time in ms, used to play the swing animation. */
export function drawPlayer(ctx: Ctx, p: RenderPlayer, renderTime: number): void {
  const skin = SKIN_COLORS[p.skin] ?? SKIN_COLORS[0];
  const holdingWeapon = p.held === HELD_WEAPON || p.held === HELD_SECONDARY;
  const weapon = holdingWeapon ? p.weapon : WeaponId.Fists;
  const melee = weapon !== WeaponId.Fists && !isBow(weapon);
  const t = swingPhase(p, weapon, melee, renderTime);
  const swinging = t >= 0 && t < 1;
  // 0 -> 1 -> 0 over the swing: the hand goes out and comes back.
  const punch = swinging ? Math.sin(t * Math.PI) : 0;
  const turn = !melee || !swinging ? 0 : t < SWING_OUT ? t / SWING_OUT : 1 - (t - SWING_OUT) / (1 - SWING_OUT);

  if (melee && swinging) drawTrail(ctx, p, weapon, t);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle - turn * SWING_ANGLE);

  if (weapon === WeaponId.Fists || !holdingWeapon) {
    for (const side of [-1, 1]) {
      const active = punch > 0 && (side === -1 ? p.swingHand === 0 : p.swingHand === 1);
      const spread = HAND_SPREAD - (active ? punch * 0.55 : 0);
      const dist = HAND_DIST + (active ? punch * 26 : 0);
      hand(ctx, Math.cos(spread * side) * dist, Math.sin(spread * side) * dist, skin);
    }
    if (!holdingWeapon) drawHeldItem(ctx, p.held);
  } else if (isBow(weapon)) {
    // Bow held out in front with the left hand; the right hand draws the
    // string and lets go when you shoot.
    const bowX = PLAYER_RADIUS + 14;
    const pull = 1 - punch;
    ctx.save();
    ctx.translate(bowX, 0);
    drawWeapon(ctx, weapon, pull * 0.8, p.weaponSkin);
    ctx.restore();
    hand(ctx, bowX + 4, -6, skin);
    hand(ctx, bowX - 10 - pull * 16, 8, skin);
  } else {
    // Moomoo style: hands at 45 degrees either side, the weapon held
    // diagonally out from the right hand, drawn under the hands.
    const hx = HAND_DIST * Math.cos(HAND_SPREAD);
    const hy = HAND_DIST * Math.sin(HAND_SPREAD);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(WEAPON_TILT);
    ctx.drawImage(weaponSprite(weapon, p.weaponSkin), -WEAPON_HALF, -WEAPON_HALF, WEAPON_HALF * 2, WEAPON_HALF * 2);
    ctx.restore();
    hand(ctx, hx, hy, skin);
    hand(ctx, hx, -hy, skin);
  }
  const half = PLAYER_RADIUS * HAT_HALF;
  ctx.drawImage(bodySprite(p.skin, p.cls, p.hat), -half, -half, half * 2, half * 2);
  const hurt = 1 - (renderTime - p.hurtTime) / HURT_MS;
  if (hurt > 0 && hurt <= 1) {
    ctx.globalAlpha *= hurt * 0.75;
    ctx.drawImage(flashSprite(p.skin, p.cls, p.hat), -half, -half, half * 2, half * 2);
  }
  ctx.restore();
}

/** The arc a blade leaves in the air: bright where the blade just was, gone by the middle of the swing. */
function drawTrail(ctx: Ctx, p: RenderPlayer, weapon: number, t: number): void {
  const fade = 1 - clamp01((t - 0.12) / 0.4);
  if (fade <= 0) return;
  const sweep = clamp01(t / SWING_OUT) * SWING_ANGLE;
  if (sweep < 0.1) return;
  // The tip's distance and direction from the body, from how the weapon is held.
  const len = WEAPON_LENGTH[weapon] ?? 90;
  const hx = HAND_DIST * Math.cos(HAND_SPREAD) + Math.cos(WEAPON_TILT) * len, hy = HAND_DIST * Math.sin(HAND_SPREAD) + Math.sin(WEAPON_TILT) * len;
  const r = Math.hypot(hx, hy), from = p.angle + Math.atan2(hy, hx), to = from - sweep;
  // A crescent: as wide as the blade where the blade is now, a point where it started.
  const alpha = ctx.globalAlpha, steps = 10;
  for (const [width, a] of [[0.62, 0.3], [0.3, 0.45]]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, from, to, true);
    for (let i = steps; i >= 0; i--) {
      const k = i / steps, d = r - len * width * k * (2 - k), at = from + (to - from) * k;
      ctx.lineTo(p.x + Math.cos(at) * d, p.y + Math.sin(at) * d);
    }
    ctx.closePath();
    ctx.globalAlpha = alpha * fade * a;
    ctx.fillStyle = p.weaponSkin ? SKINS[p.weaponSkin].color : "#ffffff";
    ctx.fill();
  }
  ctx.globalAlpha = alpha;
}

/** What the flags say: a spawn bubble, sticky slush at the feet of the slowed, green fumes on the poisoned. */
export function drawFlags(ctx: Ctx, p: RenderPlayer, now: number): void {
  const r = PLAYER_RADIUS;
  if (p.flags & PlayerFlag.Poisoned) {
    for (let i = 0; i < 4; i++) {
      const t = (now / 900 + i / 4) % 1, a = i * 1.9 + p.id;
      circle(ctx, p.x + Math.cos(a) * r * 0.75, p.y + Math.sin(a) * r * 0.5 - t * 34, 7 * (1 - t) + 2, `rgba(122, 206, 76, ${0.85 * (1 - t)})`);
    }
  }
  if (p.flags & PlayerFlag.Slowed) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = now / 420 + (i / 3) * TAU;
      ctx.moveTo(p.x + Math.cos(a) * (r + 12), p.y + Math.sin(a) * (r + 12));
      ctx.arc(p.x, p.y, r + 12, a, a + 1.2);
    }
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(156, 220, 246, 0.9)";
    ctx.stroke();
  }
  if (p.flags & PlayerFlag.Protected) {
    const k = 1 + Math.sin(now / 220) * 0.03;
    circle(ctx, p.x, p.y, (r + 24) * k, "rgba(150, 215, 255, 0.24)", 5, "rgba(235, 250, 255, 0.85)");
    ctx.beginPath();
    ctx.arc(p.x, p.y, (r + 14) * k, Math.PI * 1.08, Math.PI * 1.42);
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.stroke();
  }
}

/** A little gold crown for whoever leads the board. */
function drawCrown(ctx: Ctx, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (const [px, py] of [[-15, 9], [-17, -7], [-8, 0], [0, -12], [8, 0], [17, -7], [15, 9]]) ctx.lineTo(px, py);
  ctx.closePath();
  paint(ctx, GOLD, 4, "#34363b");
  circle(ctx, 0, 3, 3, "#d64545");
  ctx.restore();
}

export interface NamePlate {
  /** You, a tribemate, or anyone else: decides the bar's colour. */
  side: "mine" | "tribe" | "enemy";
  tribe: string | undefined;
  chat: string | undefined;
  leader: boolean;
  /** Health a moment ago, for the white part that drains away. */
  lagPercent: number;
}

/** Name (with "[tribe] " in front, as in moomoo), age, health bar, and a chat bubble above if they just said something. */
export function drawNameAndHealth(ctx: Ctx, p: RenderPlayer, plate: NamePlate): void {
  const ny = p.y - PLAYER_RADIUS - 34;
  const label = plate.tribe ? `[${plate.tribe}] ${p.name}` : p.name;
  drawLabel(ctx, label, p.x, ny, 26, plate.side === "tribe" ? "#c4e8ff" : "#ffffff");
  if (plate.leader) drawCrown(ctx, p.x, ny - 27);

  const w = 88, by = p.y + PLAYER_RADIUS + 24;
  const color = plate.side === "mine" ? MINE : plate.side === "tribe" ? TRIBE : ENEMY;
  drawBar(ctx, p.x + 11, by, w, 10, p.hpPercent, color, plate.lagPercent);
  // Their age in a badge at the end of the bar: how strong they are, at a glance.
  circle(ctx, p.x - w / 2 - 1, by + 5, 14, "#34363b");
  drawLabel(ctx, String(p.age), p.x - w / 2 - 1, by + 6, p.age > 99 ? 13 : 17, "#ffffff");

  if (plate.chat) drawBubble(ctx, plate.chat, p.x, ny - (plate.leader ? 66 : 46));
}

/** A cream speech bubble with a tail. */
function drawBubble(ctx: Ctx, text: string, x: number, y: number): void {
  const w = labelWidth(text, 21, "#3a3431", "rgba(0,0,0,0)") + 26, h = 36;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 12);
  paint(ctx, CREAM, 5, "#34363b");
  ctx.beginPath();
  ctx.moveTo(x - 8, y + h / 2 - 1);
  ctx.lineTo(x, y + h / 2 + 11);
  ctx.lineTo(x + 8, y + h / 2 - 1);
  paint(ctx, CREAM, 0);
  ctx.beginPath();
  ctx.moveTo(x - 9, y + h / 2 + 1);
  ctx.lineTo(x, y + h / 2 + 12);
  ctx.lineTo(x + 9, y + h / 2 + 1);
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#34363b";
  ctx.lineJoin = "round";
  ctx.stroke();
  drawLabel(ctx, text, x, y + 1, 21, "#3a3431", "rgba(0,0,0,0)");
}
