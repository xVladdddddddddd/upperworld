// Animals from the design doc ("Animals"): one row per kind, like resources and
// items. Moomoo's cows, pigs, bulls and wolves keep their roles; the concept
// art adds chickens, rabbits and elk, and the doc adds lizards and scorpions.
// Removing a kind from the game is removing its row (or setting count to 0).

import { Biome } from "../biomes.ts";
import { Material, type MaterialId } from "./resources.ts";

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
  // The Sun Pit's bosses (data/arena.ts). count 0: they only spawn in the arena.
  Dunehorn: 9,
  Cackle: 10,
  SunUrn: 11,
  /** The Frost Hollow's boss. */
  Rimemaw: 12,
  /** The fallen star event (events.ts). */
  FallenStar: 13,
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
  /** Boss: walks up, aims, winds up, then dashes in a straight line (see `charge`). */
  Charger: 4,
  /** Never moves on its own; only knockback shifts it (the Sun Urn, like moomoo's Treasure). */
  Still: 5,
  /** Boss, like moomoo's MOOSTAFA: plods up, snaps round to aim, pauses, then lunges with a wide swipe (see `swing`). */
  Brute: 6,
} as const;

/** What a boss is doing, sent to clients so they can draw the tell (shaking before a charge, dust, dizzy stars). */
export const BossAction = { None: 0, Aim: 1, Windup: 2, Dash: 3, Recover: 4, Stunned: 5, Swing: 6, NovaWindup: 7 } as const;

/**
 * A Brute's attack, after moomoo's MOOSTAFA: it rapidly turns to aim, pauses,
 * then lunges forward and swipes everything in a wide arc in front of it,
 * buildings included. Sometimes it swings twice. Times are in milliseconds.
 */
export interface SwingDef {
  /** Starts an attack when its target is this close (edge to edge). */
  readonly range: number;
  readonly aimMs: number;
  /** The pause before the swipe: the tell. */
  readonly windupMs: number;
  /** The lunge carries it forward this long at this speed; the swipe lands as it ends. */
  readonly lungeMs: number;
  readonly lungeSpeed: number;
  /** The swipe reaches this far past its body, across this many radians in front of it. */
  readonly reach: number;
  readonly arc: number;
  readonly damage: number;
  readonly knockback: number;
  /** Damage to each building the swipe touches (spikes, walls, anything breakable). */
  readonly buildingDamage: number;
  /** Rest between attacks, and the chance it skips the rest and swings again at once. */
  readonly cooldownMs: number;
  readonly doubleChance: number;
  /**
   * Every `every` swings it rears up instead and slams: a ring of ice that
   * hurts and slows everyone within `radius`. Buildings are safe from it.
   */
  readonly nova?: {
    readonly every: number;
    readonly windupMs: number;
    readonly radius: number;
    readonly damage: number;
    readonly slowMult: number;
    readonly slowMs: number;
  };
}

/** A Charger's dash. Times are in milliseconds. */
export interface ChargeDef {
  /** Starts a charge when its target is this close (centre to centre). */
  readonly range: number;
  /** Turns quickly to face the target... */
  readonly aimMs: number;
  /** ...then stands still, locked on, so players can read the tell and sidestep... */
  readonly windupMs: number;
  /** ...then dashes this long at this speed. */
  readonly dashMs: number;
  readonly dashSpeed: number;
  /** Damage and push for each player the dash hits (once per player per dash). */
  readonly damage: number;
  readonly knockback: number;
  /** Damage to a building it rams. A building that survives, or any rock, tree or cactus, stops it. */
  readonly buildingDamage: number;
  /** Catches its breath after a dash that ran its course. */
  readonly recoverMs: number;
  /** Stunned this long after ramming something it couldn't break: the window to punish it. */
  readonly stunMs: number;
}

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
  /** Bosses: a name shown above it in capitals, like moomoo's MOOSTAFA. */
  readonly title?: string;
  /** Pit traps can't hold it. */
  readonly noTrap?: boolean;
  /** Runs off after this many hits within two seconds (moomoo's MOOFIE runs after 4). */
  readonly fleeAfterHits?: number;
  /** Materials the killing blow earns, on top of food and XP. */
  readonly loot?: readonly (readonly [MaterialId, number])[];
  readonly charge?: ChargeDef;
  readonly swing?: SwingDef;
  /**
   * Damage to a building it pushes against, once a second. Moomoo's bosses
   * break walls and spikes just by walking into them; spikes still hurt it back.
   */
  readonly buildingContactDamage?: number;
}

const B = Behavior;
const G = Biome.Grassland, S = Biome.Snow, D = Biome.Desert;
const calm = { damage: 0, attackMs: 1000, aggroRange: 0 };
const M = Material;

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
  // Bosses. Moomoo's arena had MOOSTAFA (18k hp) when its Bull had 1.8k; ours
  // keep that "about ten bulls" ratio against our 1k-hp Bull.
  {
    // MOOSTAFA's numbers where they fit: 40 per hit, about one swing a second, slow on its feet.
    name: "Dunehorn", title: "DUNEHORN", biome: D, behavior: B.Brute, hp: 10000, radius: 90, walkSpeed: 60, runSpeed: 120,
    damage: 20, attackMs: 1000, aggroRange: 700, food: 300, xp: 3000, count: 0, leadable: false, noTrap: true,
    loot: [[M.Gold, 4000], [M.Ruby, 8]], buildingContactDamage: 150,
    swing: {
      range: 130, aimMs: 250, windupMs: 400, lungeMs: 250, lungeSpeed: 650, reach: 150, arc: 2.1, damage: 40, knockback: 550,
      buildingDamage: 400, cooldownMs: 1000, doubleChance: 0.3,
    },
  },
  {
    // The charge Dunehorn used to have, toned down: weaker, slower, a longer tell and a longer stun.
    name: "Cackle", title: "CACKLE", biome: D, behavior: B.Charger, hp: 5000, radius: 60, walkSpeed: 90, runSpeed: 230,
    damage: 15, attackMs: 800, aggroRange: 650, food: 600, xp: 1500, count: 0, leadable: false, noTrap: true,
    loot: [[M.Gold, 1500], [M.Ruby, 2]], buildingContactDamage: 60,
    charge: {
      range: 450, aimMs: 400, windupMs: 800, dashMs: 550, dashSpeed: 850, damage: 25, knockback: 450,
      buildingDamage: 400, recoverMs: 1100, stunMs: 3000,
    },
  },
  {
    name: "Sun Urn", title: "SUN URN", biome: D, behavior: B.Still, hp: 12000, radius: 62, walkSpeed: 0, runSpeed: 0,
    ...calm, food: 0, xp: 800, count: 0, leadable: false, loot: [[M.Gold, 3000], [M.Ruby, 4]],
  },
  {
    // The Frost Hollow's white bear: slower paws than Dunehorn, but every third attack is a ring of ice.
    name: "Rimemaw", title: "RIMEMAW", biome: S, behavior: B.Brute, hp: 9000, radius: 86, walkSpeed: 70, runSpeed: 150,
    damage: 18, attackMs: 1000, aggroRange: 700, food: 400, xp: 3000, count: 0, leadable: false, noTrap: true,
    loot: [[M.Gold, 3500], [M.Sapphire, 30], [M.Emerald, 6]], buildingContactDamage: 120,
    swing: {
      range: 130, aimMs: 300, windupMs: 450, lungeMs: 250, lungeSpeed: 560, reach: 130, arc: 1.9, damage: 32, knockback: 480,
      buildingDamage: 320, cooldownMs: 1100, doubleChance: 0.15,
      nova: { every: 3, windupMs: 1100, radius: 380, damage: 22, slowMult: 0.45, slowMs: 2200 },
    },
  },
  {
    name: "Fallen star", title: "FALLEN STAR", biome: G, behavior: B.Still, hp: 2600, radius: 64, walkSpeed: 0, runSpeed: 0,
    ...calm, food: 0, xp: 900, count: 0, leadable: false, loot: [[M.Gold, 1200]],
  },
];
