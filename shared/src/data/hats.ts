// Moomoo's hat shop as data (design doc: "Hats stay, helmets cosmetic"). Hats
// are bought with gold, kept until you leave the server (dying doesn't lose
// them), and worn one at a time. Names, prices and effects follow moomoo's
// store; the ones whose effect needs a system we don't have yet (bush
// disguise, invisibility, turret on your head) are left out for now.
//
// Each effect is an optional field, so a hat is just a row and a new effect is
// one field plus the line in the server that reads it. Delete a row to drop a
// hat; HatId is only an index into this table.

export interface HatDef {
  readonly name: string;
  readonly description: string;
  /** Gold. Wearing it costs nothing; buying it does, once. */
  readonly price: number;
  /** Walking speed. */
  readonly speedMult?: number;
  /** Damage you take from everything. */
  readonly damageTakenMult?: number;
  /** Your melee damage against players and animals. */
  readonly meleeDamageMult?: number;
  /** Your melee damage against buildings. */
  readonly buildingDamageMult?: number;
  /** Health per second; negative drains, but never below 1 health. */
  readonly regen?: number;
  /** Weapon reload time (moomoo's Samurai Armor swings faster). */
  readonly reloadMult?: number;
  /** No snow slowdown. */
  readonly coldImmune?: boolean;
  /** No river slowdown. */
  readonly waterImmune?: boolean;
  /** Poison and bleeding do nothing. */
  readonly poisonImmune?: boolean;
  /** Turrets ignore you. */
  readonly turretImmune?: boolean;
  /** Extra resources from every gathering hit. */
  readonly extraGather?: number;
  /** Bow ammo cost. */
  readonly ammoCostMult?: number;
  /** Arrow speed and range. */
  readonly arrowMult?: number;
  /** Part of the melee damage you take goes back to whoever hit you. */
  readonly reflect?: number;
  /** Part of the melee damage you deal to players heals you. */
  readonly lifesteal?: number;
  /** Your melee hits poison players. */
  readonly poison?: { readonly dps: number; readonly seconds: number };
  /** Gold per second, like a windmill on your head. */
  readonly goldPerSecond?: number;
  /** Take this share of a victim's gold when you kill them. */
  readonly stealGold?: number;
}

export const HatId = {
  None: 0,
  MooCap: 1,
  AppleCap: 2,
  MooHead: 3,
  PigHead: 4,
  Fez: 5,
  Pumpkin: 6,
  Bummle: 7,
  StrawHat: 8,
  WinterCap: 9,
  CowboyHat: 10,
  RangerHat: 11,
  ExplorerHat: 12,
  FlipperHat: 13,
  MarksmanCap: 14,
  SoldierHelmet: 15,
  AntiVenomGear: 16,
  MedicGear: 17,
  MinersHelmet: 18,
  MusketeerHat: 19,
  BullHelmet: 20,
  EmpHelmet: 21,
  BoosterHat: 22,
  PlagueMask: 23,
  WindmillHat: 24,
  SpikeGear: 25,
  SamuraiArmor: 26,
  DarkKnight: 27,
  TankGear: 28,
  ThiefGear: 29,
  Bloodthirster: 30,
} as const;
export type HatIdT = (typeof HatId)[keyof typeof HatId];

export const HATS: readonly HatDef[] = [
  { name: "No hat", description: "", price: 0 },
  // Free looks, as in moomoo.
  { name: "Moo Cap", description: "Coolest mooer around", price: 0 },
  { name: "Apple Cap", description: "Apple farms remembers", price: 0 },
  { name: "Moo Head", description: "No effect", price: 0 },
  { name: "Pig Head", description: "No effect", price: 0 },
  { name: "Fez", description: "No effect", price: 0 },
  { name: "Pumpkin", description: "Spooky", price: 50 },
  { name: "Bummle Hat", description: "No effect", price: 100 },
  { name: "Straw Hat", description: "No effect", price: 500 },
  // Hats with effects, cheapest first.
  { name: "Winter Cap", description: "No slowdown in the snow", price: 600, coldImmune: true },
  { name: "Cowboy Hat", description: "No effect", price: 1000 },
  { name: "Ranger Hat", description: "No effect", price: 2000 },
  { name: "Explorer Hat", description: "No effect", price: 2000 },
  { name: "Flipper Hat", description: "No slowdown in the river", price: 2500, waterImmune: true },
  { name: "Marksman Cap", description: "Arrows fly 30% faster and farther", price: 3000, arrowMult: 1.3 },
  { name: "Soldier Helmet", description: "Take 25% less damage, 6% slower", price: 4000, damageTakenMult: 0.75, speedMult: 0.94 },
  { name: "Anti Venom Gear", description: "Immune to poison and bleeding", price: 4000, poisonImmune: true },
  { name: "Medic Gear", description: "Heal 3 health per second", price: 5000, regen: 3 },
  { name: "Miners Helmet", description: "1 extra resource per hit", price: 5000, extraGather: 1 },
  { name: "Musketeer Hat", description: "Arrows cost half as much", price: 5000, ammoCostMult: 0.5 },
  { name: "Bull Helmet", description: "50% more melee damage; lose 5 health per second, 4% slower", price: 6000, meleeDamageMult: 1.5, regen: -5, speedMult: 0.96 },
  { name: "Emp Helmet", description: "Turrets ignore you, 30% slower", price: 6000, turretImmune: true, speedMult: 0.7 },
  { name: "Booster Hat", description: "16% faster", price: 6000, speedMult: 1.16 },
  { name: "Plague Mask", description: "Melee hits poison: 5 per second for 6 seconds", price: 10000, poison: { dps: 5, seconds: 6 } },
  { name: "Windmill Hat", description: "1.5 gold per second", price: 10000, goldPerSecond: 1.5 },
  { name: "Spike Gear", description: "Return 45% of melee damage to the attacker", price: 10000, reflect: 0.45 },
  { name: "Samurai Armor", description: "Swing 22% faster, 10% faster", price: 12000, reloadMult: 0.78, speedMult: 1.1 },
  { name: "Dark Knight", description: "Heal 40% of the melee damage you deal", price: 12000, lifesteal: 0.4 },
  { name: "Tank Gear", description: "3.3x damage to buildings, 70% slower", price: 15000, buildingDamageMult: 3.3, speedMult: 0.3 },
  { name: "Thief Gear", description: "Steal half of a victim's gold", price: 15000, stealGold: 0.5 },
  { name: "Bloodthirster", description: "20% more melee damage and heal 25% of it", price: 20000, meleeDamageMult: 1.2, lifesteal: 0.25 },
];
