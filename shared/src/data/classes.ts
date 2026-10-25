// The class tree from the design doc ("Core loop and class progression"). Class
// picks are age-up cards just like building picks, so both live in one card id
// space: ids below CLASS_CARD_BASE are ItemIds, ids from it are rows of
// CLASS_CARDS. The age-up schedule then needs no special case for classes.

import { ITEMS } from "./items.ts";
import { WeaponId, type WeaponIdT } from "./weapons.ts";

export const ClassId = {
  None: 0,
  Melee: 1,
  Archer: 2,
  HeavyKnight: 3,
  Samurai: 4,
  Huntsman: 5,
  Scout: 6,
} as const;
export type ClassIdT = (typeof ClassId)[keyof typeof ClassId];

export interface ClassDef {
  readonly name: string;
  /** The tier-3 perks (proposed in the design doc). 1 = no change. */
  readonly maxHpMult: number;
  readonly speedMult: number;
  /** Divides reload time: 1.15 = 15% more attacks per second. */
  readonly attackSpeedMult: number;
  readonly rangeMult: number;
}

const plain = { maxHpMult: 1, speedMult: 1, attackSpeedMult: 1, rangeMult: 1 };

/** Indexed by ClassId. */
export const CLASSES: readonly ClassDef[] = [
  { name: "", ...plain },
  { name: "Melee", ...plain },
  { name: "Archer", ...plain },
  { name: "Heavy Knight", ...plain, maxHpMult: 1.2, speedMult: 0.9 },
  { name: "Samurai", ...plain, attackSpeedMult: 1.15 },
  { name: "Huntsman", ...plain, rangeMult: 1.25 },
  { name: "Scout", ...plain, speedMult: 1.1 },
];

export interface ClassCard {
  readonly name: string;
  readonly description: string;
  readonly age: number;
  /** Only offered to players of this class. */
  readonly requires: ClassIdT;
  /** Only offered to players already holding this secondary (triple crossbow). */
  readonly requiresSecondary?: WeaponIdT;
  /** What picking it gives you. */
  readonly becomes?: ClassIdT;
  readonly primary?: WeaponIdT;
  readonly secondary?: WeaponIdT;
}

export const CLASS_CARD_BASE = 64;

export const CLASS_CARDS: readonly ClassCard[] = [
  { name: "Melee", description: "Get a sword. Gathers well, fights up close", age: 3, requires: ClassId.None, becomes: ClassId.Melee, primary: WeaponId.Sword },
  { name: "Archer", description: "Get a bow. Fights from range, gathers with fists until age 6", age: 3, requires: ClassId.None, becomes: ClassId.Archer, secondary: WeaponId.NormalBow },

  { name: "Normal bow", description: "A bow as your second weapon", age: 6, requires: ClassId.Melee, secondary: WeaponId.NormalBow },
  { name: "Sword", description: "A sword: better damage, mines tier 3 ores", age: 6, requires: ClassId.Archer, primary: WeaponId.Sword },

  { name: "Heavy Knight", description: "Basic axe. +20% max health, -10% speed", age: 10, requires: ClassId.Melee, becomes: ClassId.HeavyKnight, primary: WeaponId.BasicAxe },
  { name: "Samurai", description: "Short katana. +15% attack speed", age: 10, requires: ClassId.Melee, becomes: ClassId.Samurai, primary: WeaponId.ShortKatana },
  { name: "Huntsman", description: "Large bow. +25% projectile range", age: 10, requires: ClassId.Archer, becomes: ClassId.Huntsman, secondary: WeaponId.LargeBow },
  { name: "Scout", description: "Large sword. +10% speed", age: 10, requires: ClassId.Archer, becomes: ClassId.Scout, primary: WeaponId.LargeSword },

  { name: "Double axe", description: "Hits harder and gathers 3 per hit", age: 16, requires: ClassId.HeavyKnight, primary: WeaponId.DoubleAxe },
  { name: "Katana", description: "The longest, fastest blade", age: 16, requires: ClassId.Samurai, primary: WeaponId.Katana },
  { name: "Crossbow", description: "Double damage bolts, slower to reload", age: 16, requires: ClassId.Huntsman, secondary: WeaponId.Crossbow },
  { name: "Poisonous bow", description: "Fast arrows that poison", age: 16, requires: ClassId.Scout, secondary: WeaponId.PoisonousBow },

  { name: "Triple crossbow", description: "Three bolts per shot", age: 22, requires: ClassId.Huntsman, requiresSecondary: WeaponId.Crossbow, secondary: WeaponId.TripleCrossbow },
];

export const isClassCard = (card: number): boolean => card >= CLASS_CARD_BASE;
export const classCard = (card: number): ClassCard | undefined => CLASS_CARDS[card - CLASS_CARD_BASE];

/** The last age with any card; after it, age-ups give no picks. */
export const LAST_CARD_AGE = Math.max(...ITEMS.filter((i) => !i.settlement).map((i) => i.age), ...CLASS_CARDS.map((c) => c.age));
