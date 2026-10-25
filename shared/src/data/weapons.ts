// Weapon table from the design doc ("Weapons", starting stats). Only Fists is
// reachable until the class tree lands (milestone 7), but the whole table lives
// here so balancing has one home.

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
}

const melee = (name: string, damage: number, reloadMs: number, range: number, gather: number, toolTier: number, knockback = 20): WeaponDef =>
  ({ name, slot: "primary", damage, reloadMs, range, gather, toolTier, knockback });
const bow = (name: string, damage: number, reloadMs: number, range: number): WeaponDef =>
  ({ name, slot: "secondary", damage, reloadMs, range, gather: 0, toolTier: 0, knockback: 0 });

export const WEAPONS: readonly WeaponDef[] = [
  melee("Fists", 15, 250, 55, 1, 1, 15),
  melee("Sword", 35, 300, 80, 1, 2),
  melee("Large sword", 42, 300, 90, 1, 3),
  melee("Basic axe", 32, 400, 75, 2, 3),
  melee("Double axe", 42, 400, 80, 3, 4),
  melee("Short katana", 38, 280, 85, 1, 3),
  melee("Katana", 45, 280, 95, 1, 4),
  bow("Normal bow", 25, 600, 800),
  bow("Large bow", 35, 700, 1000),
  bow("Crossbow", 50, 1200, 1000),
  bow("Triple crossbow", 50, 1400, 1000),
  bow("Poisonous bow", 20, 300, 800),
];

/** Melee hits land inside this cone in front of the player (moomoo's gather angle). */
export const MELEE_ARC = Math.PI / 1.3;
