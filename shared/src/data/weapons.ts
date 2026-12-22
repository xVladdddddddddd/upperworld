// The design doc's weapons with moomoo's numbers. Like moomoo,
// a player holds a primary (melee, gathers) and, once the class tree gives
// one, a secondary (a bow, never gathers). Balancing means editing this table.

import { HELD_SECONDARY, HELD_WEAPON, ITEMS } from "./items.ts";
import { Material, type MaterialId } from "./resources.ts";
import { RULES } from "./rules.ts";

export const WeaponId = {
  Fists: 0,
  Sword: 1,
  LargeSword: 2,
  BasicAxe: 3,
  DoubleAxe: 4,
  ShortKatana: 5,
  Katana: 6,
  NormalBow: 7,
  LargeBow: 8,
  Crossbow: 9,
  TripleCrossbow: 10,
  PoisonousBow: 11,
} as const;
export type WeaponIdT = (typeof WeaponId)[keyof typeof WeaponId];

/** "No secondary yet", on the wire and on the server. */
export const NO_WEAPON = 255;

/** What a bow shoots. The client draws each kind differently. */
export const ProjectileKind = {
  Arrow: 0,
  Bolt: 1,
  PoisonArrow: 2,
  TurretShot: 3,
} as const;

export interface ProjectileDef {
  readonly kind: number;
  /** Units per second. Moomoo's arrow flies at 1.6 units per ms. */
  readonly speed: number;
  /** Arrows per shot, fanned out `spread` radians apart (the triple crossbow). */
  readonly count: number;
  readonly spread: number;
  readonly poisonDps?: number;
  readonly poisonSeconds?: number;
}

export interface WeaponDef {
  readonly name: string;
  readonly slot: "primary" | "secondary";
  readonly damage: number;
  /** Time between swings or shots. */
  readonly reloadMs: number;
  /**
   * Reach beyond the player's body for melee; flight distance for projectiles.
   * Moomoo counts from the player's centre, so its numbers are 35 higher.
   */
  readonly range: number;
  /** Units of material gathered per hit; 0 means it cannot gather (bows, as in moomoo). */
  readonly gather: number;
  /** Which resource tiers it can mine (see ResourceDef.toolTier). */
  readonly toolTier: number;
  /** Push given to a player it hits, in units per second; it fades within half a second. Moomoo's 0.3 per ms is 520 here. */
  readonly knockback: number;
  /** Damage multiplier against buildings. */
  readonly buildingMult: number;
  /** Walking speed while you hold it, as in moomoo: long blades and bows are heavy. */
  readonly speedMult: number;
  /** Each swing takes this much off your walking speed for a moment (RULES.swingSlow). */
  readonly hitSlow: number;
  /** Paid per shot (bows). */
  readonly cost: readonly { readonly material: MaterialId; readonly amount: number }[];
  readonly projectile?: ProjectileDef;
}

/** Moomoo's 0.3 units per ms of push, in our units and with our ticks: about 60 units back. */
const KNOCK = 520;

const melee = (
  name: string, damage: number, reloadMs: number, range: number, gather: number, toolTier: number, buildingMult: number, speedMult: number,
  extra: { knockback?: number; hitSlow?: number } = {},
): WeaponDef => ({ name, slot: "primary", damage, reloadMs, range, gather, toolTier, knockback: KNOCK, buildingMult, speedMult, hitSlow: 0.3, cost: [], ...extra });

const W = Material.Wood, I = Material.Iron;
const bow = (
  name: string, damage: number, reloadMs: number, range: number,
  wood: number, iron: number, speedMult: number, projectile: ProjectileDef,
): WeaponDef => ({
  name, slot: "secondary", damage, reloadMs, range, gather: 0, toolTier: 0, knockback: 0, buildingMult: 1, speedMult, hitSlow: 0,
  cost: iron > 0 ? [{ material: W, amount: wood }, { material: I, amount: iron }] : [{ material: W, amount: wood }],
  projectile,
});

const arrow: ProjectileDef = { kind: ProjectileKind.Arrow, speed: 1600, count: 1, spread: 0 };
const bolt: ProjectileDef = { kind: ProjectileKind.Bolt, speed: 2500, count: 1, spread: 0 };

/**
 * Damage, reload, reach and walking speed follow moomoo's weapon with the same
 * job (named on the right). Everybody has 100 health and food heals 20 or 40 at
 * once, so what counts is how many hits it takes: three from any blade, two
 * with the Bull Helmet. Swords and katanas win by reach, axes by breaking
 * buildings, the large sword by hitting first and pushing away.
 */
export const WEAPONS: readonly WeaponDef[] = [
  //    name           dmg  ms   reach gather tier  buildings walk
  melee("Fists", 25, 300, 40, 1, 1, 1, 1), // tool hammer
  melee("Sword", 35, 300, 75, 2, 2, 1, 0.85), // short sword
  melee("Large sword", 45, 650, 95, 2, 3, 1, 0.82, { knockback: 700 }), // polearm
  melee("Basic axe", 48, 400, 65, 3, 3, 1.6, 1), // hand axe, with some of the great hammer's work
  melee("Double axe", 49, 400, 65, 4, 4, 2, 1), // great axe, the same
  melee("Short katana", 35, 300, 77, 2, 3, 1, 0.85),
  melee("Katana", 40, 300, 80, 2, 4, 1, 0.8), // katana
  bow("Normal bow", 25, 600, 1000, 4, 0, 0.75, arrow), // hunting bow
  bow("Large bow", 32, 700, 1200, 5, 0, 0.7, { ...arrow, speed: 2000 }), // crossbow
  bow("Crossbow", 50, 1000, 1200, 5, 1, 0.6, bolt), // musket
  // Three bolts for the price of one, in a 12 degree fan. Our own; moomoo has a repeater here.
  bow("Triple crossbow", 25, 1100, 1000, 5, 1, 0.6, { ...bolt, count: 3, spread: (6 * Math.PI) / 180 }),
  bow("Poisonous bow", 20, 450, 1000, 4, 1, 0.75, { kind: ProjectileKind.PoisonArrow, speed: 1600, count: 1, spread: 0, poisonDps: 5, poisonSeconds: 4 }),
];

/** Moomoo is generous when you swing at a player: they count as this many times their size. */
export const PLAYER_HIT_SCALE = 1.8;

/** Walking speed for what is in your hands: a weapon's own, or RULES.carrySpeedMult for food and buildings. */
export function heldSpeed(held: number, primary: number, secondary: number): number {
  if (held === HELD_WEAPON) return WEAPONS[primary]?.speedMult ?? 1;
  if (held === HELD_SECONDARY) return WEAPONS[secondary]?.speedMult ?? 1;
  // Wall segments stay in your hand while you join a whole row of posts.
  return ITEMS[held]?.segment === undefined ? RULES.carrySpeedMult : 1;
}

/** Melee hits land inside this cone in front of the player (moomoo's gather angle). */
export const MELEE_ARC = Math.PI / 1.3;
