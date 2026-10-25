// Animals from the design doc ("Animals"): one row per kind, like resources and
// items. Moomoo's cows, pigs, bulls and wolves keep their roles; the concept
// art adds chickens, rabbits and elk, and the doc adds lizards and scorpions.
// Removing a kind from the game is removing its row (or setting count to 0).

import { Biome } from "../biomes.ts";

export const AnimalKind = {
  Chicken: 0,
  Rabbit: 1,
  Pig: 2,
  Cow: 3,
  Lizard: 4,
  Elk: 5,
  Bull: 6,
  Wolf: 7,
  Scorpion: 8,
} as const;
export type AnimalKindT = (typeof AnimalKind)[keyof typeof AnimalKind];

/** How an animal reacts to players. */
export const Behavior = {
  /** Wanders; runs away for a while when hit. */
  Passive: 0,
  /** Wanders; runs from players who come close, and when hit. */
  Skittish: 1,
  /** Wanders; charges whoever hits it. */
  Neutral: 2,
  /** Charges any player it sees. */
  Hostile: 3,
} as const;

export interface AnimalDef {
  readonly name: string;
  readonly biome: number;
  readonly behavior: number;
  readonly hp: number;
  /** Body radius, for collisions and hits. */
  readonly radius: number;
  /** Units per second when wandering and when running or charging (players move at 300). */
  readonly walkSpeed: number;
  readonly runSpeed: number;
  /** Bite or ram damage and how often it can land. */
  readonly damage: number;
  readonly attackMs: number;
  /** Hostile animals notice players this close. */
  readonly aggroRange: number;
  readonly poisonDps?: number;
  readonly poisonSeconds?: number;
  /** Food given to whoever kills it, plus XP. */
  readonly food: number;
  readonly xp: number;
  /** How many live on the map; they respawn to keep this number. */
  readonly count: number;
  /** Spawns in groups of this many (wolf packs). */
  readonly pack?: readonly [number, number];
  /** Can be put on a lead with F (later: kept in pens). */
  readonly leadable: boolean;
}

const B = Behavior;
const G = Biome.Grassland, S = Biome.Snow, D = Biome.Desert;
const calm = { damage: 0, attackMs: 1000, aggroRange: 0 };

/** Indexed by AnimalKind. Numbers are starting values to tune in playtests. */
export const ANIMALS: readonly AnimalDef[] = [
  { name: "Chicken", biome: G, behavior: B.Skittish, hp: 60, radius: 26, walkSpeed: 110, runSpeed: 320, ...calm, food: 20, xp: 30, count: 30, leadable: true },
  { name: "Rabbit", biome: G, behavior: B.Skittish, hp: 50, radius: 24, walkSpeed: 140, runSpeed: 400, ...calm, food: 15, xp: 30, count: 25, leadable: false },
  { name: "Pig", biome: G, behavior: B.Passive, hp: 300, radius: 44, walkSpeed: 80, runSpeed: 240, ...calm, food: 50, xp: 80, count: 22, leadable: true },
  { name: "Cow", biome: G, behavior: B.Passive, hp: 400, radius: 50, walkSpeed: 70, runSpeed: 220, ...calm, food: 60, xp: 100, count: 22, leadable: true },
  { name: "Lizard", biome: D, behavior: B.Skittish, hp: 60, radius: 26, walkSpeed: 120, runSpeed: 380, ...calm, food: 20, xp: 30, count: 25, leadable: false },
  { name: "Elk", biome: S, behavior: B.Neutral, hp: 600, radius: 54, walkSpeed: 90, runSpeed: 330, damage: 20, attackMs: 900, aggroRange: 0, food: 120, xp: 200, count: 16, leadable: false },
  { name: "Bull", biome: G, behavior: B.Hostile, hp: 1000, radius: 58, walkSpeed: 90, runSpeed: 290, damage: 20, attackMs: 1000, aggroRange: 500, food: 100, xp: 300, count: 8, leadable: false },
  { name: "Wolf", biome: S, behavior: B.Hostile, hp: 250, radius: 40, walkSpeed: 110, runSpeed: 320, damage: 8, attackMs: 500, aggroRange: 600, food: 50, xp: 150, count: 24, pack: [2, 3], leadable: false },
  { name: "Scorpion", biome: D, behavior: B.Hostile, hp: 200, radius: 34, walkSpeed: 100, runSpeed: 300, damage: 10, attackMs: 800, aggroRange: 450, poisonDps: 3, poisonSeconds: 3, food: 40, xp: 120, count: 16, leadable: false },
];
