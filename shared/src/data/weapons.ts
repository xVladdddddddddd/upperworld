// Weapon table from the design doc ("Weapons", starting stats). Like moomoo,
// a player holds a primary (melee, gathers) and, once the class tree gives
// one, a secondary (a bow, never gathers). Balancing means editing this table.

import { Material, type MaterialId } from "./resources.ts";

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
  /** Reach beyond the player's body for melee; flight distance for projectiles. */
  readonly range: number;
  /** Units of material gathered per hit; 0 means it cannot gather (bows, as in moomoo). */
  readonly gather: number;
  /** Which resource tiers it can mine (see ResourceDef.toolTier). */
  readonly toolTier: number;
  /** Knockback applied to players it hits, in world units. */
  readonly knockback: number;
  /** Damage against buildings, as a multiple: axes break bases, blades don't. */
  readonly buildingMult: number;
  /** Walking speed while it reloads: drawing a bow slows you down. */
  readonly reloadMoveMult: number;
  /** Paid per shot (bows). */
  readonly cost: readonly { readonly material: MaterialId; readonly amount: number }[];
  readonly projectile?: ProjectileDef;
}

const melee = (
  name: string, damage: number, reloadMs: number, range: number, gather: number, toolTier: number, buildingMult: number, knockback = 20,
): WeaponDef => ({ name, slot: "primary", damage, reloadMs, range, gather, toolTier, knockback, buildingMult, reloadMoveMult: 1, cost: [] });

const W = Material.Wood, I = Material.Iron;
const bow = (
  name: string, damage: number, reloadMs: number, range: number,
  wood: number, iron: number, projectile: ProjectileDef,
): WeaponDef => ({
  name, slot: "secondary", damage, reloadMs, range, gather: 0, toolTier: 0, knockback: 0, buildingMult: 0.6, reloadMoveMult: 0.8,
  cost: iron > 0 ? [{ material: W, amount: wood }, { material: I, amount: iron }] : [{ material: W, amount: wood }],
  projectile,
});

const arrow: ProjectileDef = { kind: ProjectileKind.Arrow, speed: 1600, count: 1, spread: 0 };
const bolt: ProjectileDef = { kind: ProjectileKind.Bolt, speed: 2500, count: 1, spread: 0 };

export const WEAPONS: readonly WeaponDef[] = [
  //    name           dmg  ms   reach gather tier  vs buildings
  melee("Fists", 15, 250, 55, 1, 1, 0.5, 15),
  melee("Sword", 35, 300, 80, 2, 2, 0.7),
  melee("Large sword", 42, 320, 92, 2, 3, 0.7, 26),
  melee("Basic axe", 32, 400, 75, 3, 3, 1.6),
  melee("Double axe", 38, 400, 80, 4, 4, 2.1, 26),
  melee("Short katana", 38, 280, 85, 2, 3, 0.6),
  melee("Katana", 40, 280, 95, 2, 4, 0.6),
  bow("Normal bow", 22, 600, 800, 4, 0, arrow),
  bow("Large bow", 35, 700, 1000, 5, 0, { ...arrow, speed: 1800 }),
  bow("Crossbow", 46, 1200, 1000, 5, 1, bolt),
  // Three bolts for the price of one, in a 20 degree fan.
  bow("Triple crossbow", 30, 1300, 1000, 5, 1, { ...bolt, count: 3, spread: (10 * Math.PI) / 180 }),
  bow("Poisonous bow", 20, 300, 800, 4, 1, { kind: ProjectileKind.PoisonArrow, speed: 1600, count: 1, spread: 0, poisonDps: 4, poisonSeconds: 4 }),
];

/** Melee hits land inside this cone in front of the player (moomoo's gather angle). */
export const MELEE_ARC = Math.PI / 1.3;
