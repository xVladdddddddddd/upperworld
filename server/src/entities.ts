// Server-side entity types. Each kind gets a plain class whose constructor sets
// every field, in the same order, every time: V8 then treats all instances as
// one fixed "shape", much like a C++ struct, and property access stays fast.

import {
  BASE_MAX_XP, HELD_WEAPON, ITEMS, Material, MATERIAL_COUNT, PLAYER_MAX_HP, STARTING_ITEMS,
  STRUCTURE_KIND_BASE, WeaponId,
  type ItemDef, type ItemIdT, type ResourceKindId, type WeaponIdT,
} from "@upperworld/shared";

/**
 * Anything that never moves and lives in the static grid: resource nodes and
 * buildings. Both share one id space (u16) so a snapshot can name either.
 */
export interface StaticEntity {
  readonly id: number;
  /** Resource kind, or STRUCTURE_KIND_BASE + ItemId for a building. */
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  /** Drawn radius. */
  readonly size: number;
  /** Collision radius; 0 means players walk over it. */
  readonly radius: number;
  readonly angle: number;
  /** Player id of the builder; 0 for nature. */
  readonly ownerId: number;
}

export class Resource implements StaticEntity {
  readonly angle = 0;
  readonly ownerId = 0;

  constructor(
    /** Network id; also the index into World.resources. */
    readonly id: number,
    readonly kind: ResourceKindId,
    readonly x: number,
    readonly y: number,
    readonly size: number,
    readonly radius: number,
  ) {}
}

export class Structure implements StaticEntity {
  readonly kind: number;
  readonly def: ItemDef;
  readonly size: number;
  readonly radius: number;
  hp: number;
  /** A pit trap becomes visible to everyone once it has caught someone. */
  revealed = false;

  constructor(
    readonly id: number,
    readonly item: ItemIdT,
    readonly x: number,
    readonly y: number,
    readonly angle: number,
    readonly ownerId: number,
  ) {
    this.def = ITEMS[item];
    this.kind = STRUCTURE_KIND_BASE + item;
    this.size = this.def.scale ?? 40;
    this.radius = this.size * (this.def.colliderScale ?? 1);
    this.hp = this.def.hp ?? 0;
  }

  /** Mines and saplings cannot be broken, as in moomoo. */
  get breakable(): boolean {
    return this.hp > 0;
  }
}

export class Player {
  // Position and motion
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  angle = 0;

  // Latest input, copied from the connection at the start of each tick
  move = 0;
  attacking = false;
  autoAttack = false;

  // Combat
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  weapon: WeaponIdT = WeaponId.Fists;
  /** An ItemId, or HELD_WEAPON. */
  held: number = HELD_WEAPON;
  /** Ticks until the weapon can swing again. */
  reloadTicks = 0;
  /** Snapshot flags for this tick (PlayerFlag bits); cleared every tick. */
  flags = 0;
  /** Tick of the last cactus or spike hit, so touching one hurts in pulses, not 20 times a second. */
  lastStingTick = -1000;
  /** Name of whoever hit this player last, for the death screen. */
  lastHitBy = "";
  /** Damage over time (poison spikes): damage per second and ticks left. */
  poisonDps = 0;
  poisonTicks = 0;
  poisonBy = "";
  /** Healing over time (cheese). */
  regenPerSecond = 0;
  regenTicks = 0;
  /** The pit trap holding this player, or 0. */
  trappedBy = 0;

  // Progression
  age = 1;
  xp = 0;
  maxXp = BASE_MAX_XP;
  kills = 0;
  readonly materials = new Array<number>(MATERIAL_COUNT).fill(0);
  /** Hotbar items, at most one per item group. */
  readonly items: ItemIdT[] = [...STARTING_ITEMS];
  /** Age-ups not yet spent on a card, and the age whose cards come next. */
  upgradePoints = 0;
  upgradeAge = 2;
  /** True when hp, xp, materials or items changed and a Stats message is owed. */
  statsDirty = true;
  upgradesDirty = false;

  constructor(
    /** Stays the same for the whole connection, across deaths, so buildings keep their owner. */
    readonly id: number,
    readonly name: string,
    readonly skin: number,
  ) {}

  /** Moomoo's leaderboard score is gold. */
  get score(): number {
    return Math.floor(this.materials[Material.Gold]);
  }
}
