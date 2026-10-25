// Weapons, class helmets and projectiles, drawn procedurally in moomoo's flat
// style. A weapon is drawn with its grip at (0, 0) pointing along +x; the
// player renderer puts the grip in a hand and rotates it for the swing.

import { ClassId, ProjectileKind, SKINS, WEAPONS, WeaponId } from "@upperworld/shared";
import { OUTLINE } from "./colors.ts";

const STEEL = "#c9cdd1";
const STEEL_DARK = "#9aa0a6";
const WOOD = "#8c5a2b";
const WOOD_LIGHT = "#a5794a";
const GOLD = "#d4b23a";
const BLACK = "#2b2b2e";

/** Blade colours for the weapon being drawn: steel, or its ore skin. Set by drawWeapon. */
let blade1 = STEEL;
let blade2 = STEEL_DARK;

function fillStroke(ctx: CanvasRenderingContext2D, fill: string, lineWidth = 4): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, lw = 4): void {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  fillStroke(ctx, fill, lw);
}

/** A straight blade from x0 to its point at x1, `w` wide. */
function blade(ctx: CanvasRenderingContext2D, x0: number, x1: number, w: number, fill = blade1): void {
  ctx.beginPath();
  ctx.moveTo(x0, -w / 2);
  ctx.lineTo(x1 - w, -w / 2);
  ctx.lineTo(x1, 0);
  ctx.lineTo(x1 - w, w / 2);
  ctx.lineTo(x0, w / 2);
  ctx.closePath();
  fillStroke(ctx, fill);
}

/** A katana blade: thin, with a gentle curve toward the back edge. */
function curvedBlade(ctx: CanvasRenderingContext2D, x0: number, x1: number, w: number): void {
  const bend = (x1 - x0) * 0.08;
  ctx.beginPath();
  ctx.moveTo(x0, -w / 2);
  ctx.quadraticCurveTo((x0 + x1) / 2, -w / 2 - bend, x1, -bend);
  ctx.quadraticCurveTo((x0 + x1) / 2, w / 2 - bend, x0, w / 2);
  ctx.closePath();
  fillStroke(ctx, blade1);
}

function axeHead(ctx: CanvasRenderingContext2D, x: number, side: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x - size * 0.35, 0);
  ctx.lineTo(x - size * 0.6, side * size);
  ctx.quadraticCurveTo(x, side * size * 1.25, x + size * 0.6, side * size);
  ctx.lineTo(x + size * 0.35, 0);
  ctx.closePath();
  fillStroke(ctx, blade2);
}

/** The bow's limbs: an arc bulging forward, `half` long each way. */
function bowArc(ctx: CanvasRenderingContext2D, half: number, depth: number, fill: string): void {
  ctx.beginPath();
  ctx.moveTo(0, -half);
  ctx.quadraticCurveTo(depth * 2, 0, 0, half);
  ctx.lineWidth = 11;
  ctx.strokeStyle = OUTLINE;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.strokeStyle = fill;
  ctx.stroke();
}

function bowString(ctx: CanvasRenderingContext2D, half: number, pull: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -half);
  ctx.lineTo(-pull, 0);
  ctx.lineTo(0, half);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#eee";
  ctx.stroke();
}

function crossbow(ctx: CanvasRenderingContext2D, bolts: number): void {
  rect(ctx, -26, -6, 52, 12, WOOD);
  ctx.save();
  ctx.translate(20, 0);
  bowArc(ctx, 26, 8, STEEL_DARK);
  bowString(ctx, 26, 0);
  ctx.restore();
  for (let i = 0; i < bolts; i++) {
    const y = (i - (bolts - 1) / 2) * 9;
    rect(ctx, 0, y - 2, 34, 4, blade1, 2);
  }
}

/**
 * One weapon, grip at the origin. `pull` (0 to 1) draws a bow's string back.
 * `skin` (WeaponSkin) recolours blades and bows with the ore you earned it from.
 * Melee weapons are about as long as their reach, so what you see is what hits.
 */
export function drawWeapon(ctx: CanvasRenderingContext2D, weapon: number, pull = 0, skin = 0): void {
  const sk = SKINS[skin] ?? SKINS[0];
  blade1 = sk.color;
  blade2 = sk.edge;
  switch (weapon) {
    case WeaponId.Sword:
      rect(ctx, -14, -4, 18, 8, WOOD);
      rect(ctx, 4, -13, 7, 26, STEEL_DARK);
      return blade(ctx, 11, 92, 12);
    case WeaponId.LargeSword:
      rect(ctx, -16, -5, 20, 10, WOOD);
      rect(ctx, 4, -16, 8, 32, GOLD);
      return blade(ctx, 12, 108, 16);
    case WeaponId.BasicAxe:
      rect(ctx, -14, -4, 92, 8, WOOD_LIGHT);
      return axeHead(ctx, 66, -1, 24);
    case WeaponId.DoubleAxe:
      rect(ctx, -14, -4, 98, 8, WOOD_LIGHT);
      axeHead(ctx, 70, -1, 26);
      return axeHead(ctx, 70, 1, 26);
    case WeaponId.ShortKatana:
      rect(ctx, -16, -4, 22, 8, BLACK);
      ctx.beginPath();
      ctx.ellipse(8, 0, 4, 10, 0, 0, Math.PI * 2);
      fillStroke(ctx, GOLD, 3);
      return curvedBlade(ctx, 12, 98, 8);
    case WeaponId.Katana:
      rect(ctx, -18, -4, 24, 8, BLACK);
      ctx.beginPath();
      ctx.ellipse(8, 0, 4, 11, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#b33a3a", 3);
      return curvedBlade(ctx, 12, 112, 8);
    case WeaponId.NormalBow:
    case WeaponId.LargeBow:
    case WeaponId.PoisonousBow: {
      const half = weapon === WeaponId.LargeBow ? 46 : 38;
      const fill = skin > 0 ? blade1 : weapon === WeaponId.PoisonousBow ? "#6aa84f" : WOOD;
      bowArc(ctx, half, 12, fill);
      return bowString(ctx, half, pull * 22);
    }
    case WeaponId.Crossbow:
      return crossbow(ctx, 1);
    case WeaponId.TripleCrossbow:
      return crossbow(ctx, 3);
  }
}

export const isBow = (weapon: number): boolean => WEAPONS[weapon]?.slot === "secondary";

/** Hotbar and card icon for a weapon, as a data URL. */
const iconCache = new Map<string, string>();
export function weaponIconUrl(weapon: number, skin = 0): string {
  const key = `${weapon}:${skin}`;
  let url = iconCache.get(key);
  if (url) return url;
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.translate(48, 48);
  if (weapon === WeaponId.Fists) {
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    fillStroke(ctx, "#bf8f54", 6);
  } else if (isBow(weapon)) {
    ctx.rotate(-Math.PI / 4);
    ctx.scale(1.15, 1.15);
    ctx.translate(-10, 0);
    drawWeapon(ctx, weapon, 0, skin);
  } else {
    ctx.rotate(-Math.PI / 4);
    const len = weapon === WeaponId.LargeSword || weapon === WeaponId.Katana ? 130 : 112;
    ctx.scale(110 / len, 110 / len);
    ctx.translate(-len / 2 + 16, 0);
    drawWeapon(ctx, weapon, 0, skin);
  }
  url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

/**
 * Class helmets (ClassTree.png), drawn over the body, facing +x. Cosmetic only:
 * the design doc keeps stat effects on moomoo's hats.
 */
export function drawHelmet(ctx: CanvasRenderingContext2D, cls: number, r: number): void {
  const knight = (crest: string) => {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.1, side * r * 0.7);
      ctx.quadraticCurveTo(r * 0.5, side * r * 1.35, r * 0.95, side * r * 1.15);
      ctx.quadraticCurveTo(r * 0.55, side * r * 0.95, r * 0.45, side * r * 0.6);
      ctx.closePath();
      fillStroke(ctx, "#ecebe6", 4);
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    fillStroke(ctx, STEEL_DARK, 5);
    ctx.beginPath();
    ctx.roundRect(-r * 0.85, -r * 0.16, r * 1.6, r * 0.32, r * 0.16);
    fillStroke(ctx, crest, 4);
  };
  switch (cls) {
    case ClassId.HeavyKnight:
      return knight("#5fa35a");
    case ClassId.Scout:
      return knight("#3cb4b4");
    case ClassId.Samurai:
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      fillStroke(ctx, BLACK, 5);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, -0.75, 0.75);
      ctx.lineWidth = r * 0.22;
      ctx.strokeStyle = "#c0392b";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.2, 0);
      ctx.lineTo(-r * 0.2, -r * 0.45);
      ctx.lineTo(-r * 0.05, 0);
      ctx.lineTo(-r * 0.2, r * 0.45);
      ctx.closePath();
      return fillStroke(ctx, GOLD, 3);
    case ClassId.Huntsman:
      ctx.beginPath();
      ctx.moveTo(-r * 1.15, 0);
      ctx.quadraticCurveTo(-r * 0.6, -r * 0.95, r * 0.35, -r * 0.88);
      ctx.quadraticCurveTo(r * 0.75, -r * 0.6, r * 0.6, 0);
      ctx.quadraticCurveTo(r * 0.75, r * 0.6, r * 0.35, r * 0.88);
      ctx.quadraticCurveTo(-r * 0.6, r * 0.95, -r * 1.15, 0);
      fillStroke(ctx, "#ecebe6", 5);
      ctx.beginPath();
      ctx.ellipse(r * 0.38, 0, r * 0.2, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fill();
      return;
  }
}

/** Arrows, bolts and turret shots, pointing along +x with the tip at the origin. */
export function drawProjectile(ctx: CanvasRenderingContext2D, kind: number): void {
  if (kind === ProjectileKind.TurretShot) {
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    return fillStroke(ctx, "#5a5d61", 4);
  }
  const bolt = kind === ProjectileKind.Bolt;
  const poison = kind === ProjectileKind.PoisonArrow;
  const len = bolt ? 34 : 46;
  rect(ctx, -len, -2.5, len - 8, 5, poison ? "#5c8f43" : WOOD, 2.5);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-12, -6);
  ctx.lineTo(-12, 6);
  ctx.closePath();
  fillStroke(ctx, poison ? "#8fd16a" : STEEL, 2.5);
  ctx.beginPath();
  ctx.moveTo(-len + 10, 0);
  ctx.lineTo(-len - 2, -7);
  ctx.lineTo(-len + 2, 0);
  ctx.lineTo(-len - 2, 7);
  ctx.closePath();
  fillStroke(ctx, bolt ? STEEL_DARK : "#e8e8e8", 2);
}
