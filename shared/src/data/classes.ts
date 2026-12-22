// The class tree from the design doc ("Core loop and class progression"). Class
// picks are age-up cards just like building picks, so both live in one card id
// space: ids below CLASS_CARD_BASE are ItemIds, ids from it are rows of
// CLASS_CARDS. The age-up schedule then needs no special case for classes.
// Perks (perks.ts) take the ids from 128 up.

import { AbilityId, type AbilityIdT } from "./abilities.ts";
import { RULES } from "./rules.ts";
import { ITEMS } from "./items.ts";
import { PERK_AGES } from "./perks.ts";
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
  /** How far hits and spikes push you: 0.5 = half as far. */
  readonly pushedMult: number;
  /** The skill on R (abilities.ts). */
  readonly ability: AbilityIdT;
}

const plain = { maxHpMult: 1, speedMult: 1, attackSpeedMult: 1, rangeMult: 1, pushedMult: 1, ability: AbilityId.None };

/** Indexed by ClassId. */
export const CLASSES: readonly ClassDef[] = [
  { name: "", ...plain },
  { name: "Melee", ...plain, ability: AbilityId.Lunge },
  { name: "Archer", ...plain, ability: AbilityId.Roll },
  { name: "Heavy Knight", ...plain, maxHpMult: 1.3, speedMult: 0.95, pushedMult: 0.4, ability: AbilityId.GroundSlam },
  { name: "Samurai", ...plain, attackSpeedMult: 1.15, ability: AbilityId.DashStrike },
  { name: "Huntsman", ...plain, rangeMult: 1.25, ability: AbilityId.Volley },
  { name: "Scout", ...plain, speedMult: 1.1, ability: AbilityId.Smoke },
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

/** The part of a card's text about its ability, while there are abilities. */
const onR = (what: string) => (RULES.abilities ? `. R: ${what}` : "");

export const CLASS_CARDS: readonly ClassCard[] = [
  { name: "Melee", description: "A sword: gathers twice as fast and fights up close" + onR("lunge"), age: 3, requires: ClassId.None, becomes: ClassId.Melee, primary: WeaponId.Sword },
  { name: "Archer", description: "A bow: fights from range, gathers with fists until age 6" + onR("roll"), age: 3, requires: ClassId.None, becomes: ClassId.Archer, secondary: WeaponId.NormalBow },

  { name: "Normal bow", description: "A bow as your second weapon", age: 6, requires: ClassId.Melee, secondary: WeaponId.NormalBow },
  { name: "Sword", description: "A sword: better damage, mines tier 3 ores", age: 6, requires: ClassId.Archer, primary: WeaponId.Sword },

  { name: "Heavy Knight", description: "An axe that breaks bases. +30% health, hard to push, 5% slower" + onR("ground slam"), age: 10, requires: ClassId.Melee, becomes: ClassId.HeavyKnight, primary: WeaponId.BasicAxe },
  { name: "Samurai", description: "A short katana. 15% faster attacks" + onR("dash strike"), age: 10, requires: ClassId.Melee, becomes: ClassId.Samurai, primary: WeaponId.ShortKatana },
  { name: "Huntsman", description: "A large bow. +25% range" + onR("volley of arrows"), age: 10, requires: ClassId.Archer, becomes: ClassId.Huntsman, secondary: WeaponId.LargeBow },
  { name: "Scout", description: "A large sword: slow, but reaches furthest and pushes away. 10% faster" + onR("smoke"), age: 10, requires: ClassId.Archer, becomes: ClassId.Scout, primary: WeaponId.LargeSword },

  { name: "Double axe", description: "Gathers 4 per hit and tears buildings down", age: 16, requires: ClassId.HeavyKnight, primary: WeaponId.DoubleAxe },
  { name: "Katana", description: "Longer, sharper, heavier: three hits from further away", age: 16, requires: ClassId.Samurai, primary: WeaponId.Katana },
  { name: "Crossbow", description: "Two bolts bring anyone down, but it is slow to reload", age: 16, requires: ClassId.Huntsman, secondary: WeaponId.Crossbow },
  { name: "Poisonous bow", description: "Arrows that poison", age: 16, requires: ClassId.Scout, secondary: WeaponId.PoisonousBow },

  { name: "Triple crossbow", description: "Three bolts per shot", age: 22, requires: ClassId.Huntsman, requiresSecondary: WeaponId.Crossbow, secondary: WeaponId.TripleCrossbow },
];

export const isClassCard = (card: number): boolean => card >= CLASS_CARD_BASE && card < CLASS_CARD_BASE + CLASS_CARDS.length;
export const classCard = (card: number): ClassCard | undefined => CLASS_CARDS[card - CLASS_CARD_BASE];

/** The last age with any card; after it, age-ups give no picks. */
export const LAST_CARD_AGE = Math.max(
  ...ITEMS.filter((i) => !i.settlement).map((i) => i.age), ...CLASS_CARDS.map((c) => c.age), ...PERK_AGES,
);
