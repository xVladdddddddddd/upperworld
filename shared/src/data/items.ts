// Hotbar items: foods and moomoo's classic buildings. Each row is data, not a
// class. Numbers come from moomoo.io where we know them; the design doc keeps
// all of moomoo's buildings ("Kept from moomoo, unchanged and standalone").
//
// Unlocking works like moomoo: every age-up gives one pick among the items
// whose `age` is the next unclaimed age, and an item with `pre` replaces that
// earlier item in your hotbar (stone wall replaces wood wall). Ages 3, 6, 10,
// 16 and 22 hold no items, because the class tree (classes.ts) picks there, and
// from 12 on the other ages offer perks (perks.ts).
// Settlement rows (`settlement: true`) are never cards: they unlock by age alone.

import { Material, type MaterialId } from "./resources.ts";

export const ItemId = {
  Apple: 0,
  Cookie: 1,
  Cheese: 2,
  WoodWall: 3,
  StoneWall: 4,
  CastleWall: 5,
  Spikes: 6,
  GreaterSpikes: 7,
  PoisonSpikes: 8,
  SpinningSpikes: 9,
  Windmill: 10,
  FasterWindmill: 11,
  PowerMill: 12,
  Mine: 13,
  Sapling: 14,
  PitTrap: 15,
  BoostPad: 16,
  HealingPad: 17,
  Blocker: 18,
  Teleporter: 19,
  SpawnPad: 20,
  Turret: 21,
  Platform: 22,
  FarmPlot: 23,
  Anvil: 24,
  // Settlement add-on (settlement.ts). Unlocked by age, no cards.
  Post: 25,
  WoodWallSegment: 26,
  Door: 27,
  Fence: 28,
  Window: 29,
  StoneWallSegment: 30,
  IronWallSegment: 31,
  Bed: 32,
  Chest: 33,
  Workbench: 34,
  Furnace: 35,
  WeaponRack: 36,
  Rug: 37,
  Table: 38,
  Lamp: 39,
} as const;
export type ItemIdT = (typeof ItemId)[keyof typeof ItemId];

/** `held` values for the two weapon slots, since item ids start at 0. HELD_WEAPON is the primary. */
export const HELD_WEAPON = 255;
export const HELD_SECONDARY = 254;

/** Items in one group share a hotbar slot and a per-player building limit. */
export const ItemGroup = {
  Food: 0,
  Wall: 1,
  Spike: 2,
  Mill: 3,
  Mine: 4,
  Sapling: 5,
  Trap: 6,
  Booster: 7,
  HealPad: 8,
  Blocker: 9,
  Teleporter: 10,
  SpawnPad: 11,
  Turret: 12,
  Platform: 13,
  Farm: 14,
  Anvil: 15,
  Post: 16,
  Segment: 17,
  Bed: 18,
  Chest: 19,
  Workbench: 20,
  Furnace: 21,
  Rack: 22,
  Decor: 23,
} as const;

/** Moomoo's per-player limits for each building group. */
export const GROUP_LIMITS: readonly number[] = [0, 30, 15, 7, 1, 2, 6, 12, 4, 3, 2, 1, 2, 12, 6, 1, 30, 40, 1, 2, 1, 1, 1, 6];
export const GROUP_NAMES: readonly string[] = [
  "Food", "Wall", "Spike", "Windmill", "Mine", "Sapling", "Trap", "Boost pad",
  "Healing pad", "Blocker", "Teleporter", "Spawn pad", "Turret", "Platform", "Farm plot", "Anvil",
  "Post", "Segment", "Bed", "Chest", "Workbench", "Furnace", "Weapon rack", "Decoration",
];

export interface Cost { readonly material: MaterialId; readonly amount: number }

export interface ItemDef {
  readonly name: string;
  readonly description: string;
  readonly group: number;
  /** Age at which it is offered as a pick; 1 = you start with it. */
  readonly age: number;
  /** The item this one upgrades (must own it to be offered this). */
  readonly pre?: ItemIdT;
  readonly cost: readonly Cost[];

  // Foods
  readonly heal?: number;
  /** Extra healing over time: hp per second, for `regenSeconds`. */
  readonly regen?: number;
  readonly regenSeconds?: number;

  // Buildings
  /** Drawn radius. */
  readonly scale?: number;
  /** Collision radius as a fraction of scale; 0 = you walk over it (pads, traps). */
  readonly colliderScale?: number;
  /** Building health; 0 = cannot be broken (mine, sapling), as in moomoo. */
  readonly hp?: number;
  /** Arrows damage it (RULES.arrowsOnlyBreakWood). */
  readonly wooden?: boolean;
  /** Contact damage to enemies (spikes). */
  readonly damage?: number;
  /** Poison on contact: damage per second, for this many seconds. */
  readonly poisonDps?: number;
  readonly poisonSeconds?: number;
  /** Gold per second to the owner (windmills). */
  readonly pps?: number;
  /** Behaves like a resource node: hitting it gives this material (mine, sapling). */
  readonly gathers?: MaterialId;
  /** Enemies that step in are stuck until it breaks; hidden from enemies. */
  readonly trap?: boolean;
  /** Launch speed in the pad's direction, units per second (moomoo's 1.5 per ms); it fades out over about half a second. */
  readonly boost?: number;
  /** Health per second while standing on it. */
  readonly healPerSecond?: number;
  /** Enemies cannot build within this radius. */
  readonly blockRadius?: number;
  /** Stepping on it sends you to a random spot. */
  readonly teleport?: boolean;
  /** You respawn here instead of at a random spot. */
  readonly spawnPoint?: boolean;
  /**
   * Shoots the nearest enemy in range, over walls. Each shot burns `ammo` from
   * the owner's materials (coal, per the design doc); delete `ammo` to make
   * turrets free again, as in moomoo.
   */
  readonly turret?: { readonly range: number; readonly reloadMs: number; readonly damage: number; readonly ammo?: Cost };
  /** Crops: grow through `stages` growth steps, `stageSeconds` each; hit when ripe for food, then they regrow. */
  readonly farm?: { readonly stages: number; readonly stageSeconds: number; readonly food: number; readonly xp: number };
  /** Standing on it lets your arrows fly over buildings. */
  readonly platform?: boolean;
  /** Hitting your own forges your weapon's next ore skin (skins.ts); enemies just damage it. */
  readonly anvil?: boolean;
  /** Purely visual rotation speed in radians per second. */
  readonly spin?: number;

  // Settlement add-on (see settlement.ts). Classic buildings never need any of this.
  /** Unlocked automatically once you reach `age` (no card), and picked from the settlement bar (B). */
  readonly settlement?: boolean;
  /** Also offered only once you own one of these items (the stone segment needs a stone or castle wall). */
  readonly needs?: readonly ItemIdT[];
  /** A corner that segments join: posts, and moomoo's walls. */
  readonly node?: boolean;
  /** Joins two nodes (SegmentKind); `scale` is half its thickness. */
  readonly segment?: number;
  /** Placed only inside your closed (roofed) room, and works only while the room stays closed. */
  readonly furniture?: boolean;
  /** Must be built within reach of your working workbench. */
  readonly needsWorkbench?: boolean;
  /** Chest: `slots` slots, each holding up to `perSlot` of one material. Kept when you die. */
  readonly chest?: { readonly slots: number; readonly perSlot: number };
  /** Workbench: how far it reaches for `needsWorkbench` pieces. */
  readonly workbench?: number;
  /** Furnace: no snow slowdown within this radius, and food heals more. */
  readonly warmth?: number;
  /** Weapon rack: shows the owner's best weapon skin. */
  readonly rack?: boolean;
  /** May overlap this settlement piece of yours: spikes on walls, turrets on posts, traps in doorways (RULES.mounts). */
  readonly mounts?: "wall" | "post" | "door";
  /** Gives off light at night, this far. Looks only. */
  readonly light?: number;
}

const W = Material.Wood, F = Material.Food, S = Material.Stone, I = Material.Iron, C = Material.Coal;

/** What a segment is, which decides what it blocks (settlement.ts). */
export const SegmentKind = { Wall: 0, Door: 1, Fence: 2, Window: 3 } as const;
const c = (...pairs: [MaterialId, number][]): Cost[] => pairs.map(([material, amount]) => ({ material, amount }));

/** Indexed by ItemId. */
export const ITEMS: readonly ItemDef[] = [
  { name: "Apple", description: "Restores 20 health", group: ItemGroup.Food, age: 1, cost: c([F, 10]), heal: 20 },
  { name: "Cookie", description: "Restores 40 health", group: ItemGroup.Food, age: 2, pre: ItemId.Apple, cost: c([F, 15]), heal: 40 },
  { name: "Cheese", description: "Restores 30 health, then 10 per second for 5 seconds", group: ItemGroup.Food, age: 7, pre: ItemId.Cookie, cost: c([F, 25]), heal: 30, regen: 10, regenSeconds: 5 },

  { name: "Wood wall", description: "Blocks enemies", group: ItemGroup.Wall, age: 1, cost: c([W, 10]), scale: 50, colliderScale: 1, hp: 380, node: true, wooden: true },
  { name: "Stone wall", description: "Replaces your wood wall: more than twice the health", group: ItemGroup.Wall, age: 2, pre: ItemId.WoodWall, cost: c([S, 25]), scale: 50, colliderScale: 1, hp: 900, node: true },
  { name: "Castle wall", description: "Replaces your stone wall: the strongest", group: ItemGroup.Wall, age: 7, pre: ItemId.StoneWall, cost: c([S, 35]), scale: 52, colliderScale: 1, hp: 1500, node: true },

  { name: "Spikes", description: "20 damage to enemies that touch it, and throws them back", group: ItemGroup.Spike, age: 1, cost: c([W, 20], [S, 5]), scale: 49, colliderScale: 1, hp: 400, damage: 20, mounts: "wall" },
  { name: "Greater spikes", description: "Replaces your spikes: 35 damage", group: ItemGroup.Spike, age: 5, pre: ItemId.Spikes, cost: c([W, 30], [S, 10]), scale: 52, colliderScale: 1, hp: 500, damage: 35, mounts: "wall" },
  { name: "Poison spikes", description: "Replaces your spikes: 30 damage, then poison", group: ItemGroup.Spike, age: 9, pre: ItemId.GreaterSpikes, cost: c([W, 35], [S, 15]), scale: 52, colliderScale: 1, hp: 600, damage: 30, poisonDps: 5, poisonSeconds: 5, mounts: "wall" },
  { name: "Spinning spikes", description: "Replaces your spikes: 45 damage", group: ItemGroup.Spike, age: 9, pre: ItemId.GreaterSpikes, cost: c([W, 30], [S, 20]), scale: 52, colliderScale: 1, hp: 500, damage: 45, spin: 1.5, mounts: "wall" },

  { name: "Windmill", description: "Earns 1 gold per second", group: ItemGroup.Mill, age: 1, cost: c([W, 50], [S, 10]), scale: 45, colliderScale: 1, hp: 400, pps: 1, spin: 1.6 },
  { name: "Faster windmill", description: "Replaces your windmill: 1.5 gold per second", group: ItemGroup.Mill, age: 5, pre: ItemId.Windmill, cost: c([W, 60], [S, 20]), scale: 47, colliderScale: 1, hp: 500, pps: 1.5, spin: 2.5 },
  { name: "Power mill", description: "Replaces your windmill: 2 gold per second", group: ItemGroup.Mill, age: 8, pre: ItemId.FasterWindmill, cost: c([W, 100], [S, 50], [Material.Coal, 10]), scale: 47, colliderScale: 1, hp: 800, pps: 2, spin: 5 },

  { name: "Mine", description: "Gives stone when hit", group: ItemGroup.Mine, age: 5, cost: c([W, 20], [S, 100]), scale: 60, colliderScale: 1, hp: 0, gathers: S },
  { name: "Sapling", description: "Gives wood when hit", group: ItemGroup.Sapling, age: 5, cost: c([W, 150]), scale: 70, colliderScale: 0.5, hp: 0, gathers: W },

  { name: "Pit trap", description: "Holds enemies until it breaks; only your tribe sees it", group: ItemGroup.Trap, age: 4, cost: c([W, 30], [S, 30]), scale: 50, colliderScale: 0, hp: 500, trap: true, mounts: "door" },
  { name: "Boost pad", description: "Launches you forward", group: ItemGroup.Booster, age: 4, cost: c([W, 5], [S, 20]), scale: 45, colliderScale: 0, hp: 150, boost: 1500 },

  { name: "Healing pad", description: "Heals 15 health per second while you stand on it", group: ItemGroup.HealPad, age: 7, cost: c([W, 30], [F, 10]), scale: 45, colliderScale: 0, hp: 400, healPerSecond: 15 },
  { name: "Blocker", description: "Enemies cannot build near it", group: ItemGroup.Blocker, age: 7, cost: c([W, 30], [S, 25]), scale: 45, colliderScale: 0, hp: 400, blockRadius: 300 },
  { name: "Teleporter", description: "Teleports you to a random place", group: ItemGroup.Teleporter, age: 7, cost: c([W, 60], [S, 60]), scale: 45, colliderScale: 0, hp: 200, teleport: true },
  { name: "Spawn pad", description: "You respawn here", group: ItemGroup.SpawnPad, age: 9, cost: c([W, 100], [S, 100]), scale: 45, colliderScale: 0, hp: 400, spawnPoint: true },

  { name: "Turret", description: "Shoots nearby enemies; burns 1 coal per shot", group: ItemGroup.Turret, age: 7, cost: c([W, 200], [S, 150]), scale: 43, colliderScale: 1, hp: 800, mounts: "post", turret: { range: 700, reloadMs: 2200, damage: 25, ammo: { material: Material.Coal, amount: 1 } } },
  { name: "Platform", description: "Stand on it to shoot over walls", group: ItemGroup.Platform, age: 7, cost: c([W, 20]), scale: 43, colliderScale: 0, hp: 300, platform: true },
  { name: "Farm plot", description: "Grows 60 food every 2 minutes; hit it when ripe", group: ItemGroup.Farm, age: 5, cost: c([W, 40], [F, 20]), scale: 50, colliderScale: 0, hp: 0, farm: { stages: 3, stageSeconds: 40, food: 60, xp: 60 } },
  // Age 11 had no cards, and it has no "pre", so every player is offered it whatever they picked before.
  { name: "Anvil", description: "Hit it to forge your weapon: silver, sapphire, ruby, emerald, diamond", group: ItemGroup.Anvil, age: 11, cost: c([W, 50], [S, 100], [I, 10]), scale: 45, colliderScale: 1, hp: 600, anvil: true },

  // Settlement add-on, from the design doc's "Pieces" and "Furniture" tables.
  // Segments: `scale` is half the thickness of the beam between two nodes.
  { name: "Post", description: "A corner. Place two or more, then join them with walls", group: ItemGroup.Post, age: 4, settlement: true, cost: c([W, 10]), scale: 22, colliderScale: 1, hp: 400, node: true },
  { name: "Wood wall segment", description: "Click two posts to join them", group: ItemGroup.Segment, age: 4, settlement: true, cost: c([W, 25]), scale: 11, colliderScale: 1, hp: 500, segment: SegmentKind.Wall, wooden: true },
  { name: "Door", description: "Opens for you and your tribe only", group: ItemGroup.Segment, age: 4, settlement: true, cost: c([W, 30]), scale: 11, colliderScale: 1, hp: 400, segment: SegmentKind.Door, wooden: true },
  { name: "Fence", description: "Low: arrows fly over it. Fence loops are pens", group: ItemGroup.Segment, age: 4, settlement: true, cost: c([W, 15]), scale: 7, colliderScale: 1, hp: 250, segment: SegmentKind.Fence, wooden: true },
  { name: "Window", description: "Your arrows pass out; enemy arrows don't come in", group: ItemGroup.Segment, age: 6, settlement: true, cost: c([W, 20], [S, 10]), scale: 11, colliderScale: 1, hp: 400, segment: SegmentKind.Window, wooden: true },
  { name: "Stone wall segment", description: "Sturdier; needs the stone wall", group: ItemGroup.Segment, age: 7, settlement: true, needs: [ItemId.StoneWall, ItemId.CastleWall], cost: c([S, 35]), scale: 13, colliderScale: 1, hp: 900, segment: SegmentKind.Wall },
  { name: "Iron wall segment", description: "The strongest; build it near your workbench", group: ItemGroup.Segment, age: 10, settlement: true, needsWorkbench: true, cost: c([S, 30], [I, 10]), scale: 14, colliderScale: 1, hp: 1500, segment: SegmentKind.Wall },
  { name: "Bed", description: "Heals 10 health per second while you lie on it", group: ItemGroup.Bed, age: 4, settlement: true, furniture: true, cost: c([W, 50], [F, 20]), scale: 34, colliderScale: 0, hp: 300, healPerSecond: 10 },
  { name: "Chest", description: "F to open: store resources in its slots; keeps them when you die", group: ItemGroup.Chest, age: 5, settlement: true, furniture: true, cost: c([W, 60]), scale: 28, colliderScale: 1, hp: 400, chest: { slots: 6, perSlot: 300 } },
  { name: "Workbench", description: "Iron wall segments must be built near it", group: ItemGroup.Workbench, age: 8, settlement: true, furniture: true, cost: c([W, 80], [S, 40]), scale: 32, colliderScale: 1, hp: 500, workbench: 700 },
  { name: "Furnace", description: "Warms you nearby: no snow slowdown, food heals 20% more", group: ItemGroup.Furnace, age: 9, settlement: true, furniture: true, cost: c([S, 60], [C, 20]), scale: 30, colliderScale: 1, hp: 600, warmth: 350, light: 220 },
  { name: "Weapon rack", description: "Shows off your best weapon skin", group: ItemGroup.Rack, age: 11, settlement: true, furniture: true, cost: c([W, 40], [I, 10]), scale: 30, colliderScale: 1, hp: 300, rack: true },
  { name: "Rug", description: "Decoration", group: ItemGroup.Decor, age: 4, settlement: true, furniture: true, cost: c([W, 10]), scale: 36, colliderScale: 0, hp: 100 },
  { name: "Table", description: "Decoration", group: ItemGroup.Decor, age: 4, settlement: true, furniture: true, cost: c([W, 20]), scale: 26, colliderScale: 1, hp: 150 },
  { name: "Lamp", description: "Lights the room at night", group: ItemGroup.Decor, age: 4, settlement: true, furniture: true, light: 260, cost: c([W, 15]), scale: 14, colliderScale: 1, hp: 100 },
];

/** What every new player starts with (moomoo's age 1 kit). */
export const STARTING_ITEMS: readonly ItemIdT[] = [ItemId.Apple, ItemId.WoodWall, ItemId.Spikes, ItemId.Windmill];

/** Building kinds share the static "kind" byte with resources; they start here. */
export const STRUCTURE_KIND_BASE = 64;

export function isStructureKind(kind: number): boolean {
  return kind >= STRUCTURE_KIND_BASE;
}

export function isBuilding(item: ItemDef): boolean {
  return item.scale !== undefined;
}

