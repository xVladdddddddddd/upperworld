// A player in moomoo.io style: a round body with two round hands in front,
// facing the mouse. Fists punch with alternating hands, melee weapons are held
// pointing forward in the right hand and swung by turning the whole player,
// and bows are drawn and released.

import { HELD_SECONDARY, HELD_WEAPON, ITEMS, PLAYER_RADIUS, SKIN_COLORS, WEAPONS, WeaponId, isBuilding } from "@upperworld/shared";
import type { RenderPlayer } from "../state.ts";
import { PLAYER_OUTLINE } from "./colors.ts";
import { drawItem, drawWindmillBlades } from "./items.ts";
import { drawHat } from "./hats.ts";
import { drawHelmet, drawWeapon, isBow } from "./weapons.ts";

const HAND_RADIUS = 15;
const HAND_SPREAD = 0.78;
const HAND_DIST = PLAYER_RADIUS;
/** Moomoo's melee swing: turn this far left, fast (the first quarter), then back slowly. */
const SWING_ANGLE = Math.PI / 2;
const SWING_OUT = 0.25;
/** Moomoo holds melee weapons at a slant: turned this far outward (away from the body) from straight ahead. */
const WEAPON_TILT = Math.PI / 7;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, lineWidth: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = PLAYER_OUTLINE;
    ctx.stroke();
  }
}

/** The item in your hands: buildings are held out in front, food in the right hand. */
function drawHeldItem(ctx: CanvasRenderingContext2D, item: number): void {
  const def = ITEMS[item];
  if (!def) return;
  ctx.save();
  if (isBuilding(def)) {
    const s = (def.scale ?? 40) * 0.6;
    ctx.translate(PLAYER_RADIUS + s * 0.7, 0);
    drawItem(ctx, item, s);
    if (def.pps) drawWindmillBlades(ctx, s);
  } else {
    ctx.translate(HAND_DIST * Math.cos(HAND_SPREAD) + 12, HAND_DIST * Math.sin(HAND_SPREAD) + 4);
    drawItem(ctx, item, 15);
  }
  ctx.restore();
}

/** `renderTime` is server time in ms, used to play the swing animation. */
export function drawPlayer(ctx: CanvasRenderingContext2D, p: RenderPlayer, renderTime: number): void {
  const skin = SKIN_COLORS[p.skin] ?? SKIN_COLORS[0];
  const holdingWeapon = p.held === HELD_WEAPON || p.held === HELD_SECONDARY;
  const weapon = holdingWeapon ? p.weapon : WeaponId.Fists;
  const melee = weapon !== WeaponId.Fists && !isBow(weapon);
  const reloadMs = WEAPONS[weapon]?.reloadMs ?? 250;
  const t = (renderTime - p.swingTime) / (melee ? reloadMs : Math.min(reloadMs, 300));
  const swinging = t >= 0 && t < 1;
  // 0 -> 1 -> 0 over the swing: the hand goes out and comes back.
  const punch = swinging ? Math.sin(t * Math.PI) : 0;
  const turn = !melee || !swinging ? 0 : t < SWING_OUT ? t / SWING_OUT : 1 - (t - SWING_OUT) / (1 - SWING_OUT);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle - turn * SWING_ANGLE);

  if (weapon === WeaponId.Fists || !holdingWeapon) {
    for (const side of [-1, 1]) {
      const active = punch > 0 && (side === -1 ? p.swingHand === 0 : p.swingHand === 1);
      const spread = HAND_SPREAD - (active ? punch * 0.55 : 0);
      const dist = HAND_DIST + (active ? punch * 26 : 0);
      circle(ctx, Math.cos(spread * side) * dist, Math.sin(spread * side) * dist, HAND_RADIUS, skin, 5.5);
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
    circle(ctx, bowX, -6, HAND_RADIUS, skin, 5.5);
    circle(ctx, bowX - 10 - pull * 16, 8, HAND_RADIUS, skin, 5.5);
  } else {
    // Moomoo style: hands at 45 degrees either side, the weapon held
    // diagonally out from the right hand, drawn under the hands.
    const hx = HAND_DIST * Math.cos(HAND_SPREAD);
    const hy = HAND_DIST * Math.sin(HAND_SPREAD);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(WEAPON_TILT);
    drawWeapon(ctx, weapon, 0, p.weaponSkin);
    ctx.restore();
    circle(ctx, hx, hy, HAND_RADIUS, skin, 5.5);
    circle(ctx, hx, -hy, HAND_RADIUS, skin, 5.5);
  }
  circle(ctx, 0, 0, PLAYER_RADIUS, skin, 5.5);
  // A stat hat draws over the class helmet, so everyone can see who wears one (design doc).
  if (p.hat) drawHat(ctx, p.hat, PLAYER_RADIUS);
  else drawHelmet(ctx, p.cls, PLAYER_RADIUS);
  ctx.restore();
}

/**
 * Name (with "[tribe] " in front, as in moomoo), health bar, and a chat bubble
 * above if they just said something. `ally` is you or a tribemate: green bar.
 */
export function drawNameAndHealth(
  ctx: CanvasRenderingContext2D, p: RenderPlayer, ally: boolean, tribe: string | undefined, chat: string | undefined,
): void {
  ctx.font = "26px 'Hammersmith One', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#3d3f42";
  ctx.fillStyle = "#fff";
  const ny = p.y - PLAYER_RADIUS - 30;
  const label = tribe ? `[${tribe}] ${p.name}` : p.name;
  ctx.strokeText(label, p.x, ny);
  ctx.fillText(label, p.x, ny);

  if (chat) {
    // Moomoo's chat: a dark rounded box above the name.
    ctx.font = "22px 'Hammersmith One', sans-serif";
    const w = ctx.measureText(chat).width + 20;
    const cy = ny - 42;
    ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, cy - 17, w, 34, 8);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(chat, p.x, cy + 1);
  }

  // Moomoo's bar: dark track, green for you, red for everyone else.
  const w = 100;
  const h = 17;
  const by = p.y + PLAYER_RADIUS + 22;
  ctx.fillStyle = "#3d3f42";
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2 - 4, by - 4, w + 8, h, 8);
  ctx.fill();
  ctx.fillStyle = ally ? "#8ecc51" : "#cc5151";
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, by, Math.max(0, (w * p.hpPercent) / 100), h - 8, 4);
  ctx.fill();
}
