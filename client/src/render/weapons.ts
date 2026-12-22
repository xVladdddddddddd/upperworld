// Weapons, class looks and projectiles, drawn in code in moomoo's flat style.
// A weapon is drawn with its grip at (0, 0) pointing along +x; the player
// renderer puts the grip in the right hand and turns the whole player to swing.

import { ClassId, ProjectileKind, SKINS, WEAPONS, WeaponId } from "@upperworld/shared";
import { GOLD, IRON, IRON_LIGHT, OUTLINE, WOOD, WOOD_DARK, WOOD_LIGHT } from "./colors.ts";
import { TAU, box, circle, ellipse, line, paint, poly, type Ctx } from "./kit.ts";
import { cachedSprite } from "./sprites.ts";

const BLACK = "#2f2f34";

/** Blade colours for the weapon being drawn: steel, or its ore skin. Set by drawWeapon. */
let steel = SKINS[0].color;
let edge = SKINS[0].edge;
/** A light streak on the blade: white on steel, paler ore on skins. */
const SHINE = "rgba(255, 255, 255, 0.55)";

/** A straight double-edged blade from x0 to its point at x1, `w` wide, darker below the middle. */
function blade(ctx: Ctx, x0: number, x1: number, w: number): void {
  const h = w / 2;
  poly(ctx, [x0, -h, x1 - w, -h, x1, 0, x1 - w, h, x0, h], steel, 4.5);
  poly(ctx, [x0, 0, x1 - 2, 0, x1 - w, h - 1.5, x0, h - 1.5], edge);
  line(ctx, [x0 + 5, -h * 0.5, x1 - w * 1.4, -h * 0.5], w * 0.13, SHINE);
}

/** A katana blade: thin, curving away from the cutting edge. */
function curvedBlade(ctx: Ctx, x0: number, x1: number, w: number): void {
  const bend = (x1 - x0) * 0.09, mid = (x0 + x1) / 2;
  ctx.beginPath();
  ctx.moveTo(x0, -w / 2);
  ctx.quadraticCurveTo(mid, -w / 2 - bend, x1, -bend * 1.25);
  ctx.quadraticCurveTo(mid + 6, w / 2 - bend * 0.9, x0, w / 2);
  ctx.closePath();
  paint(ctx, steel, 4.5);
  ctx.beginPath();
  ctx.moveTo(x0, w * 0.12);
  ctx.quadraticCurveTo(mid, w * 0.1 - bend, x1 - 3, -bend * 1.2);
  ctx.quadraticCurveTo(mid + 6, w / 2 - 1 - bend * 0.9, x0, w / 2 - 1);
  ctx.closePath();
  paint(ctx, edge);
}

function axeHead(ctx: Ctx, x: number, side: number, size: number): void {
  const p = (k: number) => {
    ctx.beginPath();
    ctx.moveTo(x - size * 0.3, 0);
    ctx.quadraticCurveTo(x - size * 0.32, side * size * 0.6, x - size * 0.72 * k, side * size * k);
    ctx.quadraticCurveTo(x, side * size * 1.34 * k, x + size * 0.72 * k, side * size * k);
    ctx.quadraticCurveTo(x + size * 0.32, side * size * 0.6, x + size * 0.3, 0);
    ctx.closePath();
  };
  p(1);
  paint(ctx, steel, 4.5);
  p(0.72);
  paint(ctx, edge);
}

/** A round handle with a wrap and an end cap. */
function grip(ctx: Ctx, x0: number, x1: number, w: number, fill: string, wrap: string, cap: string): void {
  box(ctx, x0, -w / 2, x1 - x0, w, w * 0.4, fill, 4);
  for (let x = x0 + 5; x < x1 - 3; x += 5) line(ctx, [x, w * 0.3, x + 2.5, -w * 0.3], 1.8, wrap);
  circle(ctx, x0, 0, w * 0.62, cap, 3.5);
}

/** The bow's limbs: an arc bulging forward, `half` long each way, thick at the grip. */
function bowArc(ctx: Ctx, half: number, depth: number, fill: string, light: string): void {
  const arc = (lw: number, color: string, k = 1, dx = 0) => {
    ctx.beginPath();
    ctx.moveTo(dx - 3, -half * k);
    ctx.quadraticCurveTo(depth * 0.7, -half * 0.86 * k, depth, -half * 0.34);
    ctx.quadraticCurveTo(depth * 1.12, 0, depth, half * 0.34);
    ctx.quadraticCurveTo(depth * 0.7, half * 0.86 * k, dx - 3, half * k);
    ctx.lineWidth = lw;
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.stroke();
  };
  arc(12, OUTLINE);
  arc(6, fill);
  arc(2, light, 0.8, 4);
  box(ctx, depth * 1.06 - 5, -9, 9, 18, 3, "#5a3c25", 3);
}

function bowString(ctx: Ctx, half: number, pull: number): void {
  line(ctx, [-2, -half, -pull, 0, -2, half], 2, "#f5f1e4");
}

/** An arrow lying on the string. */
function nocked(ctx: Ctx, pull: number, depth: number, tip: string): void {
  line(ctx, [-pull, 0, depth + 16, 0], 5.5, OUTLINE);
  line(ctx, [-pull, 0, depth + 16, 0], 2.5, WOOD_LIGHT);
  poly(ctx, [depth + 28, 0, depth + 14, -6, depth + 14, 6], tip, 3);
}

/** `pull` 1 is cocked. The bolts go on once the string is most of the way back; until then the groove is empty. */
function crossbow(ctx: Ctx, bolts: number, pull: number): void {
  box(ctx, -30, -7, 58, 14, 4, WOOD, 4.5);
  box(ctx, -26, -4.5, 48, 4, 2, WOOD_LIGHT);
  ctx.save();
  ctx.translate(16, 0);
  bowArc(ctx, bolts > 1 ? 34 : 29, 12, edge, steel);
  bowString(ctx, bolts > 1 ? 34 : 29, 14 * pull);
  ctx.restore();
  if (pull < 0.6) return;
  for (let i = 0; i < bolts; i++) {
    const y = (i - (bolts - 1) / 2) * 10;
    line(ctx, [2, y * 0.6, 36, y], 6.5, OUTLINE);
    line(ctx, [2, y * 0.6, 36, y], 3, "#e4d9bf");
    poly(ctx, [46, y * 1.1, 34, y - 5, 34, y + 5], steel, 3);
  }
}

const BOW_HALF: Partial<Record<number, number>> = { [WeaponId.NormalBow]: 38, [WeaponId.LargeBow]: 48, [WeaponId.PoisonousBow]: 40 };

/**
 * One weapon, grip at the origin. `pull` (0 to 1) draws a bow's or crossbow's string back.
 * `skin` (WeaponSkin) recolours blades and bows with the ore you earned it from.
 * Melee weapons are about as long as their reach, so what you see is what hits.
 * `held` gives them the long handle that both hands of a player grip; icons do
 * without it, since it would only make the blade smaller.
 */
export function drawWeapon(ctx: Ctx, weapon: number, pull = 0, skin = 0, held = false): void {
  // How far the handle reaches back past the left hand, and forward out of the right one.
  const b = held ? HANDLE_BACK : 0, f = held ? HANDLE_FRONT : 0;
  const sk = SKINS[skin] ?? SKINS[0];
  steel = sk.color;
  edge = sk.edge;
  switch (weapon) {
    case WeaponId.Sword:
      grip(ctx, -15 - b, 6 + f, 8, WOOD, WOOD_DARK, IRON_LIGHT);
      box(ctx, 4 + f, -18, 9, 36, 4, IRON_LIGHT, 4);
      return blade(ctx, 12 + f, 94 + f, 18);
    case WeaponId.LargeSword:
      grip(ctx, -20 - b, 6 + f, 9, "#3b5a7a", "#294055", GOLD);
      blade(ctx, 12 + f, 112 + f, 23);
      box(ctx, 3 + f, -22, 10, 44, 5, GOLD, 4);
      return circle(ctx, 8 + f, 0, 4.5, skin ? edge : "#5bc3d4", 2.5);
    case WeaponId.BasicAxe:
      box(ctx, -18 - b, -4.5, 98 + b + f, 9, 4, WOOD_LIGHT, 4);
      line(ctx, [-12 - b, 0, 0, 0], 4, "#8d5d3a");
      axeHead(ctx, 66 + f, -1, 27);
      return box(ctx, 58 + f, -7, 16, 14, 3, IRON, 4);
    case WeaponId.DoubleAxe:
      box(ctx, -20 - b, -4.5, 108 + b + f, 9, 4, WOOD, 4);
      line(ctx, [-14 - b, 0, 2, 0], 4, WOOD_DARK);
      axeHead(ctx, 70 + f, -1, 29);
      axeHead(ctx, 70 + f, 1, 29);
      box(ctx, 60 + f, -8, 20, 16, 4, IRON, 4);
      return circle(ctx, 70 + f, 0, 3.5, GOLD, 2);
    case WeaponId.ShortKatana:
      grip(ctx, -20 - b, 8 + f, 8, BLACK, "#d9d2bf", BLACK);
      curvedBlade(ctx, 12 + f, 100 + f, 10);
      return ellipse(ctx, 9 + f, 0, 4, 11, GOLD, 3.5);
    case WeaponId.Katana:
      grip(ctx, -25 - b, 8 + f, 8, "#8f2f33", "#f1e6cf", GOLD);
      curvedBlade(ctx, 12 + f, 116 + f, 11);
      return ellipse(ctx, 9 + f, 0, 4.5, 12.5, GOLD, 3.5);
    case WeaponId.NormalBow:
    case WeaponId.LargeBow:
    case WeaponId.PoisonousBow: {
      const half = BOW_HALF[weapon]!;
      const [fill, light] = skin > 0 ? [edge, steel] : weapon === WeaponId.PoisonousBow ? ["#4f8a3b", "#8fd16a"] : weapon === WeaponId.LargeBow ? ["#7a3f2c", "#c07a52"] : [WOOD, WOOD_LIGHT];
      bowString(ctx, half, pull * 24);
      if (pull > 0.25) nocked(ctx, pull * 24, 14, weapon === WeaponId.PoisonousBow ? "#a6e66f" : steel);
      return bowArc(ctx, half, 14, fill, light);
    }
    case WeaponId.Crossbow:
      return crossbow(ctx, 1, pull);
    case WeaponId.TripleCrossbow:
      return crossbow(ctx, 3, pull);
  }
}

/** Extra handle of a weapon in a player's hands: back to the left hand, and forward so the guard clears the right one. */
const HANDLE_BACK = 50, HANDLE_FRONT = 16;

/** A melee weapon as a player holds it, as a cached picture: right hand at the centre, WEAPON_HALF units each way. */
export const WEAPON_HALF = 140;
export function weaponSprite(weapon: number, skin: number): HTMLCanvasElement {
  return cachedSprite(`w${weapon}:${skin}`, WEAPON_HALF, (ctx) => {
    // A swing turns left, so a katana is held edge first: bent back, away from where it goes.
    if (weapon === WeaponId.ShortKatana || weapon === WeaponId.Katana) ctx.scale(1, -1);
    drawWeapon(ctx, weapon, 0, skin, true);
  });
}

/** How far a melee weapon's tip is from its grip, without the extra handle: for icons and the swing trail. */
export const WEAPON_LENGTH: Partial<Record<number, number>> = {
  [WeaponId.Sword]: 94, [WeaponId.LargeSword]: 112, [WeaponId.BasicAxe]: 88, [WeaponId.DoubleAxe]: 96, [WeaponId.ShortKatana]: 100, [WeaponId.Katana]: 116,
};

/** How far the tip is from the right hand of the player holding it. */
export const heldLength = (weapon: number): number => (WEAPON_LENGTH[weapon] ?? 90) + HANDLE_FRONT;

export const isBow = (weapon: number): boolean => WEAPONS[weapon]?.slot === "secondary";

/** Hotbar and card icon for a weapon, as a data URL. */
const iconCache = new Map<string, string>();
export function weaponIconUrl(weapon: number, skin = 0): string {
  const key = `${weapon}:${skin}`;
  let url = iconCache.get(key);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.translate(64, 64);
  if (weapon === WeaponId.Fists) {
    circle(ctx, 0, 0, 33, "#bf8f54", 9);
    for (const y of [-13, 0, 13]) line(ctx, [14, y, 24, y], 5, "#8f6638");
  } else if (isBow(weapon)) {
    ctx.rotate(-Math.PI / 4);
    ctx.scale(1.25, 1.25);
    ctx.translate(-8, 0);
    drawWeapon(ctx, weapon, weapon === WeaponId.Crossbow || weapon === WeaponId.TripleCrossbow ? 1 : 0, skin);
  } else {
    ctx.rotate(-Math.PI / 4);
    const len = (WEAPON_LENGTH[weapon] ?? 100) + 24;
    ctx.scale(148 / len, 148 / len);
    ctx.translate(-len / 2 + 22, 0);
    drawWeapon(ctx, weapon, 0, skin);
  }
  url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

// ---- Class looks (ClassTree.png) ------------------------------------------

/** What a class carries on its back, drawn under the body: a quiver, or two swords. */
export function drawBack(ctx: Ctx, cls: number, r: number): void {
  if (cls === ClassId.Archer || cls === ClassId.Huntsman || cls === ClassId.Scout) {
    ctx.save();
    ctx.translate(-r * 0.72, -r * 0.5);
    ctx.rotate(Math.PI + 0.62);
    for (const y of [-0.17, 0, 0.17]) {
      line(ctx, [r * 0.3, y * r, r * 0.92, y * r * 1.4], r * 0.1, OUTLINE);
      poly(ctx, [r * 0.8, y * r * 1.35 - r * 0.1, r * 1.05, y * r * 1.45 - r * 0.1, r * 0.98, y * r * 1.45, r * 1.05, y * r * 1.45 + r * 0.1, r * 0.8, y * r * 1.35 + r * 0.1], "#b8433d", r * 0.055);
    }
    box(ctx, -r * 0.3, -r * 0.29, r * 0.85, r * 0.58, r * 0.12, "#7b4b36", r * 0.12);
    box(ctx, r * 0.34, -r * 0.29, r * 0.16, r * 0.58, r * 0.04, "#a66d4e", r * 0.06);
    ctx.restore();
  } else if (cls === ClassId.Samurai) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(-r * 0.55, side * r * 0.45);
      ctx.rotate(Math.PI - side * 0.62);
      box(ctx, -r * 0.2, -r * 0.1, r * 1.05, r * 0.2, r * 0.08, "#4a3d3a", r * 0.09);
      line(ctx, [r * 0.5, 0, r * 0.76, 0], r * 0.09, "#c9b98d");
      ctx.restore();
    }
  }
}

/** Hair colours, one per skin in SKIN_COLORS, so players stay easy to tell apart. */
const HAIR: readonly (readonly [string, string])[] = [
  ["#6f4026", "#8d5a3a"], ["#96593f", "#b27455"], ["#3d2b22", "#5b4436"], ["#d9a441", "#f0c66c"], ["#7d8792", "#a0a9b3"],
  ["#5b2630", "#7d3c47"], ["#c9503f", "#e57a63"], ["#8d4fa8", "#ab74c4"], ["#2f3f6b", "#4a5c8f"], ["#3f6b34", "#5d8b4f"],
];

/** Hair parted at the front, the concept art's bare head: the face and one's skin colour stay in view. */
function hair(ctx: Ctx, r: number, skin: number): void {
  const [dark, lit] = HAIR[skin] ?? HAIR[0];
  ctx.beginPath();
  ctx.moveTo(r * 0.08, 0);
  for (const side of [-1, 1]) {
    if (side < 0) {
      ctx.quadraticCurveTo(r * 0.3, -r * 0.42, r * 0.56, -r * 0.62);
      ctx.quadraticCurveTo(r * 0.36, -r * 1.0, -r * 0.1, -r * 1.03);
      ctx.quadraticCurveTo(-r * 0.94, -r * 0.92, -r * 1.05, 0);
    } else {
      ctx.quadraticCurveTo(-r * 0.94, r * 0.92, -r * 0.1, r * 1.03);
      ctx.quadraticCurveTo(r * 0.36, r * 1.0, r * 0.56, r * 0.62);
      ctx.quadraticCurveTo(r * 0.3, r * 0.42, r * 0.08, 0);
    }
  }
  ctx.closePath();
  paint(ctx, dark, r * 0.13);
  line(ctx, [r * 0.02, 0, -r * 0.62, 0], r * 0.06, OUTLINE);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, side * r * 0.16);
    ctx.quadraticCurveTo(0, side * r * 0.52, r * 0.24, side * r * 0.72);
    ctx.moveTo(-r * 0.5, side * r * 0.16);
    ctx.quadraticCurveTo(-r * 0.5, side * r * 0.52, -r * 0.2, side * r * 0.76);
    ctx.lineWidth = r * 0.09;
    ctx.lineCap = "round";
    ctx.strokeStyle = lit;
    ctx.stroke();
  }
}

/**
 * Class helmets, drawn over the body, facing +x. Cosmetic only: the design doc
 * keeps stat effects on moomoo's hats.
 */
export function drawHelmet(ctx: Ctx, cls: number, r: number, skin = 0): void {
  const lw = r * 0.13;
  const horned = (horn: string, tip: string, crest: string, crestLit: string) => {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, side * r * 0.78);
      ctx.quadraticCurveTo(-r * 0.1, side * r * 1.42, r * 0.68, side * r * 1.46);
      ctx.quadraticCurveTo(r * 0.34, side * r * 1.16, r * 0.34, side * r * 0.76);
      ctx.closePath();
      paint(ctx, horn, lw);
      line(ctx, [r * 0.38, side * r * 1.33, r * 0.54, side * r * 1.4], r * 0.09, tip);
    }
    circle(ctx, 0, 0, r * 0.95, "#4c5056", lw);
    ctx.beginPath();
    ctx.arc(-r * 0.05, -r * 0.05, r * 0.72, 0, TAU);
    paint(ctx, "#5c6168");
    // The face opening at the front, with a nose guard.
    for (const side of [-1, 1]) poly(ctx, [r * 0.62, side * r * 0.1, r * 0.84, side * r * 0.14, r * 0.7, side * r * 0.52, r * 0.5, side * r * 0.46], "#26272b");
    box(ctx, -r * 0.94, -r * 0.2, r * 1.5, r * 0.4, r * 0.18, crest, lw * 0.85);
    for (let i = 0; i < 4; i++) line(ctx, [-r * (0.68 - i * 0.32), -r * 0.1, -r * (0.68 - i * 0.32), r * 0.1], r * 0.09, crestLit);
    circle(ctx, r * 0.62, 0, r * 0.11, GOLD, lw * 0.6);
  };
  switch (cls) {
    case ClassId.HeavyKnight:
      return horned("#4fbf57", "#a6eba2", "#46b04e", "#8ade8a");
    case ClassId.Scout:
      return horned("#3d9fb3", "#a4e3ee", "#37a0b6", "#8bdbe8");
    case ClassId.Samurai:
      circle(ctx, 0, 0, r * 0.96, "#3d3f45", lw);
      circle(ctx, -r * 0.06, -r * 0.06, r * 0.72, "#50535a");
      for (let i = 0; i < 5; i++) {
        const a = Math.PI + (i - 2) * 0.42;
        line(ctx, [-r * 0.05, 0, Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86], r * 0.05, "#2f3036");
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, -0.95, 0.95);
      ctx.lineWidth = r * 0.24;
      ctx.strokeStyle = "#c23a35";
      ctx.lineCap = "butt";
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(r * 0.36, side * r * 0.05);
        ctx.quadraticCurveTo(r * 0.5, side * r * 0.62, r * 1.2, side * r * 0.72);
        ctx.quadraticCurveTo(r * 0.78, side * r * 0.4, r * 0.62, side * r * 0.02);
        ctx.closePath();
        paint(ctx, GOLD, lw * 0.7);
      }
      return circle(ctx, r * 0.42, 0, r * 0.17, "#f6d873", lw * 0.65);
    case ClassId.Huntsman:
      // A pointed hood, open at the front.
      ctx.beginPath();
      ctx.moveTo(-r * 1.3, r * 0.08);
      ctx.quadraticCurveTo(-r * 0.85, -r * 0.98, r * 0.12, -r * 1.0);
      ctx.quadraticCurveTo(r * 0.72, -r * 0.92, r * 0.72, -r * 0.5);
      ctx.quadraticCurveTo(r * 0.42, 0, r * 0.72, r * 0.5);
      ctx.quadraticCurveTo(r * 0.72, r * 0.92, r * 0.12, r * 1.0);
      ctx.quadraticCurveTo(-r * 0.85, r * 0.98, -r * 1.3, r * 0.08);
      ctx.closePath();
      paint(ctx, "#a9b0b5", lw);
      ctx.beginPath();
      ctx.moveTo(-r * 1.05, r * 0.02);
      ctx.quadraticCurveTo(-r * 0.7, -r * 0.7, r * 0.1, -r * 0.74);
      ctx.quadraticCurveTo(-r * 0.1, -r * 0.1, -r * 1.05, r * 0.02);
      ctx.closePath();
      paint(ctx, "#c8cdd1");
      line(ctx, [-r * 1.05, r * 0.03, r * 0.42, 0], r * 0.07, "#80878d");
      ctx.beginPath();
      ctx.moveTo(r * 0.62, -r * 0.46);
      ctx.quadraticCurveTo(r * 0.36, 0, r * 0.62, r * 0.46);
      ctx.lineWidth = r * 0.12;
      ctx.strokeStyle = "#5b6167";
      ctx.stroke();
      return;
    default:
      return hair(ctx, r, skin);
  }
}

// ---- Projectiles -----------------------------------------------------------

/** Arrows, bolts and turret shots, pointing along +x with the tip at the origin. */
export function drawProjectile(ctx: Ctx, kind: number): void {
  if (kind === ProjectileKind.TurretShot) {
    circle(ctx, 0, 0, 10, IRON, 4);
    return circle(ctx, -3, -3, 3.5, "#c2c9cf");
  }
  const bolt = kind === ProjectileKind.Bolt;
  const poison = kind === ProjectileKind.PoisonArrow;
  const len = bolt ? 38 : 50;
  line(ctx, [-len, 0, -10, 0], 8, OUTLINE);
  line(ctx, [-len, 0, -10, 0], 3.5, poison ? "#7fb35a" : bolt ? "#d8c39a" : WOOD_LIGHT);
  poly(ctx, [2, 0, -14, -7.5, -10, 0, -14, 7.5], poison ? "#a6e66f" : "#dfe4e8", 3.5);
  for (const side of [-1, 1]) {
    poly(ctx, [-len + 13, side * 2, -len + 4, side * 9, -len - 7, side * 9, -len, side * 2], poison ? "#5c9440" : bolt ? IRON_LIGHT : "#d24a44", 2.5);
  }
}

export const PROJECTILE_HALF = 62;
export function projectileSprite(kind: number): HTMLCanvasElement {
  return cachedSprite(`p${kind}`, PROJECTILE_HALF, (ctx) => drawProjectile(ctx, kind));
}
