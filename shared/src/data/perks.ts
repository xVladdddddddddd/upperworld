// Perks: the cards for ages where moomoo had nothing to offer. You see three
// and take one; most can be taken more than once. Each effect is an optional
// number, so a perk is just a row, like a hat (hats.ts): delete a row to drop
// it, or empty PERK_AGES to have no perks at all.

import { RULES } from "./rules.ts";

export interface PerkDef {
  readonly name: string;
  readonly description: string;
  /** How many times one player can take it. */
  readonly max: number;
  /** Only offered to players with a bow. */
  readonly needsBow?: boolean;

  // Added up over copies.
  readonly maxHp?: number;
  readonly gather?: number;
  // Multiplied over copies.
  readonly speedMult?: number;
  readonly xpMult?: number;
  readonly buildingHpMult?: number;
  readonly goldMult?: number;
  readonly damageTakenMult?: number;
  readonly regenMult?: number;
  readonly arrowMult?: number;
  readonly ammoMult?: number;
  readonly buildingDamageMult?: number;
  /** Damage to targets below 40% health. */
  readonly executeMult?: number;
  readonly foodMult?: number;
  readonly cooldownMult?: number;
  /** Damage to animals and bosses. */
  readonly beastMult?: number;
  /** Damage of your spikes and turrets. */
  readonly defenseMult?: number;
  /** No slowdown in snow, and rivers barely slow you. */
  readonly pathfinder?: boolean;
}

export const PerkId = {
  Tough: 0, Fleet: 1, Gatherer: 2, Scholar: 3, Mason: 4, Miller: 5, ThickSkin: 6, QuickRecovery: 7,
  Fletcher: 8, Wrecker: 9, Finisher: 10, Gourmet: 11, Adept: 12, BeastHunter: 13, Pathfinder: 14, Defender: 15,
} as const;

/** Indexed by PerkId. */
export const PERKS: readonly PerkDef[] = [
  { name: "Tough", description: "+12 max health", max: 3, maxHp: 12 },
  { name: "Fleet", description: "4% faster", max: 2, speedMult: 1.04 },
  { name: "Gatherer", description: "+1 resource per hit", max: 2, gather: 1 },
  { name: "Scholar", description: "15% more XP", max: 2, xpMult: 1.15 },
  { name: "Mason", description: "New buildings have 25% more health", max: 2, buildingHpMult: 1.25 },
  { name: "Miller", description: "Windmills give 25% more gold", max: 2, goldMult: 1.25 },
  { name: "Thick skin", description: "Take 6% less damage", max: 2, damageTakenMult: 0.94 },
  { name: "Quick recovery", description: "Heal twice as fast out of combat", max: 1, regenMult: 2 },
  { name: "Fletcher", description: "Arrows fly 15% further and cost 25% less", max: 2, needsBow: true, arrowMult: 1.15, ammoMult: 0.75 },
  { name: "Wrecker", description: "30% more damage to buildings", max: 2, buildingDamageMult: 1.3 },
  { name: "Finisher", description: "15% more damage to anyone below 40% health", max: 2, executeMult: 1.15 },
  { name: "Gourmet", description: "Food heals 25% more", max: 2, foodMult: 1.25 },
  { name: "Adept", description: "Ability ready 15% sooner", max: 2, cooldownMult: 0.85 },
  { name: "Beast hunter", description: "25% more damage to animals and bosses", max: 2, beastMult: 1.25 },
  { name: "Pathfinder", description: "Snow and rivers barely slow you", max: 1, pathfinder: true },
  { name: "Defender", description: "Your spikes and turrets hit 20% harder", max: 2, defenseMult: 1.2 },
];

/** Perk cards share the age-up card id space: items from 0, class cards from 64, perks from here. */
export const PERK_CARD_BASE = 128;
/** How many perks an age offers. */
export const PERK_CHOICES = 3;
/** Perks are also offered beside the off-weapon card, so skipping the second weapon is a real choice. */
export const PERK_AGES: readonly number[] = [
  6, 12, 13, 14, 15, 17, 18, 19, 20, 21, ...Array.from({ length: 18 }, (_, i) => 23 + i),
];

export const isPerkCard = (card: number): boolean => card >= PERK_CARD_BASE && card < PERK_CARD_BASE + PERKS.length;

/** All of a player's perks multiplied and added together. Recomputed when a perk is picked, not every tick. */
export interface PerkMods {
  maxHp: number; gather: number; speed: number; xp: number; buildingHp: number; gold: number; damageTaken: number;
  regen: number; arrow: number; ammo: number; buildingDamage: number; execute: number; food: number; cooldown: number;
  beast: number; defense: number; pathfinder: boolean;
}

export function perkMods(counts: readonly number[]): PerkMods {
  const m: PerkMods = {
    maxHp: 0, gather: 0, speed: 1, xp: 1, buildingHp: 1, gold: 1, damageTaken: 1, regen: 1, arrow: 1, ammo: 1,
    buildingDamage: 1, execute: 1, food: 1, cooldown: 1, beast: 1, defense: 1, pathfinder: false,
  };
  PERKS.forEach((p, i) => {
    for (let n = counts[i] ?? 0; n > 0; n--) {
      m.maxHp += p.maxHp ?? 0;
      m.gather += p.gather ?? 0;
      m.speed *= p.speedMult ?? 1;
      m.xp *= p.xpMult ?? 1;
      m.buildingHp *= p.buildingHpMult ?? 1;
      m.gold *= p.goldMult ?? 1;
      m.damageTaken *= p.damageTakenMult ?? 1;
      m.regen *= p.regenMult ?? 1;
      m.arrow *= p.arrowMult ?? 1;
      m.ammo *= p.ammoMult ?? 1;
      m.buildingDamage *= p.buildingDamageMult ?? 1;
      m.execute *= p.executeMult ?? 1;
      m.food *= p.foodMult ?? 1;
      m.cooldown *= p.cooldownMult ?? 1;
      m.beast *= p.beastMult ?? 1;
      m.defense *= p.defenseMult ?? 1;
      if (p.pathfinder) m.pathfinder = true;
    }
  });
  return m;
}

/**
 * The perks offered at `age`: three random ones the player can still take.
 * "Random" is a hash of the seed and the age, so asking again gives the same
 * three cards instead of a reroll.
 */
export function perkOffers(counts: readonly number[], age: number, seed: number, hasBow: boolean, n = PERK_CHOICES): number[] {
  const pool = PERKS.map((_, i) => i).filter((i) => (counts[i] ?? 0) < PERKS[i].max && (hasBow || !PERKS[i].needsBow)
    && (RULES.abilities || !PERKS[i].cooldownMult));
  const out: number[] = [];
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(age + 1, 0xc2b2ae35);
  while (out.length < n && pool.length > 0) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
    out.push(PERK_CARD_BASE + pool.splice((h >>> 0) % pool.length, 1)[0]);
  }
  return out;
}
