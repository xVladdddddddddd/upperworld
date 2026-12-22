// Server-side entity types. Each kind gets a plain class whose constructor sets
// every field, in the same order, every time: V8 then treats all instances as
// one fixed "shape", much like a C++ struct, and property access stays fast.

import {
  BossAction, ClassId, GEM_SCORE, HELD_SECONDARY, HELD_WEAPON, ITEMS, Material, MATERIAL_COUNT, NO_WEAPON,
  PERKS, PLAYER_MAX_HP, STARTING_ITEMS, STRUCTURE_KIND_BASE, UNBREAKABLE, WEAPONS, WeaponId, perkMods, xpForAge, type PerkMods,
  closestOnSegment, type AnimalKindT, type ChestSlot, type ClassIdT, type ItemDef, type ItemIdT, type ResourceKindId, type WeaponIdT,
} from "@upperworld/shared";
import { emptySlots } from "./chest.ts";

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
  /** Small changing state sent to clients (a farm plot's growth stage). */
  readonly state: number;
  /** Health for the client's bar, 0 to 100, or UNBREAKABLE. */
  readonly hpPercent: number;
}

/**
 * The point of a static thing's solid shape nearest to (x, y): its centre, or
 * for a segment the nearest point on the line between its ends. Collisions
 * then treat that point as a circle of `radius`, so one rule covers both
 * shapes. Writes into ANCHOR to avoid allocating in the hot loops.
 */
export const ANCHOR = { x: 0, y: 0 };
export function anchor(s: StaticEntity, x: number, y: number): typeof ANCHOR {
  const seg = s instanceof Structure ? s.seg : null;
  if (seg) closestOnSegment(seg.ax, seg.ay, seg.bx, seg.by, x, y, ANCHOR);
  else {
    ANCHOR.x = s.x;
    ANCHOR.y = s.y;
  }
  return ANCHOR;
}

export class Resource implements StaticEntity {
  readonly angle = 0;
  readonly ownerId = 0;
  readonly state = 0;
  readonly hpPercent = UNBREAKABLE;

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

/** A settlement segment's two ends: the nodes it joins and their positions. */
export interface SegmentEnds {
  readonly a: number;
  readonly b: number;
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
}

export class Structure implements StaticEntity {
  readonly kind: number;
  readonly def: ItemDef;
  /** Drawn radius; for a segment, half its length (centre to each node). */
  readonly size: number;
  /** Collision radius; for a segment, half its thickness around the line between its ends. */
  readonly radius: number;
  /** Set for settlement segments; their shape is a thick line, not a circle. */
  readonly seg: SegmentEnds | null;
  /** Furniture: the closed room it stands in (0 = none, so it does nothing). */
  roomId = 0;
  /** The last player who damaged it (a broken chest pays them). */
  lastHitBy = 0;
  /** Chests: what each slot holds. */
  readonly slots: ChestSlot[] | null;
  hp: number;
  maxHp: number;
  /** A pit trap becomes visible to everyone once it has caught someone. */
  revealed = false;
  /** Ticks until a turret can fire again. */
  reloadTicks = 0;
  /** Farm plots: growth stage (0 = just planted) and ticks spent in it. */
  state = 0;
  growTicks = 0;

  constructor(
    readonly id: number,
    readonly item: ItemIdT,
    readonly x: number,
    readonly y: number,
    readonly angle: number,
    readonly ownerId: number,
    seg: SegmentEnds | null = null,
    /** The Mason perk's extra health. */
    hpMult = 1,
  ) {
    this.def = ITEMS[item];
    this.kind = STRUCTURE_KIND_BASE + item;
    this.seg = seg;
    if (seg) {
      this.size = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay) / 2;
      this.radius = this.def.scale!;
    } else {
      this.size = this.def.scale ?? 40;
      this.radius = this.size * (this.def.colliderScale ?? 1);
    }
    this.hp = this.maxHp = (this.def.hp ?? 0) * hpMult;
    this.slots = this.def.chest ? emptySlots(this.def) : null;
  }

  /** Radius of the circle that holds the whole shape, for the spatial grid. */
  get gridRadius(): number {
    return this.seg ? this.size + this.radius : this.size;
  }

  get hpPercent(): number {
    if (this.maxHp <= 0 || this.hp === Infinity) return UNBREAKABLE;
    return Math.max(0, Math.min(100, Math.ceil((this.hp / this.maxHp) * 100)));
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
  /** Static id of the chest this player has open, or -1. */
  openChest = -1;
  /** A boost pad's launch: velocity on top of walking that fades by BOOST_DECAY each tick. */
  boostX = 0;
  boostY = 0;
  angle = 0;

  // Latest input, copied from the connection at the start of each tick
  move = 0;
  attacking = false;
  autoAttack = false;
  /**
   * The click that placed a building or ate food is spent: the weapon does not
   * swing again until the button is released (otherwise holding the click a
   * moment too long swings right after placing).
   */
  clickSpent = false;

  // Combat
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  primary: WeaponIdT = WeaponId.Fists;
  /** A bow from the class tree, or NO_WEAPON. */
  secondary: number = NO_WEAPON;
  cls: ClassIdT = ClassId.None;
  /** An ItemId, HELD_WEAPON (the primary) or HELD_SECONDARY. */
  held: number = HELD_WEAPON;
  /** Ticks until each weapon can be used again; moomoo reloads them separately. */
  reloadPrimary = 0;
  reloadSecondary = 0;
  /** Last tick this player stood on a platform; their arrows then fly over buildings. */
  platformTick = -1;
  /** Animal on this player's lead (F), or 0. */
  leading = 0;
  /** Snapshot flags for this tick (PlayerFlag bits); cleared every tick. */
  flags = 0;
  /** Tick of the last cactus or spike hit, so touching one hurts in pulses, not 20 times a second. */
  lastStingTick = -1000;
  /** Name of whoever hit this player last, for the death screen. */
  lastHitBy = "";
  /** Damage over time (poison spikes): damage per second and ticks left. */
  /** HatId worn (moomoo's hat shop); its effects are read from HATS. */
  hat = 0;
  poisonDps = 0;
  poisonTicks = 0;
  poisonBy = "";
  /** Healing over time (cheese). */
  regenPerSecond = 0;
  regenTicks = 0;
  /** The pit trap holding this player, or 0. */
  trappedBy = 0;
  /** Who hurt this player last (player id, 0 for none) and when (tick); NPCs use it to hit back. */
  lastAttackerId = 0;
  lastAttackedTick = -100000;
  /** Can't be hurt until this tick (spawn protection). */
  protectedUntil = 0;
  /** Last tick anything hurt this player; health comes back a while after. */
  lastHurtTick = -100000;
  /** Everyone who hurt this player lately (id -> tick), to pay assists. */
  readonly attackers = new Map<number, number>();
  /** Everyone this player killed (id -> tick): the same victim again pays less. */
  readonly victims = new Map<number, number>();
  /** Kills since the last death. */
  streak = 0;
  spawnTick = 0;

  // Class ability (abilities.ts on the server)
  /** Tick it can be used again, and whether R was already down last tick. */
  abilityReady = 0;
  abilityHeld = false;
  abilityDirty = true;
  /** A damaging dash: ticks left, damage, and who it already hit. */
  dashTicks = 0;
  dashDamage = 0;
  readonly dashHits: number[] = [];
  /** In smoke until this tick; the next hit within it is multiplied by ambush. */
  smokeUntil = 0;
  ambush = 1;
  /** Slowed (ground slam, ice ring) to slowMult of the speed until this tick. */
  slowUntil = 0;
  /** 1 = full walking speed; each swing takes some off, and it comes back (RULES.swingSlow). */
  pace = 1;
  slowMult = 1;
  /** Ticks spent standing still without attacking (Bush and Assassin Gear). */
  stillTicks = 0;
  /** Others only see this player within this distance; 0 = always. */
  seenWithin = 0;
  /** Ticks until the turret on the hat shoots again. */
  hatReload = 0;

  /** Driven by a map's NPC script rather than a person (kept off the leaderboard). */
  npc = false;

  // Progression
  age = 1;
  xp = 0;
  maxXp = xpForAge(1);
  /** All XP of this life, for the double XP after death. */
  totalXp = 0;
  /** Bonus XP still waiting from the last life (RULES.rested). */
  rested = 0;
  kills = 0;
  /** What this player earned this life: gold, gems at their value, kills. The leaderboard number. */
  score = 0;
  /** Copies of each perk, by PerkId, and their combined effect. */
  readonly perks = new Array<number>(PERKS.length).fill(0);
  mods: PerkMods = perkMods([]);
  /** Decides which perks each age offers. */
  perkSeed = 0;
  readonly materials = new Array<number>(MATERIAL_COUNT).fill(0);
  /** Hotbar items, at most one per item group. */
  readonly items: ItemIdT[] = [...STARTING_ITEMS];
  /** Ore skin (WeaponSkin) forged at the anvil on each weapon, by WeaponId; a new weapon starts plain. */
  readonly skins = new Array<number>(WEAPONS.length).fill(0);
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

  /** The weapon in hand, as snapshots send it. */
  get weapon(): number {
    return this.held === HELD_SECONDARY ? this.secondary : this.primary;
  }

  /** Skin of the weapon in hand, as drawn. */
  get weaponSkin(): number {
    return this.skins[this.weapon] ?? 0;
  }

  /** Materials earned (not merely moved, like out of a chest): gold and gems count toward the score. */
  earn(material: number, amount: number): void {
    this.materials[material] += amount;
    this.score += amount * (material === Material.Gold ? 1 : GEM_SCORE[material] ?? 0);
    this.statsDirty = true;
  }
}

/**
 * An arrow, bolt or turret shot. It flies straight, so the client is told once
 * where and when it was fired and moves it itself; the server only says when
 * it stops.
 */
export class Projectile {
  traveled = 0;
  /** Connections that were told about it, so they also hear when it stops. */
  readonly seenBy: number[] = [];

  constructor(
    readonly id: number,
    readonly kind: number,
    public x: number,
    public y: number,
    readonly angle: number,
    /** Units per second. */
    readonly speed: number,
    readonly range: number,
    readonly damage: number,
    /** Player who fired it, or who owns the turret. */
    readonly ownerId: number,
    readonly ownerName: string,
    /** Flies over buildings: turret shots, and arrows fired from a platform. */
    readonly high: boolean,
    readonly poisonDps: number,
    readonly poisonSeconds: number,
  ) {}
}

/** What an animal is doing; see animals.ts. */
export const AnimalState = { Wander: 0, Flee: 1, Chase: 2, ReturnHome: 3 } as const;

/** A moving creature. Like Player, every field is set in the same order so V8 keeps one shape. */
export class Animal {
  vx = 0;
  vy = 0;
  angle: number;
  hp: number;
  state: number = AnimalState.Wander;
  /** Ticks left in the current state (wander leg, flee, neutral chase). */
  timer = 0;
  /** Walking during a wander leg, or standing still. */
  moving = false;
  /** Player being chased, or the one that scared it. */
  targetId = 0;
  fleeX = 0;
  fleeY = 0;
  attackTicks = 0;
  lastStingTick = -1000;
  /** Player leading it on a rope (F), or 0. */
  leaderId = 0;
  /** The pit trap holding it, or 0. */
  trappedBy = 0;
  /** Bosses: where it spawned and how far it will chase from there (0 = no leash). */
  homeX = 0;
  homeY = 0;
  leash = 0;
  /** Its row in ARENA_SPAWNS (world.ts), or -1 for an ordinary animal. */
  arenaSlot = -1;
  /** A Charger's attack step (BossAction), ticks left in it, and the locked dash direction. */
  action: number = BossAction.None;
  actionTicks = 0;
  chargeAngle = 0;
  /** Players this dash already hit. */
  readonly dashHits: number[] = [];
  /** Last tick it damaged a building just by pushing against it (buildingContactDamage). */
  lastRamTick = -1000;
  /** The last tick a player was near enough to keep it awake (World's ANIMAL_SLEEP_RANGE). */
  awakeTick = -1;
  /** Last tick it hit someone or was hit; predators give up a chase that goes nowhere. */
  lastFightTick = 0;
  /** Not looking for prey until this tick. */
  calmUntil = 0;
  /** Bosses: damage done by each player, to share the loot. */
  readonly damageBy = new Map<number, number>();
  /** Brutes: swings since the last ice ring. */
  swings = 0;
  /** Hits taken recently, for fleeAfterHits, and the tick the count started. */
  recentHits = 0;
  recentHitsTick = 0;

  constructor(
    readonly id: number,
    readonly kind: AnimalKindT,
    public x: number,
    public y: number,
    /** Its home band: it wanders between these heights, so wolves stay in the snow. A led animal may leave it, and walks back once let go. */
    readonly minY: number,
    readonly maxY: number,
    hp: number,
    angle: number,
  ) {
    this.hp = hp;
    this.angle = angle;
  }
}
