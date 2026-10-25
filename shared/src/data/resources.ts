// Game content as data: every gatherable node in the world is a row here, not a
// class. Balancing means editing numbers. Values follow the design doc's
// "Resources and gathering" section; rows marked moomoo copy moomoo.io.

/** What a player carries. The order is the order the Stats message sends them in. */
export const Material = {
  Wood: 0,
  Food: 1,
  Stone: 2,
  Gold: 3,
  Iron: 4,
  Coal: 5,
  Silver: 6,
  Sapphire: 7,
  Ruby: 8,
  Emerald: 9,
  Diamond: 10,
} as const;
export type MaterialId = (typeof Material)[keyof typeof Material];
export const MATERIAL_COUNT = 11;
export const MATERIAL_NAMES = [
  "Wood", "Food", "Stone", "Gold", "Iron", "Coal",
  "Silver", "Sapphire", "Ruby", "Emerald", "Diamond",
] as const;

/** Every kind of node in the world. Sent as one byte in snapshots. */
export const ResourceKind = {
  Tree: 0,
  PineTree: 1,
  Bush: 2,
  DesertBush: 3,
  Cactus: 4,
  Stone: 5,
  IronOre: 6,
  CoalOre: 7,
  GoldOre: 8,
  SilverOre: 9,
  SapphireOre: 10,
  RubyOre: 11,
  EmeraldOre: 12,
  DiamondOre: 13,
} as const;
export type ResourceKindId = (typeof ResourceKind)[keyof typeof ResourceKind];

export interface ResourceDef {
  readonly name: string;
  readonly gives: MaterialId;
  /** Resource tier from ResourceTree.png (1 to 5). */
  readonly tier: number;
  /** A weapon needs at least this tool tier to gather it (design doc, "Tool tiers"). */
  readonly toolTier: number;
  /** Collision radius as a fraction of the drawn radius. Trees and bushes are soft at the edges, rocks are solid. */
  readonly colliderScale: number;
  /** XP per unit gathered. */
  readonly xp: number;
  /** Damage dealt on touch, once per second (desert cacti, as in moomoo). */
  readonly touchDamage: number;
  /** Drawn radius range in world units; world generation picks a value in it. */
  readonly minSize: number;
  readonly maxSize: number;
}

const tree = { tier: 1, toolTier: 1, colliderScale: 0.6, xp: 4, touchDamage: 0, minSize: 70, maxSize: 85 };
const rock = { colliderScale: 0.95, touchDamage: 0, minSize: 52, maxSize: 58 };

export const RESOURCES: readonly ResourceDef[] = [
  { name: "Tree", gives: Material.Wood, ...tree },
  { name: "Pine tree", gives: Material.Wood, ...tree },
  { name: "Berry bush", gives: Material.Food, tier: 1, toolTier: 1, colliderScale: 0.6, xp: 4, touchDamage: 0, minSize: 50, maxSize: 56 },
  { name: "Dry bush", gives: Material.Wood, tier: 1, toolTier: 1, colliderScale: 0.6, xp: 4, touchDamage: 0, minSize: 50, maxSize: 56 },
  { name: "Cactus", gives: Material.Food, tier: 1, toolTier: 1, colliderScale: 0.7, xp: 4, touchDamage: 20, minSize: 48, maxSize: 55 },
  { name: "Stone", gives: Material.Stone, tier: 2, toolTier: 1, xp: 5, ...rock },
  { name: "Iron ore", gives: Material.Iron, tier: 3, toolTier: 2, xp: 8, ...rock },
  { name: "Coal ore", gives: Material.Coal, tier: 3, toolTier: 2, xp: 8, ...rock },
  { name: "Gold ore", gives: Material.Gold, tier: 3, toolTier: 2, xp: 8, ...rock },
  { name: "Silver ore", gives: Material.Silver, tier: 3, toolTier: 2, xp: 8, ...rock },
  { name: "Sapphire", gives: Material.Sapphire, tier: 4, toolTier: 3, xp: 14, ...rock },
  { name: "Ruby", gives: Material.Ruby, tier: 4, toolTier: 3, xp: 14, ...rock },
  { name: "Emerald", gives: Material.Emerald, tier: 5, toolTier: 4, xp: 22, ...rock },
  { name: "Diamond", gives: Material.Diamond, tier: 5, toolTier: 4, xp: 22, ...rock },
];
