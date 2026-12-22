// A player in moomoo.io style: a round body with two round hands in front,
// facing the mouse. Fists punch with alternating hands. Melee weapons are held
// across the front in both hands and swung by turning the whole player. Bows
// are drawn and released.

import { HELD_SECONDARY, HELD_WEAPON, ITEMS, PLAYER_RADIUS, PlayerFlag, SKINS, SKIN_COLORS, WeaponId, attackMs, isBuilding } from "@upperworld/shared";
import type { RenderPlayer } from "../state.ts";
import { drawBar, drawLabel, labelWidth } from "./bars.ts";
import { CREAM, ENEMY, GOLD, MINE, PLAYER_OUTLINE, TRIBE } from "./colors.ts";
import { TAU, circle, clamp01, paint, type Ctx } from "./kit.ts";
import { BLADES_HALF, bladesSprite, itemSprite } from "./items.ts";
import { HAT_HALF, drawHat } from "./hats.ts";
import { SHADOW_X, SHADOW_Y, cachedSprite } from "./sprites.ts";
import { WEAPON_HALF, drawBack, drawHelmet, drawWeapon, heldLength, isBow, weaponSprite } from "./weapons.ts";

const HAND_RADIUS = 15;
const HAND_SPREAD = 0.78;
const HAND_DIST = PLAYER_RADIUS;
const LINE = 5.5;
/** Where the right hand is, facing +x; the left one mirrors it. The line between them is the weapon's handle. */
const HAND_X = HAND_DIST * Math.cos(HAND_SPREAD), HAND_Y = HAND_DIST * Math.sin(HAND_SPREAD);
/**
 * Moomoo's melee swing: the whole player turns left, fast (the first quarter
 * of the reload), then back slowly. A hit stops the weapon a quarter turn
 * round, on what it hit; a miss carries it half way round.
 */
const SWING_HIT = Math.PI / 2;
const SWING_MISS = Math.PI;
const SWING_OUT = 0.25;
/** How far a held item reaches in over the edge of the body. */
const HOLD_OVERLAP = 13;
/** Bows across the hands: how far out the string is, and their size next to the icon's. */
const BOW_X = 24, BOW_SCALE = 1.3, CROSSBOW_SCALE = 1.2;
/** Being hit flashes you white this long (ms). */
const HURT_MS = 160;

const SHADOW = "rgba(22, 32, 40, 0.24)";

function hand(ctx: Ctx, x: number, y: number, skin: string): void {
  circle(ctx, x, y, HAND_RADIUS, skin, LINE, PLAYER_OUTLINE);
}

function hands(ctx: Ctx, spread: number, skin: string): void {
  for (const side of [-1, 1]) hand(ctx, HAND_DIST * Math.cos(spread), side * HAND_DIST * Math.sin(spread), skin);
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

/** The item in your hands, held in front between them as moomoo does: food as well as buildings. */
function drawHeldItem(ctx: Ctx, item: number): void {
  const def = ITEMS[item];
  if (!def) return;
  const building = isBuilding(def);
  const full = building && def.segment === undefined ? def.scale! : 40;
  const s = building ? full * 0.7 : 22;
  const x = PLAYER_RADIUS - HOLD_OVERLAP + s, half = s * 1.15;
  ctx.drawImage(itemSprite(item, full), x - half, -half, half * 2, half * 2);
  if (building && def.pps) ctx.drawImage(bladesSprite(item, full), x - s * BLADES_HALF, -s * BLADES_HALF, s * BLADES_HALF * 2, s * BLADES_HALF * 2);
}

/** How far through its reload a player is, 0 to 1 and beyond: the swing, or the bow being drawn again, takes all of it. */
function attackPhase(p: RenderPlayer, weapon: number, renderTime: number): number {
  return (renderTime - p.swingTime) / attackMs(weapon, p.cls, p.weaponSkin, p.hat);
}

/**
 * How far back a bow's string is, 0 to 1. It snaps forward with the shot; the
 * hand fetches the next arrow and has it fully drawn just as you can shoot again.
 */
function drawnBack(t: number): number {
  if (t < 0 || t >= 1) return 1;
  const k = clamp01((t - 0.3) / 0.65);
  return k * k * (3 - 2 * k);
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
  const t = attackPhase(p, weapon, renderTime);
  const swinging = t >= 0 && t < 1;
  // 0 -> 1 -> 0 over the swing: the hand goes out and comes back.
  const punch = swinging ? Math.sin(t * Math.PI) : 0;
  /** The recoil of a shot: all of it at once, gone within a fifth of the reload. */
  const kick = swinging ? Math.max(0, 1 - t * 5) : 0;
  const turn = !melee || !swinging ? 0 : t < SWING_OUT ? t / SWING_OUT : 1 - (t - SWING_OUT) / (1 - SWING_OUT);

  if (melee && swinging) drawTrail(ctx, p, weapon, t);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle - turn * (p.swingHit ? SWING_HIT : SWING_MISS));

  if (weapon === WeaponId.Fists) {
    for (const side of [-1, 1]) {
      const active = holdingWeapon && punch > 0 && (side === -1 ? p.swingHand === 0 : p.swingHand === 1);
      const spread = HAND_SPREAD - (active ? punch * 0.55 : 0);
      const dist = HAND_DIST + (active ? punch * 26 : 0);
      hand(ctx, Math.cos(spread * side) * dist, Math.sin(spread * side) * dist, skin);
    }
    if (!holdingWeapon) drawHeldItem(ctx, p.held);
  } else if (weapon === WeaponId.Crossbow || weapon === WeaponId.TripleCrossbow) {
    // Hands closer together under the stock, which lies on top of them.
    hands(ctx, HAND_SPREAD * 0.75, skin);
    ctx.save();
    ctx.translate(PLAYER_RADIUS + 14 - kick * 11, 0);
    ctx.scale(CROSSBOW_SCALE, CROSSBOW_SCALE);
    drawWeapon(ctx, weapon, drawnBack(t), p.weaponSkin);
    ctx.restore();
  } else if (isBow(weapon)) {
    // The bow lies across the front, a hand on each limb.
    ctx.save();
    ctx.translate(BOW_X - kick * 5, 0);
    ctx.scale(BOW_SCALE, BOW_SCALE);
    drawWeapon(ctx, weapon, drawnBack(t) * 0.8, p.weaponSkin);
    ctx.restore();
    hands(ctx, HAND_SPREAD, skin);
  } else {
    // Both hands on one long handle, held across the front of the body, so the
    // blade sticks out to the right and a swing sweeps it through what you face.
    ctx.save();
    ctx.translate(HAND_X, HAND_Y);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(weaponSprite(weapon, p.weaponSkin), -WEAPON_HALF, -WEAPON_HALF, WEAPON_HALF * 2, WEAPON_HALF * 2);
    ctx.restore();
    hands(ctx, HAND_SPREAD, skin);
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
  const sweep = clamp01(t / SWING_OUT) * (p.swingHit ? SWING_HIT : SWING_MISS);
  if (sweep < 0.1) return;
  // The tip's distance and direction from the body, from how the weapon is held.
  const len = heldLength(weapon), tipY = HAND_Y + len;
  const r = Math.hypot(HAND_X, tipY), from = p.angle + Math.atan2(tipY, HAND_X), to = from - sweep;
  // A crescent: as wide as the blade where the blade is now, a point where it started.
  const alpha = ctx.globalAlpha, steps = 18;
  for (const [width, a] of [[0.62, 0.18], [0.3, 0.28]]) {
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
    circle(ctx, p.x, p.y, (r + 24) * k, "rgba(190, 232, 255, 0.18)", 5, "rgba(235, 250, 255, 0.85)");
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
