// Server-side entity types. Each kind gets a plain class whose constructor sets
// every field, in the same order, every time: V8 then treats all instances as
// one fixed "shape", much like a C++ struct, and property access stays fast.

import {
  BASE_MAX_XP, HeldItem, Material, MATERIAL_COUNT, PLAYER_MAX_HP, WeaponId,
  type HeldItemId, type ResourceKindId, type WeaponIdT,
} from "@upperworld/shared";

export class Resource {
  constructor(
    /** Network id; also the index into World.resources. */
    readonly id: number,
    readonly kind: ResourceKindId,
    readonly x: number,
    readonly y: number,
    /** Drawn radius. */
    readonly size: number,
    /** Collision radius. */
    readonly radius: number,
  ) {}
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
  held: HeldItemId = HeldItem.Weapon;
  /** Ticks until the weapon can swing again. */
  reloadTicks = 0;
  /** Snapshot flags for this tick (PlayerFlag bits); cleared every tick. */
  flags = 0;
  /** Tick of the last cactus sting, so touching one hurts once per second, not 20 times. */
  lastStingTick = -1000;
  /** Name of whoever hit this player last, for the death screen. */
  lastHitBy = "";

  // Progression
  age = 1;
  xp = 0;
  maxXp = BASE_MAX_XP;
  kills = 0;
  readonly materials = new Array<number>(MATERIAL_COUNT).fill(0);
  /** True when hp, xp or materials changed and a Stats message is owed. */
  statsDirty = true;

  constructor(
    readonly id: number,
    readonly name: string,
    readonly skin: number,
  ) {}

  /** Moomoo's leaderboard score is gold. */
  get score(): number {
    return this.materials[Material.Gold];
  }
}
