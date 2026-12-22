// The whole game state and the rules that advance it. World.tick() is the
// "while (true)" body of an olympiad simulation: read inputs, advance by one
// fixed dt, write the output. It never looks at the wall clock; loop.ts calls it
// 20 times per second.

import {
  ABILITIES, ARENAS, EffectKind, FeedKind, GOALS, HIDE_AFTER_MS, MapFeature, MarkKind, NIGHT_AGGRO_MULT, NIGHT_XP_MULT, PLACE_PROBLEM_TEXT, RULES, STAR,
  canMount, darkness, encodeAbility, encodeEffect, encodeFeed, encodeGoal, encodeMark, encodePong, terrain, sweepMove, DASH_DEPTH, xpForAge, type GoalKind,
  ANIMALS, ARENA_ENABLED, Behavior, BossAction, BinaryWriter, SKINS, Biome, Button, CLASSES, DT, DT_MS, GROUP_LIMITS, GROUP_NAMES, HELD_SECONDARY, HELD_WEAPON,
  ITEMS, MAP_SIZE, MATERIAL_NAMES, MAX_NAME_LENGTH, MELEE_ARC, Material, Move, NO_STATIC, PLAYER_ACCEL,
  PLAYER_RADIUS, PLAYER_SPEED, PlayerFlag, ProjectileKind, RESOURCES, RIVER_BOTTOM,
  RIVER_TOP, SKIN_COLORS, TICK_RATE, VIEW_HEIGHT, VIEW_WIDTH, WEAPONS,
  angleDiff, biomeAt, clamp, encodeDamageText, encodeDied, encodeLeaderboard, encodeNotice,
  encodeProjectileAdd, encodeProjectileRemove, encodeSnapshot, encodeStaticHit, encodeStats,
  encodeUpgrades, encodeWelcome, isBuilding,
  type AnimalKindT, type ItemIdT, type JoinMsg, type LeaderboardEntry,
  findPlacement, placeFootprint, terrainProblem, type PlaceProblem,
  MAX_SEGMENT_GAP, SEGMENT_BUILD_REACH, SegmentKind, closestOnSegment, encodeRoomAdd, encodeRoomRemove,
  segmentDistance, settlementUnlocked, type ItemDef,
  ChestAction, EMPTY_SLOT, MATERIAL_COUNT, encodeChestView, type ChestMsg,
  HATS, HatAction, HatId, encodeHats, type HatMsg,
  createRng, encodeMapInfo, type MapDef,
  MAX_CHAT_LENGTH, TribeAction, encodeAllies, encodeChatLine, encodeTribeRequest, encodeTribes, type TribeMsg,
} from "@upperworld/shared";
import { Tribes } from "./tribes.ts";
import { CHEST_REACH, storeInChest, takeFromChest } from "./chest.ts";
import {
  LEAD_BREAK, LEAD_REACH, createAnimal, homeBand, isHome, keepHome, moveAnimal, onAnimalHurt, stunCharger, thinkAnimal,
  type AnimalWorld,
} from "./animals.ts";
import type { Connection } from "./connection.ts";
import { Animal, Player, Projectile, Resource, Structure, anchor, type StaticEntity } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";
import { chooseUpgrade, forgeAtAnvil, grantAgeUp, hasSecondary, reloadTicks, upgradeOptions } from "./progression.ts";
import { Settlements } from "./settlement.ts";
import { generateResources } from "./worldgen.ts";
import { mapResources, onLand, placeMapBuildings, spotIn } from "./maploader.ts";
import { Npcs } from "./npc.ts";
import { Bots, type BotOptions } from "./bots/population.ts";
import { abilityOf, cooldownTicks, dashHits, useAbility, type AbilityWorld } from "./abilities.ts";
import { countGoal } from "./goals.ts";
import { Stars, isStar } from "./star.ts";

/** Grid cell size: about four player diameters (see "Spatial partitioning" in the plan). */
const CELL_SIZE = 280;
/** Extra room around the screen when deciding what a client can see, so things appear before they reach the edge. */
const VIEW_MARGIN = 200;
const MAX_AGE = 100;
/** Sandbox players start here, so settlement pieces (age 6 to 13) are ready to try. */
const SANDBOX_START_AGE = 13;
/** Sandbox gold, enough to try every hat in the shop. */
const SANDBOX_GOLD = 200000;
/** Collision passes per tick; a few passes settle crowds without jitter. */
const COLLISION_PASSES = 2;
/** Static ids are u16 on the wire. Resources take the low ids, buildings the rest. */
const MAX_STATIC_ID = 65535;
/** After a spike or cactus hit, this many ticks pass before the next one can land. */
const STING_COOLDOWN_TICKS = 5;
/** Spikes shove you away this fast (units per second), as in moomoo. */
const SPIKE_KNOCKBACK = 450;
/** Boost pads and teleporters wait this long before working on the same player again. */
const PAD_COOLDOWN_TICKS = 10;
/** A furnace nearby makes food heal this much more. */
const FURNACE_FOOD_MULT = 1.2;
/** Boost pad launches fade to this fraction each tick (moomoo's launch carries about 500 units). */
const BOOST_DECAY = 0.85;
/** Turret shots fly at moomoo's 1.5 units per ms. */
const TURRET_SHOT_SPEED = 1500;
/** Platforms placed in the river act as bridges (set false for moomoo's rule: the current still pushes). */
const PLATFORM_BRIDGES = true;
/** How far from the coastline the sea stops you (the client draws a beach there). */
const COAST_MARGIN = 25;
/**
 * Animals further than this from every player (bots and NPCs count) stand
 * still: nobody is close enough to see them move, and on a quiet server they
 * are most of the tick's work. 0 keeps every animal awake.
 */
const ANIMAL_SLEEP_RANGE = 2600;
/** A killed animal comes back (somewhere else in its biome) after this long. */
const ANIMAL_RESPAWN_TICKS = 30 * TICK_RATE;

/** Every arena boss's row, in one list; Animal.arenaSlot is a position in it. */
const ARENA_SPAWNS = ARENAS.flatMap((arena) => arena.spawns.map((sp) => ({ arena, ...sp })));
/** "Your base is under attack" marks and "X broke your wall" lines are not repeated within this time. */
const ALERT_TICKS = 8 * TICK_RATE;
const BROKEN_NOTICE_TICKS = 2 * TICK_RATE;
/** Safe spawns look for this much distance from whatever could kill a newcomer. */
const SAFE_DISTANCE = 1100;
const SAFE_SPOTS = 14;
/** Minimap mark id of "your base is under attack" (star.ts uses 1). */
const ATTACK_MARK = 2;

export interface WorldOptions {
  seed?: number;
  /**
   * Testing mode: everyone spawns at age SANDBOX_START_AGE (with that many
   * cards to pick) and plenty of materials, and earns XP ten times faster, so
   * you can try buildings and age-ups without grinding.
   */
  sandbox?: boolean;
  /** Spawn animals (default true). Tests that want a quiet map turn them off. */
  animals?: boolean;
  /** A custom map (maps/*.ts): coast, nature, buildings and NPCs. Leave out for moomoo's map. */
  map?: MapDef;
  /** Fill the server with bots that play like people (bots/). Leave out for none. */
  bots?: BotOptions;
}

/** One chat line per second, like moomoo's spam limit. */
const CHAT_COOLDOWN_TICKS = TICK_RATE;

export class World {
  tickNo = 0;
  readonly connections = new Set<Connection>();
  readonly players = new Map<number, Player>();
  readonly resources: Resource[];
  readonly structures = new Map<number, Structure>();
  readonly projectiles = new Map<number, Projectile>();
  readonly animals = new Map<number, Animal>();

  /**
   * Every static entity by id: a flat array, like a C++ vector indexed by id.
   * Resources fill 0..N-1 at start; buildings take free ids above them.
   */
  private readonly statics: (StaticEntity | undefined)[] = [];
  // Buildings that do something every tick, kept apart so a tick never walks
  // every wall on the map. Like keeping index lists next to a C++ vector.
  private readonly turrets = new Set<Structure>();
  private readonly farms = new Set<Structure>();
  private readonly mills = new Set<Structure>();
  /** Buildings per owner, for limits, cleanup on leave, and finding spawn pads. */
  private readonly owned = new Map<number, Set<Structure>>();

  /** Never-moving things: resources and buildings. Updated only when something is built or destroyed. */
  private readonly staticGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);
  /** Moving things. Cleared and refilled every tick, which is cheap for a few hundred movers. */
  private readonly playerGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);
  private readonly animalGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);
  private nextAnimalId = 1;
  /** Animals waiting to respawn: kind, the tick they come back, and their arena slot (-1 for anywhere in the biome). */
  private readonly animalRespawns: { kind: AnimalKindT; tick: number; slot: number }[] = [];
  /** The Sun Pit, the Frost Hollow and their bosses (data/arena.ts): only on the default map. */
  readonly hasArena: boolean;
  /** Roads and bridges (data/roads.ts): only on the default map. */
  readonly roads: boolean;
  /** The fallen star event, or null when it is off. */
  readonly stars: Stars | null = null;
  /** What abilities.ts may ask of the world. */
  private readonly abilityWorld: AbilityWorld;
  private readonly ground = { speed: 1, push: 0 };
  private readonly terrainFlags: { roads: boolean; cold: boolean; water: boolean; wade: boolean; platform: boolean };
  /** The player dashBlocked() is about (one closure for the whole server instead of one per dash and tick). */
  private mover: Player | null = null;
  private readonly dashBlocked = (x: number, y: number): boolean => this.deepInSolid(this.mover!, x, y);
  private readonly deadAnimals: Animal[] = [];
  private readonly visibleAnimals: Animal[] = [];
  /** What animals.ts may ask of the world. */
  private readonly animalWorld: AnimalWorld;
  readonly tribes = new Tribes();
  /** The settlement add-on: rooms and working furniture (settlement.ts). */
  readonly settlements: Settlements;

  private nextPlayerId = 1;
  private nextProjectileId = 1;
  private nextStructureId: number;
  private readonly rand: () => number;
  /** Reused for every outgoing message; finish() copies the bytes out. */
  private readonly writer = new BinaryWriter(4096);

  // Scratch arrays, reused every tick instead of allocated (no GC pressure).
  private readonly nearby: number[] = [];
  /** A second scratch list, for lookups made while `nearby` is being walked. */
  private readonly scratch: number[] = [];
  private readonly visiblePlayers: Player[] = [];
  private readonly newInfos: Player[] = [];
  private readonly staticAdds: StaticEntity[] = [];
  private readonly removes: number[] = [];
  private readonly deaths: Player[] = [];
  private readonly broken: Structure[] = [];
  /** Per-player "already healed by a pad this tick", so standing on two pads does not stack. */
  private readonly healedThisTick = new Set<number>();
  /** Last tick a boost pad or teleporter acted on each player. */
  private readonly padTick = new Map<number, number>();

  private readonly sandbox: boolean;
  /** The custom map, or null for moomoo's square one. */
  readonly map: MapDef | null;
  /** The map's NPCs (npc.ts), or null when it has none. */
  readonly npcs: Npcs | null = null;
  /** Bots (bots/), or null when the server has none. */
  readonly bots: Bots | null = null;

  constructor({ seed, sandbox = false, animals = true, map, bots }: WorldOptions = {}) {
    seed ??= map?.seed ?? 1337;
    this.sandbox = sandbox;
    this.hasArena = ARENA_ENABLED && !map;
    this.map = map ?? null;
    this.roads = RULES.roads && !map;
    this.terrainFlags = { roads: this.roads, cold: false, water: false, wade: false, platform: false };
    this.resources = map ? mapResources(map, seed) : generateResources(seed);
    for (const r of this.resources) {
      this.statics[r.id] = r;
      this.staticGrid.insert(r.id, r.x, r.y, r.size);
    }
    this.nextStructureId = this.resources.length;
    // Spawn points use their own sequence so they do not depend on the map's.
    let s = seed ^ 0x9e3779b9;
    this.rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

    const world = this;
    this.settlements = new Settlements({ allied: (a, b) => this.allied(a, b) });
    this.animalWorld = {
      get tickNo() { return world.tickNo; },
      rand: this.rand,
      players: this.players,
      nearestPlayer: (x, y, range, prey) => this.nearestPlayer(x, y, range, prey),
      get aggroMult() { return 1 + (NIGHT_AGGRO_MULT - 1) * darkness(world.tickNo); },
      animalAttack: (a, t) => this.animalAttack(a, t),
      bossSwing: (a) => this.bossSwing(a),
      bossNova: (a) => this.bossNova(a),
    };
    this.abilityWorld = {
      get tickNo() { return world.tickNo; },
      playersNear: (x, y, range) => this.playersNear(x, y, range),
      animalsNear: (x, y, range) => {
        this.scratch.length = 0;
        this.animalGrid.query(x - range, y - range, x + range, y + range, this.scratch);
        return this.scratch.map((id) => this.animals.get(id)).filter((a): a is Animal => !!a && a.hp > 0);
      },
      structuresNear: (x, y, range) => {
        const out: Structure[] = [];
        this.structuresNear(x, y, range, out);
        return out;
      },
      allied: (a, b) => this.allied(a, b),
      hurtPlayer: (t, n, by) => { this.damage(t, n, by.name, by); },
      hurtAnimal: (a, n, by) => {
        if (!this.ledBy(a, by.id)) this.damageAnimal(a, n * by.mods.beast, by, by.x, by.y);
      },
      hurtBuilding: (st, n, by, angle) => { this.hurtBuilding(st, n * by.mods.buildingDamage, by.id, angle); },
      freeShot: (p, angle, mult) => this.fire(p, angle, mult),
      effect: (kind, arg, x, y, angle) => this.effect(kind, arg, x, y, angle),
      notice: (p, text) => this.notice(p, text),
    };
    if (animals && map?.animals) {
      for (const a of map.animals) {
        for (let i = 0; i < (a.count ?? 1); i++) {
          this.spawnAnimal(a.kind, a.at[0] + (i ? (this.rand() - 0.5) * 160 : 0), a.at[1] + (i ? (this.rand() - 0.5) * 160 : 0));
        }
      }
    } else if (animals) {
      ANIMALS.forEach((def, kind) => {
        let left = def.count;
        while (left > 0) {
          const group = def.pack ? Math.min(left, def.pack[0] + Math.floor(this.rand() * (def.pack[1] - def.pack[0] + 1))) : 1;
          this.spawnAnimalGroup(kind as AnimalKindT, group);
          left -= group;
        }
      });
      if (this.hasArena) ARENA_SPAWNS.forEach((_, slot) => this.spawnArenaAnimal(slot));
    }
    if (animals && !map && RULES.fallenStars) {
      (this as { stars: Stars | null }).stars = new Stars({
        get tickNo() { return world.tickNo; },
        rand: this.rand,
        spot: () => this.starSpot(),
        spawn: (x, y) => this.spawnAnimal(STAR.kind, x, y),
        alive: (a) => this.animals.get(a.id) === a && a.hp > 0,
        remove: (a) => { this.animals.delete(a.id); },
        feed: (kind, text) => this.feed(kind, text),
        mark: (id, kind, x, y, seconds) => {
          const msg = encodeMark(this.writer, { id, kind, x, y, seconds });
          for (const c of this.connections) c.send(msg);
        },
        effect: (kind, arg, x, y, angle) => this.effect(kind, arg, x, y, angle),
      });
    }

    if (map) {
      if (map.npcs?.length) {
        const npcRand = createRng(seed ^ 0x4e5043);
        (this as { npcs: Npcs | null }).npcs = new Npcs({
          get tickNo() { return world.tickNo; },
          players: this.players,
          tribes: this.tribes,
          addConnection: (c) => this.addConnection(c),
          allied: (a, b) => this.allied(a, b),
          staticNear: (x, y, range) => this.staticNear(x, y, range),
          toggleLeadNear: (p, x, y) => this.toggleLeadNear(p, x, y),
        }, map.npcs, npcRand);
      }
      placeMapBuildings(map, {
        addMapStructure: (item, x, y, angle, ownerId, seg, unbreakable) => this.addMapStructure(item, x, y, angle, ownerId, seg, unbreakable),
        ownerId: (name) => this.npcs?.idOf(name),
      });
    }

    if (bots && bots.count > 0) {
      (this as { bots: Bots | null }).bots = new Bots({
        get tickNo() { return world.tickNo; },
        players: this.players,
        animals: this.animals,
        tribes: this.tribes,
        addConnection: (c) => this.addConnection(c),
        removeConnection: (c) => this.removeConnection(c),
        allied: (a, b) => this.allied(a, b),
        resourcesNear: (x, y, range, out) => this.resourcesNear(x, y, range, out),
        structuresNear: (x, y, range, out) => this.structuresNear(x, y, range, out),
        ownedBy: (id) => this.owned.get(id),
        animalsNear: (x, y, range, out) => {
          this.scratch.length = 0;
          this.animalGrid.query(x - range, y - range, x + range, y + range, this.scratch);
          for (const id of this.scratch) {
            const a = this.animals.get(id);
            if (a) out.push(a);
          }
        },
        onLand: (x, y, margin) => this.onLand(x, y, margin),
        isFree: (x, y, r) => !this.overlapsSolid(x, y, r),
        roads: this.roads,
        arenas: animals && this.hasArena,
        star: () => this.stars?.star ?? null,
      }, bots, createRng(bots.seed ?? seed ^ 0xb075));
    }
  }

  /** Resource nodes within `range` of (x, y), appended to `out`. For bots looking for something to gather. */
  private resourcesNear(x: number, y: number, range: number, out: Resource[]): void {
    this.scratch.length = 0;
    this.staticGrid.query(x - range, y - range, x + range, y + range, this.scratch);
    for (const id of this.scratch) {
      const s = this.statics[id];
      if (s instanceof Resource && (s.x - x) ** 2 + (s.y - y) ** 2 < range * range) out.push(s);
    }
  }

  /** Buildings within `range` of (x, y), appended to `out`. */
  private structuresNear(x: number, y: number, range: number, out: Structure[]): void {
    this.scratch.length = 0;
    this.staticGrid.query(x - range, y - range, x + range, y + range, this.scratch);
    for (const id of this.scratch) {
      const s = this.statics[id];
      if (s instanceof Structure && (s.x - x) ** 2 + (s.y - y) ** 2 < range * range) out.push(s);
    }
  }

  /** On land: inside the map's coast, or anywhere on moomoo's map. */
  onLand(x: number, y: number, margin = 0): boolean {
    return onLand(this.map, x, y, margin);
  }

  /** A map building, placed as-is: no cost, no limits, no placement rules. */
  private addMapStructure(item: ItemIdT, x: number, y: number, angle: number, ownerId: number,
    seg: { a: number; b: number } | null, unbreakable: boolean): number {
    const id = this.allocStaticId();
    if (id < 0) throw new Error("map has too many buildings");
    let s: Structure;
    if (seg) {
      const a = this.structures.get(seg.a)!, b = this.structures.get(seg.b)!;
      s = new Structure(id, item, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(b.y - a.y, b.x - a.x), ownerId, {
        a: a.id, b: b.id, ax: a.x, ay: a.y, bx: b.x, by: b.y,
      });
    } else {
      s = new Structure(id, item, x, y, angle, ownerId);
    }
    if (unbreakable && s.hp > 0) s.hp = Infinity;
    this.statics[s.id] = s;
    this.structures.set(s.id, s);
    this.staticGrid.insert(s.id, s.x, s.y, s.gridRadius);
    if (ownerId) {
      const mine = this.owned.get(ownerId);
      if (!mine) this.owned.set(ownerId, new Set([s]));
      else mine.add(s);
    }
    this.settlements.add(s);
    if (s.def.turret) this.turrets.add(s);
    if (s.def.farm) this.farms.add(s);
    if (s.def.pps) this.mills.add(s);
    return id;
  }

  /** The resource or building nearest (x, y) within `range`, for NPCs that gather. */
  private staticNear(x: number, y: number, range: number): { x: number; y: number; radius: number } | null {
    this.nearby.length = 0;
    this.staticGrid.query(x - range, y - range, x + range, y + range, this.nearby);
    let best: StaticEntity | null = null;
    let bestD = range;
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      if (s instanceof Structure && s.seg) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestD) { best = s; bestD = d; }
    }
    return best ? { x: best.x, y: best.y, radius: best.radius > 0 ? best.radius : best.size * 0.6 } : null;
  }

  /** NPC `lead` step: let go of the animal on the lead, or take the one nearest (x, y). */
  private toggleLeadNear(p: Player, x: number, y: number): void {
    if (p.leading) return this.releaseLead(p);
    let best: Animal | null = null;
    let bestD = 300;
    for (const a of this.animals.values()) {
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < bestD && !a.leaderId && ANIMALS[a.kind].leadable) { best = a; bestD = d; }
    }
    if (!best) return;
    best.leaderId = p.id;
    p.leading = best.id;
  }

  // ------------------------------------------------------------------ animals

  /** Puts an animal at (x, y). Public so tests can stage encounters. */
  spawnAnimal(kind: AnimalKindT, x: number, y: number): Animal {
    while (this.animals.has(this.nextAnimalId)) this.nextAnimalId = (this.nextAnimalId % 65535) + 1;
    const a = createAnimal(this.nextAnimalId, kind, x, y, this.rand);
    this.nextAnimalId = (this.nextAnimalId % 65535) + 1;
    this.animals.set(a.id, a);
    // In the grid right away, so a player next to it wakes it this very tick.
    this.animalGrid.insert(a.id, a.x, a.y, ANIMALS[kind].radius);
    return a;
  }

  /** Puts arena boss `slot` (a row of ARENA_SPAWNS) at its spot, tied to it by the leash. */
  spawnArenaAnimal(slot: number): Animal {
    const sp = ARENA_SPAWNS[slot];
    const x = sp.arena.x + sp.at[0], y = sp.arena.y + sp.at[1];
    const a = this.spawnAnimal(sp.kind, x, y);
    a.homeX = x;
    a.homeY = y;
    a.leash = sp.arena.leash;
    a.arenaSlot = slot;
    return a;
  }

  /** A random free spot in the kind's biome, away from players, with `n` of them close together. */
  private spawnAnimalGroup(kind: AnimalKindT, n: number): void {
    const def = ANIMALS[kind];
    for (let attempt = 0; attempt < 300; attempt++) {
      const x = 300 + this.rand() * (MAP_SIZE - 600);
      const y = 300 + this.rand() * (MAP_SIZE - 600);
      if (biomeAt(y) !== def.biome || !this.onLand(x, y, def.radius + 40)) continue;
      const [minY, maxY] = homeBand(def.biome);
      if (y < minY + def.radius * 3 || y > maxY - def.radius * 3) continue;
      if (this.overlapsSolid(x, y, def.radius + 10) || this.nearestPlayer(x, y, 900)) continue;
      for (let i = 0; i < n; i++) {
        const ox = x + (i === 0 ? 0 : (this.rand() - 0.5) * 200);
        const oy = Math.min(maxY - def.radius, Math.max(minY + def.radius, y + (i === 0 ? 0 : (this.rand() - 0.5) * 200)));
        this.spawnAnimal(kind, ox, oy);
      }
      return;
    }
  }

  /** Where a star may land: open grassland or desert, away from the river, the arenas and people. */
  private starSpot(): [number, number] | null {
    for (let i = 0; i < 80; i++) {
      const x = 1200 + this.rand() * (MAP_SIZE - 2400);
      const y = 3000 + this.rand() * (MAP_SIZE - 6000);
      if (biomeAt(y) !== Biome.Grassland || this.nearestPlayer(x, y, 500)) continue;
      if (!this.overlapsSolid(x, y, ANIMALS[STAR.kind].radius + 80)) return [x, y];
    }
    return null;
  }

  /** Living players whose centre is within `range`. A fresh array: callers may hurt people while walking it. */
  private playersNear(x: number, y: number, range: number): Player[] {
    this.scratch.length = 0;
    this.playerGrid.query(x - range, y - range, x + range, y + range, this.scratch);
    return this.scratch.map((id) => this.players.get(id))
      .filter((q): q is Player => !!q && q.hp > 0 && (q.x - x) ** 2 + (q.y - y) ** 2 < range * range);
  }

  private nearestPlayer(x: number, y: number, range: number, prey = false): Player | null {
    this.scratch.length = 0;
    this.playerGrid.query(x - range, y - range, x + range, y + range, this.scratch);
    let best: Player | null = null;
    let bestD2 = range * range;
    for (const id of this.scratch) {
      const p = this.players.get(id);
      if (!p || p.hp <= 0) continue;
      const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (prey && (this.tickNo < p.protectedUntil || HATS[p.hat].beastFriend || (p.seenWithin > 0 && d2 > p.seenWithin ** 2))) continue;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = p;
      }
    }
    return best;
  }

  private animalAttack(a: Animal, t: Player): void {
    const def = ANIMALS[a.kind];
    const ang = Math.atan2(t.y - a.y, t.x - a.x);
    t.vx += Math.cos(ang) * 250;
    t.vy += Math.sin(ang) * 250;
    this.damage(t, def.damage, `a ${def.name.toLowerCase()}`, null);
    if (def.poisonDps) this.poison(t, def.poisonDps, def.poisonSeconds ?? 0, `a ${def.name.toLowerCase()}`);
  }

  /** F: take the nearest friendly animal on a lead, or let go of the one you have. */
  private toggleLead(p: Player): void {
    if (p.leading) return this.releaseLead(p);
    let best: Animal | null = null;
    let bestD = Infinity;
    for (const a of this.animals.values()) {
      const def = ANIMALS[a.kind];
      if (!def.leadable || a.leaderId) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y) - def.radius - PLAYER_RADIUS;
      if (d < LEAD_REACH && d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (!best) return this.notice(p, "No animal to lead nearby");
    best.leaderId = p.id;
    p.leading = best.id;
  }

  private releaseLead(p: Player): void {
    const a = this.animals.get(p.leading);
    if (a && a.leaderId === p.id) a.leaderId = 0;
    p.leading = 0;
  }

  private damageAnimal(a: Animal, amount: number, source: Player | null, fromX: number, fromY: number): void {
    if (a.hp <= 0) return;
    const def = ANIMALS[a.kind];
    if (source && def.title) source.protectedUntil = 0; // no untouchable boss fights
    if (source && def.title) a.damageBy.set(source.id, (a.damageBy.get(source.id) ?? 0) + Math.min(amount, a.hp));
    a.hp -= amount;
    this.sendDamageTextAt(a.x, a.y - def.radius, amount);
    onAnimalHurt(a, source, fromX, fromY, this.tickNo);
    if (a.hp > 0) return;
    this.deadAnimals.push(a);
    if (def.title) this.payBossLoot(a, source);
    else if (source) {
      // Moomoo hands the meat straight to the killer.
      source.earn(Material.Food, def.food);
      for (const [m, n] of def.loot ?? []) source.earn(m, n);
      const night = def.behavior === Behavior.Hostile ? 1 + (NIGHT_XP_MULT - 1) * darkness(this.tickNo) : 1;
      this.addXp(source, def.xp * night);
      this.goal(source, "hunt", a.kind);
    }
  }

  /**
   * Boss loot. Moomoo gives it all to the last hit; here everyone who did a
   * real part of the damage gets that part (RULES.sharedLootMin = 0 for moomoo's way).
   */
  private payBossLoot(a: Animal, last: Player | null): void {
    const def = ANIMALS[a.kind];
    let shares = [...a.damageBy].map(([id, n]) => ({ p: this.players.get(id), n: n / def.hp })).filter((x) => x.p && x.n >= RULES.sharedLootMin);
    if (RULES.sharedLootMin === 0 || shares.length === 0) shares = last ? [{ p: last, n: 1 }] : [];
    const total = shares.reduce((sum, x) => sum + x.n, 0);
    const gem = isStar(a) && this.stars ? this.stars.gem() : null;
    for (const { p, n } of shares) {
      const part = n / total;
      p!.earn(Material.Food, Math.round(def.food * part));
      for (const [m, amount] of def.loot ?? []) p!.earn(m, Math.max(1, Math.round(amount * part)));
      if (gem) p!.earn(gem[0], Math.max(1, Math.round(gem[1] * part)));
      this.addXp(p!, def.xp * part);
      this.notice(p!, shares.length > 1 ? `You did ${Math.round(part * 100)}% of the damage to ${def.title}` : `You defeated ${def.title}!`);
      this.goal(p!, "boss", a.kind);
    }
    const names = shares.map((x) => x.p!.name);
    if (names.length === 0) return;
    const who = names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(" and ");
    this.feed(FeedKind.Boss, isStar(a) ? `${who} broke the fallen star` : `${who} defeated ${def.title}`);
  }

  /** True if the animal is on a lead held by this player or one of their allies: they can't hurt it. */
  private ledBy(a: Animal, playerId: number): boolean {
    return a.leaderId !== 0 && this.allied(a.leaderId, playerId);
  }

  /** Think, move, and keep the animal grid current. */
  private updateAnimals(): void {
    // Wake whatever is near a player; the grid is last tick's, which is close enough.
    const r = ANIMAL_SLEEP_RANGE;
    if (r) {
      for (const p of this.players.values()) {
        this.nearby.length = 0;
        this.animalGrid.query(p.x - r, p.y - r, p.x + r, p.y + r, this.nearby);
        for (const id of this.nearby) {
          const a = this.animals.get(id);
          if (a) a.awakeTick = this.tickNo;
        }
      }
    }
    for (const a of this.animals.values()) {
      if (this.asleep(a)) {
        a.vx = a.vy = 0;
        continue;
      }
      if (a.trappedBy && !this.structures.has(a.trappedBy)) a.trappedBy = 0;
      thinkAnimal(a, this.animalWorld);
      if (a.trappedBy) a.vx = a.vy = 0;
      const ox = a.x, oy = a.y;
      moveAnimal(a, this.roads);
      if (this.map?.coast) this.stayOnLand(a, ox, oy);
      const leader = a.leaderId ? this.players.get(a.leaderId) : undefined;
      if (leader && Math.hypot(leader.x - a.x, leader.y - a.y) > LEAD_BREAK) this.releaseLead(leader);
    }
    this.animalGrid.clear();
    for (const a of this.animals.values()) this.animalGrid.insert(a.id, a.x, a.y, ANIMALS[a.kind].radius);
  }

  /** Far from every player (see ANIMAL_SLEEP_RANGE). A led or charging animal never sleeps. */
  private asleep(a: Animal): boolean {
    return ANIMAL_SLEEP_RANGE > 0 && a.awakeTick !== this.tickNo && !a.leaderId && a.action === BossAction.None;
  }

  /** Animals bump into solid things and players; spikes hurt them, crediting the spike's owner. */
  private resolveAnimalCollisions(): void {
    for (const a of this.animals.values()) {
      if (this.asleep(a)) continue; // it didn't move, and nobody is near enough to touch it
      const def = ANIMALS[a.kind];
      const r = def.radius;
      const home = isHome(a);
      this.nearby.length = 0;
      this.staticGrid.query(a.x - r, a.y - r, a.x + r, a.y + r, this.nearby);
      for (const id of this.nearby) {
        const s = this.statics[id]!;
        // An animal you lead follows you through your door.
        if (s instanceof Structure && s.def.segment === SegmentKind.Door && this.ledBy(a, s.ownerId)) continue;
        const o = anchor(s, a.x, a.y);
        const dx = a.x - o.x;
        const dy = a.y - o.y;
        if (s.radius === 0) {
          // Pit traps catch animals too, except one you (or an ally) are leading.
          const tr = s.size + r;
          if (s instanceof Structure && s.def.trap && !a.trappedBy && !def.noTrap && !this.ledBy(a, s.ownerId) && dx * dx + dy * dy < tr * tr) {
            a.trappedBy = s.id;
            this.revealTrap(s);
          }
          continue;
        }
        const min = r + s.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        if (a.action === BossAction.Dash && this.ram(a, s)) continue;
        const d = Math.sqrt(d2) || 0.0001;
        a.x += (dx / d) * (min - d);
        a.y += (dy / d) * (min - d);
        // Bosses wreck what they push against, spikes included, as moomoo's do.
        if (def.buildingContactDamage && s instanceof Structure && s.breakable && !this.broken.includes(s)
          && this.tickNo - a.lastRamTick >= TICK_RATE) {
          a.lastRamTick = this.tickNo;
          this.hurtBuilding(s, def.buildingContactDamage, 0, Math.atan2(-dy, -dx));
        }
        if (s instanceof Structure && s.def.damage && !this.ledBy(a, s.ownerId) && this.tickNo - a.lastStingTick >= STING_COOLDOWN_TICKS) {
          a.lastStingTick = this.tickNo;
          a.vx += (dx / d) * SPIKE_KNOCKBACK;
          a.vy += (dy / d) * SPIKE_KNOCKBACK;
          const owner = this.players.get(s.ownerId) ?? null;
          this.damageAnimal(a, s.def.damage * (owner?.mods.defense ?? 1), owner, s.x, s.y);
        }
      }
      this.nearby.length = 0;
      this.playerGrid.query(a.x - r, a.y - r, a.x + r, a.y + r, this.nearby);
      for (const id of this.nearby) {
        const p = this.players.get(id);
        if (!p) continue;
        const dx = p.x - a.x;
        const dy = p.y - a.y;
        const min = r + PLAYER_RADIUS;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.0001;
        if (a.action === BossAction.Dash && !a.dashHits.includes(p.id)) this.chargeHit(a, p);
        if (def.title) {
          // Bosses and the urn are too heavy to shove: the player gives way.
          p.x += (dx / d) * (min - d);
          p.y += (dy / d) * (min - d);
          continue;
        }
        const half = (min - d) / 2;
        a.x -= (dx / d) * half;
        a.y -= (dy / d) * half;
        p.x += (dx / d) * half;
        p.y += (dy / d) * half;
      }
      if (home) keepHome(a);
    }
  }

  private removeDeadAnimals(): void {
    for (const a of this.deadAnimals) {
      if (!this.animals.delete(a.id)) continue;
      const leader = a.leaderId ? this.players.get(a.leaderId) : undefined;
      if (leader) leader.leading = 0;
      // A fallen star and other one-off animals don't come back.
      if (a.arenaSlot < 0 && ANIMALS[a.kind].count === 0) continue;
      const wait = a.arenaSlot >= 0 ? ARENA_SPAWNS[a.arenaSlot].respawnSeconds * TICK_RATE : ANIMAL_RESPAWN_TICKS;
      this.animalRespawns.push({ kind: a.kind, tick: this.tickNo + wait, slot: a.arenaSlot });
    }
    this.deadAnimals.length = 0;
    for (let i = this.animalRespawns.length - 1; i >= 0; i--) {
      const r = this.animalRespawns[i];
      if (r.tick > this.tickNo) continue;
      if (r.slot >= 0) this.spawnArenaAnimal(r.slot);
      else this.spawnAnimalGroup(r.kind, 1);
      this.animalRespawns.splice(i, 1);
    }
  }

  /**
   * A charging boss ran into `s`. Buildings take a hit and, if they break, the
   * boss keeps going (returns true: no push-back). Anything that stands (a
   * rock, a tree, a cactus, a sturdy wall) stops it cold and stuns it.
   */
  private ram(a: Animal, s: StaticEntity): boolean {
    const c = ANIMALS[a.kind].charge!;
    if (s instanceof Structure && s.breakable && !this.broken.includes(s)) {
      if (this.hurtBuilding(s, c.buildingDamage, 0, a.chargeAngle)) return true;
    } else if (s instanceof Structure && this.broken.includes(s)) {
      return true;
    }
    stunCharger(a);
    return false;
  }

  /** A Brute's swipe lands: everyone and every breakable building in the arc in front of it. */
  private bossSwing(a: Animal): void {
    const def = ANIMALS[a.kind];
    const c = def.swing!;
    const reach = def.radius + c.reach;
    const inArc = (x: number, y: number, r: number) =>
      Math.hypot(x - a.x, y - a.y) - r <= reach && Math.abs(angleDiff(a.chargeAngle, Math.atan2(y - a.y, x - a.x))) <= c.arc / 2;
    this.nearby.length = 0;
    this.playerGrid.query(a.x - reach, a.y - reach, a.x + reach, a.y + reach, this.nearby);
    for (const id of this.nearby) {
      const p = this.players.get(id);
      if (!p || p.hp <= 0 || !inArc(p.x, p.y, PLAYER_RADIUS)) continue;
      const away = Math.atan2(p.y - a.y, p.x - a.x);
      p.vx += Math.cos(away) * c.knockback;
      p.vy += Math.sin(away) * c.knockback;
      this.damage(p, c.damage, def.title ?? `a ${def.name.toLowerCase()}`, null);
    }
    this.nearby.length = 0;
    this.staticGrid.query(a.x - reach, a.y - reach, a.x + reach, a.y + reach, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id];
      if (!(s instanceof Structure) || !s.breakable || this.broken.includes(s)) continue;
      const o = anchor(s, a.x, a.y);
      if (!inArc(o.x, o.y, Math.max(s.radius, s.size * 0.5))) continue;
      this.hurtBuilding(s, c.buildingDamage, 0, Math.atan2(o.y - a.y, o.x - a.x));
    }
  }

  /** Rimemaw's ice ring: hurts and slows everyone around it. */
  private bossNova(a: Animal): void {
    const def = ANIMALS[a.kind];
    const n = def.swing!.nova!;
    this.effect(EffectKind.Nova, 0, a.x, a.y, 0);
    for (const p of this.playersNear(a.x, a.y, n.radius + PLAYER_RADIUS)) {
      if (this.tickNo < p.protectedUntil) continue;
      p.slowUntil = this.tickNo + Math.round((n.slowMs / 1000) * TICK_RATE);
      p.slowMult = n.slowMult;
      this.damage(p, n.damage, def.title ?? def.name, null);
    }
  }

  /** A charging boss ran over a player: big damage, and they go flying along its path. */
  private chargeHit(a: Animal, p: Player): void {
    const def = ANIMALS[a.kind];
    const c = def.charge!;
    a.dashHits.push(p.id);
    const side = Math.atan2(p.y - a.y, p.x - a.x);
    p.vx += (Math.cos(a.chargeAngle) + Math.cos(side)) * 0.5 * c.knockback;
    p.vy += (Math.sin(a.chargeAngle) + Math.sin(side)) * 0.5 * c.knockback;
    this.damage(p, c.damage, def.title ?? `a ${def.name.toLowerCase()}`, null);
  }

  // ------------------------------------------------------------------ connections

  addConnection(conn: Connection): void {
    conn.id = this.allocPlayerId();
    this.connections.add(conn);
    conn.send(encodeMapInfo(this.writer, { coast: this.map?.coast?.flat() ?? [], features: this.features }));
    for (const r of this.settlements.rooms.values()) conn.send(encodeRoomAdd(this.writer, r));
    conn.send(encodeTribes(this.writer, this.tribeInfos()));
  }

  removeConnection(conn: Connection): void {
    this.connections.delete(conn);
    if (conn.player) {
      this.releaseLead(conn.player);
      this.players.delete(conn.player.id);
    }
    conn.player = null;
    // Moomoo removes your buildings when you leave the server.
    for (const s of this.owned.get(conn.id) ?? []) this.removeStructure(s);
    this.owned.delete(conn.id);
    this.padTick.delete(conn.id);
    this.tribes.leave(conn.id);
  }

  /** MapFeature bits for the client. */
  private get features(): number {
    let bits = this.roads ? MapFeature.Roads : 0;
    if (this.hasArena) for (const a of ARENAS) bits |= a.name === "Sun Pit" ? MapFeature.SunPit : MapFeature.FrostHollow;
    return bits;
  }

  // ------------------------------------------------------------------ small messages

  /** Something to see at (x, y), for everyone whose screen shows it. */
  private effect(kind: number, arg: number, x: number, y: number, angle: number): void {
    const msg = encodeEffect(this.writer, { kind, arg, x, y, angle });
    this.sendToViewers(x, y, msg);
  }

  private sendToViewers(x: number, y: number, msg: Uint8Array): void {
    const hw = VIEW_WIDTH / 2 + VIEW_MARGIN;
    const hh = VIEW_HEIGHT / 2 + VIEW_MARGIN;
    for (const c of this.connections) {
      if (c.headless) continue;
      const cx = c.player ? c.player.x : c.viewX;
      const cy = c.player ? c.player.y : c.viewY;
      if (Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh) c.send(msg);
    }
  }

  /** One line for everyone's kill feed. */
  private feed(kind: number, text: string): void {
    const msg = encodeFeed(this.writer, { kind, text });
    for (const c of this.connections) if (!c.headless) c.send(msg);
  }

  /** Something happened that a goal may be waiting for; pays the reward if it was the last bit. */
  private goal(p: Player, kind: GoalKind, arg = 0, n = 1): void {
    if (p.npc) return;
    const conn = this.connectionOf(p);
    if (!conn || conn.headless) return;
    const done = countGoal(conn, kind, arg, n);
    if (done === null) return;
    if (done >= 0) {
      const g = GOALS[done];
      this.notice(p, `Goal done: ${g.text}`);
      if (g.gold) p.earn(Material.Gold, g.gold);
      this.sendGoal(conn, true);
      if (g.xp) this.addXp(p, g.xp);
      // Maybe the next one is already met.
      this.goal(p, "age", p.age, 1);
      if (p.cls) this.goal(p, "class", p.cls, 1);
    } else this.sendGoal(conn, false);
  }

  private sendGoal(conn: Connection, done: boolean): void {
    if (RULES.goals) conn.send(encodeGoal(this.writer, { index: conn.goal, progress: conn.goalProgress, done }));
  }

  private connectionOf(player: Player): Connection | undefined {
    return this.connectionById(player.id);
  }

  private connectionById(id: number): Connection | undefined {
    for (const c of this.connections) if (c.id === id) return c;
    return undefined;
  }

  /**
   * Ids come from a wrapping counter and stay with the connection for its whole
   * life, so a client never mistakes a newcomer for someone who left.
   */
  private allocPlayerId(): number {
    const inUse = (id: number) => [...this.connections].some((c) => c.id === id);
    while (inUse(this.nextPlayerId)) this.nextPlayerId = (this.nextPlayerId % 65535) + 1;
    const id = this.nextPlayerId;
    this.nextPlayerId = (this.nextPlayerId % 65535) + 1;
    return id;
  }

  /** Same side: the same player, or tribemates (tribes.ts). */
  private allied(a: number, b: number): boolean {
    return this.tribes.allied(a, b);
  }

  // ------------------------------------------------------------------ hat shop

  /** Buy a hat with gold, or put one on (HatId.None takes it off). */
  private hatAction(conn: Connection, m: HatMsg): void {
    const def = HATS[m.hat];
    if (!def) return;
    const p = conn.player;
    if (m.action === HatAction.Buy) {
      if (conn.hats.has(m.hat) || !p) return;
      if (p.materials[Material.Gold] < def.price) return this.notice(p, `${def.name} costs ${def.price} gold`);
      p.materials[Material.Gold] -= def.price;
      p.statsDirty = true;
      conn.hats.add(m.hat);
      if (hatHasPower(def)) this.goal(p, "hat", m.hat);
    } else if (m.action === HatAction.Equip) {
      if (m.hat !== HatId.None && !conn.hats.has(m.hat)) return;
      conn.hat = m.hat;
      if (p) {
        p.hat = m.hat;
        // A different hat can change your reload, so start from a clean one.
        p.statsDirty = true;
      }
    } else return;
    this.sendHats(conn);
  }

  private sendHats(conn: Connection): void {
    conn.send(encodeHats(this.writer, { equipped: conn.hat, owned: [...conn.hats].sort((a, b) => a - b) }));
  }

  // ------------------------------------------------------------------ tribes and chat

  private tribeAction(conn: Connection, m: TribeMsg): void {
    const p = conn.player;
    const t = this.tribes;
    const say = (text: string | null) => {
      if (text) conn.send(encodeNotice(this.writer, { text }));
    };
    switch (m.action) {
      case TribeAction.Create:
        if (p) say(t.create(conn.id, p.name, m.text.replace(/[\u0000-\u001f\u007f]/g, "")));
        break;
      case TribeAction.Join: {
        if (!p) break;
        const owner = t.request(conn.id, m.text);
        if (typeof owner === "string") say(owner);
        else {
          const oc = [...this.connections].find((c) => c.id === owner);
          oc?.send(encodeTribeRequest(this.writer, { id: conn.id, name: p.name }));
          say("Asked to join; waiting for an answer");
        }
        break;
      }
      case TribeAction.Accept:
      case TribeAction.Decline: {
        const q = this.players.get(m.id);
        const joined = t.answer(conn.id, m.id, q?.name ?? "unknown", m.action === TribeAction.Accept);
        const qc = [...this.connections].find((c) => c.id === m.id);
        if (qc && m.action === TribeAction.Decline) qc.send(encodeNotice(this.writer, { text: "Your request was declined" }));
        if (qc && joined) qc.send(encodeNotice(this.writer, { text: `You joined ${t.tribeOf(m.id)!.name}` }));
        break;
      }
      case TribeAction.Leave:
        t.leave(conn.id);
        break;
      case TribeAction.Kick:
        t.kick(conn.id, m.id);
        break;
    }
  }

  /** Moomoo-style chat: a short bubble over your head, seen by everyone who can see you. */
  private chat(conn: Connection, p: Player, raw: string): void {
    const text = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_CHAT_LENGTH);
    if (!text || this.tickNo - conn.lastChatTick < CHAT_COOLDOWN_TICKS) return;
    conn.lastChatTick = this.tickNo;
    const msg = encodeChatLine(this.writer, { id: p.id, text });
    for (const c of this.connections) if (c === conn || c.knownPlayers.has(p.id)) c.send(msg);
  }

  /** After tribe changes: everyone hears the new list, and furniture rechecks whose room it is in. */
  private sendTribes(): void {
    if (!this.tribes.changed) return;
    this.tribes.changed = false;
    this.settlements.refresh();
    const msg = encodeTribes(this.writer, this.tribeInfos());
    for (const c of this.connections) c.send(msg);
  }

  private tribeInfos() {
    return [...this.tribes.all.values()].map((t) => ({
      name: t.name, ownerId: t.ownerId, members: [...t.members].map(([id, name]) => ({ id, name })),
    }));
  }

  /** Once a second: each tribe member learns where the others are, for the minimap. */
  private sendAllies(): void {
    for (const t of this.tribes.all.values()) {
      if (t.members.size < 2) continue;
      for (const id of t.members.keys()) {
        const c = this.connectionById(id);
        if (!c) continue;
        const pts: number[] = [];
        for (const other of t.members.keys()) {
          const q = this.players.get(other);
          if (other !== id && q) pts.push(q.x, q.y);
        }
        c.send(encodeAllies(this.writer, pts));
      }
    }
  }

  private isAlly(ownerId: number, p: Player): boolean {
    return this.allied(ownerId, p.id);
  }

  // ------------------------------------------------------------------ the tick

  tick(): void {
    this.tickNo++;
    this.npcs?.think();
    this.bots?.think();
    this.applyInputs();
    this.movePlayers();
    this.rebuildPlayerGrid();
    this.updateAnimals();
    this.resolveCollisions();
    this.resolveAnimalCollisions();
    this.combat();
    this.worldSystems();
    this.stars?.update();
    this.cleanup();
    this.updateSettlements();
    this.broadcast();
  }

  /** Phase 1: copy queued client messages onto players. */
  private applyInputs(): void {
    for (const conn of this.connections) {
      if (conn.pendingJoin) {
        if (!conn.player) this.spawn(conn, conn.pendingJoin);
        conn.pendingJoin = null;
      }
      for (const m of conn.pendingTribe) this.tribeAction(conn, m);
      conn.pendingTribe.length = 0;
      for (const m of conn.pendingHat) this.hatAction(conn, m);
      conn.pendingHat.length = 0;
      const p = conn.player;
      if (conn.pendingPing !== null) {
        conn.send(encodePong(this.writer, conn.pendingPing));
        conn.pendingPing = null;
      }
      if (!p) {
        conn.pendingDemolish = null;
        conn.tapped = 0;
        conn.pendingSelect = conn.pendingUpgrade = conn.pendingSegment = conn.pendingChat = null;
        conn.pendingLead = false;
        conn.pendingChest.length = 0;
        continue;
      }
      if (conn.pendingChat !== null) {
        this.chat(conn, p, conn.pendingChat);
        conn.pendingChat = null;
      }
      p.flags = 0;
      p.move = conn.input.move;
      p.angle = conn.input.aim;
      // A tap shorter than a tick still counts.
      const buttons = conn.input.buttons | conn.tapped;
      conn.tapped = 0;
      p.attacking = (buttons & Button.Attack) !== 0;
      p.autoAttack = (conn.input.buttons & Button.AutoAttack) !== 0;
      if (conn.pendingSelect !== null) {
        this.select(p, conn.pendingSelect);
        conn.pendingSelect = null;
      }
      if (conn.pendingUpgrade !== null) {
        const cls = p.cls, perks = p.mods;
        chooseUpgrade(p, conn.pendingUpgrade);
        conn.pendingUpgrade = null;
        if (p.cls !== cls) this.goal(p, "class", p.cls);
        if (p.mods !== perks) this.goal(p, "perk");
      }
      const ability = (buttons & Button.Ability) !== 0;
      if (ability && !p.abilityHeld && useAbility(p, this.abilityWorld)) this.goal(p, "ability");
      p.abilityHeld = ability;
      if (conn.pendingDemolish !== null) {
        this.demolish(p, conn.pendingDemolish);
        conn.pendingDemolish = null;
      }
      if (conn.pendingLead) {
        // F opens your chest when you stand at it; otherwise it handles leads.
        if (!this.openChestNear(p)) this.toggleLead(p);
        conn.pendingLead = false;
      }
      for (const m of conn.pendingChest) this.chestAction(p, m);
      conn.pendingChest.length = 0;
      if (p.openChest >= 0 && !this.usableChest(p, p.openChest)) this.closeChest(p);
      if (conn.pendingSegment) {
        this.placeSegment(p, conn.pendingSegment.item, conn.pendingSegment.a, conn.pendingSegment.b);
        conn.pendingSegment = null;
      }
    }
  }

  /** Switching items, moomoo style: selecting what you already hold puts it away. */
  private select(p: Player, item: number): void {
    if (item === HELD_SECONDARY) {
      if (hasSecondary(p)) p.held = HELD_SECONDARY;
    } else if (item === HELD_WEAPON || p.held === item) {
      p.held = HELD_WEAPON;
    } else if (p.items.includes(item as ItemIdT) || (ITEMS[item] && settlementUnlocked(ITEMS[item], p.age, p.items))) {
      p.held = item;
    }
  }

  private spawn(conn: Connection, join: JoinMsg): void {
    // Validate everything: the client is untrusted.
    const name = join.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH) || "unknown";
    const skin = clamp(join.skin | 0, 0, SKIN_COLORS.length - 1);
    const p = new Player(conn.id, name, skin);
    p.npc = conn.isNpc;
    p.spawnTick = this.tickNo;
    p.perkSeed = Math.floor(this.rand() * 0x7fffffff);
    p.rested = conn.rested;
    conn.rested = 0;
    if (!p.npc) p.protectedUntil = this.tickNo + RULES.spawnProtectionSeconds * TICK_RATE;
    if (this.sandbox) {
      for (const m of [Material.Wood, Material.Food, Material.Stone, Material.Iron, Material.Coal]) p.materials[m] = 5000;
      p.materials[Material.Gold] = SANDBOX_GOLD;
      p.rested = 0;
      while (p.age < SANDBOX_START_AGE) this.addXp(p, (p.maxXp - p.xp) / 10);
    }
    const pad = [...(this.owned.get(conn.id) ?? [])].find((s) => s.def.spawnPoint);
    if (pad) {
      p.x = pad.x;
      p.y = pad.y;
    } else {
      this.findSafeSpot(p);
    }
    this.players.set(p.id, p);
    conn.player = p;
    p.hat = conn.hat; // hats outlive deaths, as in moomoo
    this.tribes.rename(p.id, p.name);
    conn.send(encodeWelcome(this.writer, { playerId: p.id, mapSize: MAP_SIZE, tickRate: TICK_RATE }));
    this.sendHats(conn);
    if (conn.headless) return;
    this.sendGoal(conn, false);
    const star = this.stars?.current();
    if (star) conn.send(encodeMark(this.writer, star));
  }

  /**
   * A spawn point far from whatever could kill a newcomer: grown-up strangers,
   * their bases, and predators. Tries a handful of free spots and keeps the
   * best; map makers who set a spawn area get exactly that area.
   */
  private findSafeSpot(p: Player): void {
    let best = -Infinity, bx = 0, by = 0;
    for (let i = 0; i < (RULES.safeSpawn && !this.map ? SAFE_SPOTS : 1); i++) {
      this.findFreeSpot(p, true);
      const danger = this.danger(p.x, p.y, p.id);
      if (-danger > best) { best = -danger; bx = p.x; by = p.y; }
      if (danger === 0) break;
    }
    p.x = bx;
    p.y = by;
  }

  /** 0 for a quiet spot; higher the closer and the more dangerous the neighbours. */
  private danger(x: number, y: number, id: number): number {
    const near = (ox: number, oy: number) => Math.max(0, 1 - Math.hypot(ox - x, oy - y) / SAFE_DISTANCE);
    let sum = 0;
    for (const q of this.players.values()) {
      if (q.age >= 3 && !this.allied(q.id, id)) sum += near(q.x, q.y) * (3 + q.age * 0.3);
    }
    for (const a of this.animals.values()) {
      if (ANIMALS[a.kind].behavior === Behavior.Hostile) sum += near(a.x, a.y) * 2;
    }
    const built: Structure[] = [];
    this.structuresNear(x, y, SAFE_DISTANCE * 0.7, built);
    for (const s of built) if (!this.allied(s.ownerId, id) && s.def.group !== undefined) sum += 0.2 * near(s.x, s.y);
    return sum;
  }

  /** A random spot with nothing solid on it; spawns stay in the grassland, as in moomoo. */
  private findFreeSpot(p: Player, grasslandOnly: boolean): void {
    const area = this.map?.spawn;
    if (area) {
      const spot = spotIn(this.map, area, this.rand, (x, y) => !this.overlapsSolid(x, y, PLAYER_RADIUS + 20));
      if (spot) {
        [p.x, p.y] = spot;
        return;
      }
    }
    for (let attempt = 0; attempt < (this.map ? 300 : 50); attempt++) {
      const x = 400 + this.rand() * (MAP_SIZE - 800);
      const y = grasslandOnly ? 3000 + this.rand() * (MAP_SIZE - 6000) : 400 + this.rand() * (MAP_SIZE - 800);
      if (grasslandOnly ? biomeAt(y) !== Biome.Grassland : biomeAt(y) === Biome.River) continue;
      if (!this.onLand(x, y, 100)) continue;
      if (!this.overlapsSolid(x, y, PLAYER_RADIUS + 20)) {
        p.x = x;
        p.y = y;
        return;
      }
    }
    p.x = MAP_SIZE / 2;
    p.y = MAP_SIZE / 3;
  }

  private overlapsSolid(x: number, y: number, r: number): boolean {
    this.nearby.length = 0;
    this.staticGrid.query(x - r - 100, y - r - 100, x + r + 100, y + r + 100, this.nearby);
    return this.nearby.some((id) => {
      const s = this.statics[id]!;
      if (s.radius === 0) return false;
      const min = s.radius + r;
      const o = anchor(s, x, y);
      return (o.x - x) ** 2 + (o.y - y) ** 2 < min * min;
    });
  }

  /** Would `p` standing at (x, y) be more than DASH_DEPTH inside something solid to them? */
  private deepInSolid(p: Player, x: number, y: number): boolean {
    const r = PLAYER_RADIUS - DASH_DEPTH;
    this.nearby.length = 0;
    this.staticGrid.query(x - r, y - r, x + r, y + r, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      if (s.radius === 0 || (s instanceof Structure && s.def.segment === SegmentKind.Door && this.isAlly(s.ownerId, p))) continue;
      const o = anchor(s, x, y);
      if ((o.x - x) ** 2 + (o.y - y) ** 2 < (s.radius + r) ** 2) return true;
    }
    return false;
  }

  /** Phase 2: integrate velocity from input and biome. */
  private movePlayers(): void {
    for (const p of this.players.values()) {
      if (p.trappedBy && !this.structures.has(p.trappedBy)) p.trappedBy = 0;

      let dx = 0;
      let dy = 0;
      if (!p.trappedBy) {
        if (p.move & Move.Up) dy -= 1;
        if (p.move & Move.Down) dy += 1;
        if (p.move & Move.Left) dx -= 1;
        if (p.move & Move.Right) dx += 1;
      }
      if (dx !== 0 && dy !== 0) {
        dx *= Math.SQRT1_2;
        dy *= Math.SQRT1_2;
      }

      const hat = HATS[p.hat];
      let speed = PLAYER_SPEED * CLASSES[p.cls].speedMult * (hat.speedMult ?? 1) * p.mods.speed;
      if (this.tickNo < p.slowUntil) speed *= p.slowMult;
      if (this.tickNo < p.smokeUntil) speed *= abilityOf(p).smoke?.speedMult ?? 1;
      // Drawing a bow slows you down.
      if (p.held === HELD_SECONDARY && p.reloadSecondary > 0) speed *= WEAPONS[p.secondary].reloadMoveMult;
      const f = this.terrainFlags;
      f.cold = !!hat.coldImmune || p.mods.pathfinder || (biomeAt(p.y) === Biome.Snow && this.settlements.isWarm(p));
      f.water = !!hat.waterImmune;
      f.wade = p.mods.pathfinder;
      // Platforms in the river work as bridges: no slowdown and no current.
      f.platform = PLATFORM_BRIDGES && this.tickNo - p.platformTick <= 1;
      terrain(p.x, p.y, f, this.ground);
      speed *= this.ground.speed;

      // Ease toward the target velocity instead of snapping to it; this gives
      // moomoo's slight slide when you let go of a key.
      p.vx += (dx * speed - p.vx) * PLAYER_ACCEL;
      p.vy += (dy * speed - p.vy) * PLAYER_ACCEL;
      if (p.trappedBy) p.vx = p.vy = p.boostX = p.boostY = 0;

      const ox = p.x, oy = p.y;
      this.mover = p;
      sweepMove(p.x, p.y, (p.vx + p.boostX) * DT, (p.vy + p.boostY) * DT, this.dashBlocked, p);
      p.boostX *= BOOST_DECAY;
      p.boostY *= BOOST_DECAY;
      if (!p.trappedBy) p.x += this.ground.push * DT;

      p.x = clamp(p.x, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
      p.y = clamp(p.y, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
      if (this.map?.coast) this.stayOnLand(p, ox, oy);
    }
  }

  /** The sea stops you like a wall: slide along the coast if one axis still works. */
  private stayOnLand(m: { x: number; y: number; vx: number; vy: number }, ox: number, oy: number): void {
    const ok = (x: number, y: number) => this.onLand(x, y, COAST_MARGIN);
    if (ok(m.x, m.y)) return;
    if (ok(m.x, oy)) {
      m.y = oy;
      m.vy = 0;
    } else if (ok(ox, m.y)) {
      m.x = ox;
      m.vx = 0;
    } else {
      m.x = ox;
      m.y = oy;
      m.vx = m.vy = 0;
    }
  }

  private rebuildPlayerGrid(): void {
    this.playerGrid.clear();
    for (const p of this.players.values()) this.playerGrid.insert(p.id, p.x, p.y, PLAYER_RADIUS);
  }

  /** Phase 3: push players out of solid things, and trigger what they touch. */
  private resolveCollisions(): void {
    this.healedThisTick.clear();
    for (let pass = 0; pass < COLLISION_PASSES; pass++) {
      for (const p of this.players.values()) {
        // Against static things: only the player moves.
        this.nearby.length = 0;
        this.staticGrid.query(p.x - PLAYER_RADIUS, p.y - PLAYER_RADIUS, p.x + PLAYER_RADIUS, p.y + PLAYER_RADIUS, this.nearby);
        for (const id of this.nearby) {
          const s = this.statics[id]!;
          // Doors open for their owner's side.
          if (s instanceof Structure && s.def.segment === SegmentKind.Door && this.isAlly(s.ownerId, p)) continue;
          const o = anchor(s, p.x, p.y);
          const dx = p.x - o.x;
          const dy = p.y - o.y;
          const d2 = dx * dx + dy * dy;
          if (s.radius === 0) {
            // Walk-over buildings act once per tick, on the first pass, as soon as you touch them.
            const r = s.size + PLAYER_RADIUS;
            if (pass === 0 && d2 < r * r && s instanceof Structure) this.touchPad(p, s);
            continue;
          }
          const min = PLAYER_RADIUS + s.radius;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.0001;
          const nx = dx / d;
          const ny = dy / d;
          p.x += nx * (min - d);
          p.y += ny * (min - d);
          this.touchSolid(p, s, nx, ny);
        }

        // Against other players: both move half the overlap.
        this.nearby.length = 0;
        this.playerGrid.query(p.x - PLAYER_RADIUS, p.y - PLAYER_RADIUS, p.x + PLAYER_RADIUS, p.y + PLAYER_RADIUS, this.nearby);
        for (const id of this.nearby) {
          if (id <= p.id) continue; // handle each pair once
          const q = this.players.get(id);
          if (!q) continue;
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const min = PLAYER_RADIUS * 2;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.0001;
          const half = (min - d) / 2;
          p.x -= (dx / d) * half;
          p.y -= (dy / d) * half;
          q.x += (dx / d) * half;
          q.y += (dy / d) * half;
        }
        p.x = clamp(p.x, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
        p.y = clamp(p.y, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
      }
    }
  }

  /** A player bumped into something solid; (nx, ny) points from it to the player. */
  private touchSolid(p: Player, s: StaticEntity, nx: number, ny: number): void {
    if (this.tickNo - p.lastStingTick < STING_COOLDOWN_TICKS) return;
    if (s instanceof Resource) {
      const sting = RESOURCES[s.kind].touchDamage;
      // Cacti sting once per second.
      if (sting > 0 && this.tickNo - p.lastStingTick >= TICK_RATE) {
        p.lastStingTick = this.tickNo;
        this.damage(p, sting, "a cactus", null);
      }
      return;
    }
    const st = s as Structure;
    if (!st.def.damage || this.isAlly(st.ownerId, p) || this.tickNo < p.protectedUntil) return;
    p.lastStingTick = this.tickNo;
    p.vx += nx * SPIKE_KNOCKBACK;
    p.vy += ny * SPIKE_KNOCKBACK;
    const owner = this.players.get(st.ownerId) ?? null;
    const ownerName = owner?.name ?? "a spike";
    this.damage(p, st.def.damage * (owner?.mods.defense ?? 1), ownerName, owner);
    if (st.def.poisonDps) this.poison(p, st.def.poisonDps, st.def.poisonSeconds ?? 0, ownerName);
  }

  /** Once a trap has caught something, everyone can see it. */
  private revealTrap(s: Structure): void {
    if (s.revealed) return;
    s.revealed = true;
    for (const c of this.connections) c.knownStatics.delete(s.id);
  }

  /** A player stands on a pad or trap. */
  private touchPad(p: Player, s: Structure): void {
    const def = s.def;
    // Furniture (the bed) works for its owner's side, inside a closed room.
    if (def.furniture && (!s.roomId || !this.isAlly(s.ownerId, p))) return;
    if (def.platform) {
      p.platformTick = this.tickNo;
      return;
    }
    if (def.trap) {
      if (!this.isAlly(s.ownerId, p) && !p.trappedBy && this.tickNo >= p.protectedUntil) {
        p.trappedBy = s.id;
        this.revealTrap(s);
      }
      return;
    }
    if (def.healPerSecond && !this.healedThisTick.has(p.id) && p.hp < p.maxHp) {
      this.healedThisTick.add(p.id);
      p.hp = Math.min(p.maxHp, p.hp + def.healPerSecond * DT);
      p.statsDirty = true;
      return;
    }
    const last = this.padTick.get(p.id) ?? -1000;
    if (this.tickNo - last < PAD_COOLDOWN_TICKS) return;
    if (def.boost) {
      this.padTick.set(p.id, this.tickNo);
      p.boostX = Math.cos(s.angle) * def.boost;
      p.boostY = Math.sin(s.angle) * def.boost;
    } else if (def.teleport) {
      this.padTick.set(p.id, this.tickNo);
      this.findFreeSpot(p, false);
      p.vx = p.vy = 0;
    }
  }

  /** Phase 4: arrows in flight, then swings, shots, gathering, eating, building, turrets. */
  private combat(): void {
    // Move what is already flying first, so a shot fired this tick starts
    // moving next tick, which is what the client assumes when it draws it.
    for (const pr of this.projectiles.values()) {
      if (this.flyProjectile(pr)) this.removeProjectile(pr);
    }

    for (const p of this.players.values()) {
      if (p.reloadPrimary > 0) p.reloadPrimary--;
      if (p.reloadSecondary > 0) p.reloadSecondary--;
      if (p.hp <= 0) continue;
      dashHits(p, this.abilityWorld);
      this.updateHiding(p);
      if (!p.attacking) p.clickSpent = false;
      const wantsAttack = (p.attacking && !p.clickSpent) || p.autoAttack;
      if (p.held === HELD_WEAPON) {
        if (wantsAttack && p.reloadPrimary === 0) this.swing(p);
      } else if (p.held === HELD_SECONDARY) {
        if (wantsAttack && p.reloadSecondary === 0) this.shoot(p);
      } else if (p.attacking) {
        // Only a real click uses an item; auto attack never does.
        p.clickSpent = true;
        const def = ITEMS[p.held];
        if (isBuilding(def)) this.place(p, p.held as ItemIdT);
        else this.eat(p, p.held as ItemIdT);
      }
    }

    this.fireTurrets();
  }

  /** Status flags for the snapshot, and who can see this player: smoke, Assassin Gear and Bush Gear. */
  private updateHiding(p: Player): void {
    const hat = HATS[p.hat];
    const t = this.tickNo;
    p.stillTicks = p.move || p.attacking || p.autoAttack || t - p.lastHurtTick < TICK_RATE ? 0 : p.stillTicks + 1;
    const still = p.stillTicks * DT_MS >= HIDE_AFTER_MS;
    const smoke = t < p.smokeUntil && p.ambush > 1 ? abilityOf(p).smoke : undefined;
    p.seenWithin = smoke ? smoke.seenWithin : still ? hat.hideStill ?? 0 : 0;
    if (p.seenWithin) p.flags |= PlayerFlag.Hidden;
    if (still && hat.bushDisguise) p.flags |= PlayerFlag.Bush;
    if (t < p.smokeUntil || p.dashTicks > 0) p.flags |= PlayerFlag.Ability;
    if (t < p.protectedUntil) p.flags |= PlayerFlag.Protected;
    if (t < p.slowUntil) p.flags |= PlayerFlag.Slowed;
    if (p.poisonTicks > 0) p.flags |= PlayerFlag.Poisoned;
  }

  /** Can this player see `q`? Allies always; hidden players only from close by. */
  private canSee(p: Player | null, q: Player): boolean {
    if (!q.seenWithin || q === p) return true;
    if (!p) return false;
    return (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < q.seenWithin ** 2 || this.allied(p.id, q.id);
  }

  /** The Scout's smoke makes the next hit stronger, once. */
  private takeAmbush(p: Player): number {
    const mult = this.tickNo < p.smokeUntil ? p.ambush : 1;
    p.ambush = 1;
    return mult;
  }

  /** A bow shot: pays its ammo, then fires one or more arrows from the player's edge. */
  private shoot(p: Player): void {
    const w = WEAPONS[p.secondary];
    const proj = w.projectile!;
    const hat = HATS[p.hat];
    // Musketeer Hat: ammo costs less (rounded up, so it never becomes free).
    const cost = (amount: number) => Math.ceil(amount * (hat.ammoCostMult ?? 1) * p.mods.ammo);
    if (!w.cost.every((c) => p.materials[c.material] >= cost(c.amount))) {
      // Only complain about a real click, not every tick of auto attack.
      if (p.attacking) this.notice(p, `Not enough ${w.cost.map((c) => MATERIAL_NAMES[c.material].toLowerCase()).join(" or ")}`);
      p.reloadSecondary = reloadTicks(p, p.secondary, DT_MS);
      return;
    }
    for (const c of w.cost) p.materials[c.material] -= cost(c.amount);
    p.statsDirty = true;
    p.reloadSecondary = reloadTicks(p, p.secondary, DT_MS);
    p.flags |= PlayerFlag.Swing;

    p.protectedUntil = 0;
    const ambush = this.takeAmbush(p);
    for (let i = 0; i < proj.count; i++) this.fire(p, p.angle + (i - (proj.count - 1) / 2) * proj.spread, ambush);
  }

  /** One arrow from the player's bow, with every bonus that applies to arrows. */
  private fire(p: Player, angle: number, damageMult: number): void {
    if (!hasSecondary(p)) return;
    const w = WEAPONS[p.secondary];
    const proj = w.projectile!;
    const arrowMult = (HATS[p.hat].arrowMult ?? 1) * p.mods.arrow;
    // Standing on a platform this tick or last lets arrows clear walls.
    const high = this.tickNo - p.platformTick <= 1;
    this.spawnProjectile(new Projectile(
      this.nextProjId(), proj.kind,
      p.x + Math.cos(angle) * PLAYER_RADIUS, p.y + Math.sin(angle) * PLAYER_RADIUS,
      angle, proj.speed * arrowMult, w.range * CLASSES[p.cls].rangeMult * arrowMult,
      w.damage * SKINS[p.skins[p.secondary]].damageMult * damageMult, p.id, p.name, high,
      proj.poisonDps ?? 0, proj.poisonSeconds ?? 0,
    ), NO_STATIC);
  }

  /** The nearest enemy a turret at (x, y) may shoot. */
  private turretTarget(x: number, y: number, range: number, ownerId: number): Player | null {
    let target: Player | null = null;
    let best = range * range;
    this.nearby.length = 0;
    this.playerGrid.query(x - range, y - range, x + range, y + range, this.nearby);
    for (const id of this.nearby) {
      const q = this.players.get(id);
      if (!q || q.hp <= 0 || this.allied(ownerId, q.id) || HATS[q.hat].turretImmune || this.tickNo < q.protectedUntil) continue;
      const d2 = (q.x - x) ** 2 + (q.y - y) ** 2;
      if (d2 < best && (!q.seenWithin || d2 < q.seenWithin ** 2)) {
        best = d2;
        target = q;
      }
    }
    return target;
  }

  /** Turrets shoot the nearest enemy in range, over walls, like moomoo's. */
  private fireTurrets(): void {
    for (const s of this.turrets) {
      const t = s.def.turret!;
      if (s.reloadTicks > 0) {
        s.reloadTicks--;
        continue;
      }
      const target = this.turretTarget(s.x, s.y, t.range, s.ownerId);
      if (!target) continue;
      const owner = this.players.get(s.ownerId);
      if (t.ammo) {
        // No fuel, no shot. The owner sees why once per reload.
        if (!owner || owner.materials[t.ammo.material] < t.ammo.amount) {
          s.reloadTicks = Math.round(t.reloadMs / DT_MS);
          continue;
        }
        owner.materials[t.ammo.material] -= t.ammo.amount;
        owner.statsDirty = true;
      }
      s.reloadTicks = Math.round(t.reloadMs / DT_MS);
      const angle = Math.atan2(target.y - s.y, target.x - s.x);
      this.spawnProjectile(new Projectile(
        this.nextProjId(), ProjectileKind.TurretShot,
        s.x + Math.cos(angle) * s.size, s.y + Math.sin(angle) * s.size,
        angle, TURRET_SHOT_SPEED, t.range, t.damage * (owner?.mods.defense ?? 1), s.ownerId, owner?.name ?? "a turret", true, 0, 0,
      ), s.id);
    }

    // Turret Gear: the same thing on somebody's head.
    for (const p of this.players.values()) {
      const t = HATS[p.hat].turret;
      if (!t || p.hp <= 0 || this.tickNo < p.protectedUntil) continue;
      if (p.hatReload > 0) {
        p.hatReload--;
        continue;
      }
      const target = this.turretTarget(p.x, p.y, t.range, p.id);
      if (!target) continue;
      p.hatReload = Math.round(t.reloadMs / DT_MS);
      const angle = Math.atan2(target.y - p.y, target.x - p.x);
      this.spawnProjectile(new Projectile(
        this.nextProjId(), ProjectileKind.TurretShot, p.x + Math.cos(angle) * PLAYER_RADIUS, p.y + Math.sin(angle) * PLAYER_RADIUS,
        angle, TURRET_SHOT_SPEED, t.range, t.damage * p.mods.defense, p.id, p.name, false, 0, 0,
      ), NO_STATIC);
    }
  }

  private nextProjId(): number {
    while (this.projectiles.has(this.nextProjectileId)) this.nextProjectileId = (this.nextProjectileId % 65535) + 1;
    const id = this.nextProjectileId;
    this.nextProjectileId = (this.nextProjectileId % 65535) + 1;
    return id;
  }

  /** Registers a projectile and tells every client whose view its whole path crosses. */
  private spawnProjectile(pr: Projectile, turretId: number): void {
    this.projectiles.set(pr.id, pr);
    const ex = pr.x + Math.cos(pr.angle) * pr.range;
    const ey = pr.y + Math.sin(pr.angle) * pr.range;
    const minX = Math.min(pr.x, ex), maxX = Math.max(pr.x, ex);
    const minY = Math.min(pr.y, ey), maxY = Math.max(pr.y, ey);
    const msg = encodeProjectileAdd(this.writer, {
      id: pr.id, tick: this.tickNo, x: pr.x, y: pr.y, angle: pr.angle,
      speed: pr.speed, range: pr.range, kind: pr.kind, turretId,
    });
    const hw = VIEW_WIDTH / 2 + VIEW_MARGIN;
    const hh = VIEW_HEIGHT / 2 + VIEW_MARGIN;
    for (const c of this.connections) {
      const cx = c.player ? c.player.x : c.viewX;
      const cy = c.player ? c.player.y : c.viewY;
      if (maxX < cx - hw || minX > cx + hw || maxY < cy - hh || minY > cy + hh) continue;
      pr.seenBy.push(c.id);
      c.send(msg);
    }
  }

  private removeProjectile(pr: Projectile): void {
    this.projectiles.delete(pr.id);
    const msg = encodeProjectileRemove(this.writer, { id: pr.id, traveled: pr.traveled });
    for (const c of this.connections) if (pr.seenBy.includes(c.id)) c.send(msg);
  }

  /**
   * Moves a projectile one tick. Arrows travel 80+ units per tick, more than a
   * player is wide, so instead of checking only the end point we sweep the
   * segment and take the first thing it crosses (continuous collision).
   * Returns true when it stops.
   */
  private flyProjectile(pr: Projectile): boolean {
    const step = Math.min(pr.speed * DT, pr.range - pr.traveled);
    const dx = Math.cos(pr.angle) * step;
    const dy = Math.sin(pr.angle) * step;
    const x0 = Math.min(pr.x, pr.x + dx), x1 = Math.max(pr.x, pr.x + dx);
    const y0 = Math.min(pr.y, pr.y + dy), y1 = Math.max(pr.y, pr.y + dy);

    let bestT = Infinity;
    let hitPlayer: Player | null = null;
    let hitStatic: StaticEntity | null = null;

    this.nearby.length = 0;
    this.playerGrid.query(x0 - PLAYER_RADIUS, y0 - PLAYER_RADIUS, x1 + PLAYER_RADIUS, y1 + PLAYER_RADIUS, this.nearby);
    for (const id of this.nearby) {
      const q = this.players.get(id);
      if (!q || q.hp <= 0 || this.isAlly(pr.ownerId, q)) continue;
      const t = sweepCircle(pr.x, pr.y, dx, dy, q.x, q.y, PLAYER_RADIUS);
      if (t < bestT) {
        bestT = t;
        hitPlayer = q;
      }
    }
    let hitAnimal: Animal | null = null;
    this.nearby.length = 0;
    this.animalGrid.query(x0 - 60, y0 - 60, x1 + 60, y1 + 60, this.nearby);
    for (const id of this.nearby) {
      const a = this.animals.get(id);
      if (!a || a.hp <= 0 || this.ledBy(a, pr.ownerId)) continue;
      const t = sweepCircle(pr.x, pr.y, dx, dy, a.x, a.y, ANIMALS[a.kind].radius);
      if (t < bestT) {
        bestT = t;
        hitAnimal = a;
        hitPlayer = null;
      }
    }
    if (!pr.high) {
      this.nearby.length = 0;
      this.staticGrid.query(x0 - 100, y0 - 100, x1 + 100, y1 + 100, this.nearby);
      for (const id of this.nearby) {
        const s = this.statics[id]!;
        // Walk-over pads do not stop arrows. Walls stop everyone's, your own
        // included, as in moomoo: stand on a platform to shoot over them.
        if (s.radius === 0) continue;
        const seg = s instanceof Structure ? s.seg : null;
        if (seg) {
          // Arrows fly over fences, and out through your own windows.
          const kind = (s as Structure).def.segment;
          if (kind === SegmentKind.Fence) continue;
          if (kind === SegmentKind.Window && this.allied(s.ownerId, pr.ownerId)) continue;
        }
        const t = seg
          ? sweepCapsule(pr.x, pr.y, dx, dy, seg.ax, seg.ay, seg.bx, seg.by, s.radius)
          : sweepCircle(pr.x, pr.y, dx, dy, s.x, s.y, s.radius);
        if (t < bestT) {
          bestT = t;
          hitStatic = s;
          hitPlayer = null;
          hitAnimal = null;
        }
      }
    }

    if (bestT > 1) {
      pr.x += dx;
      pr.y += dy;
      pr.traveled += step;
      return pr.traveled >= pr.range - 0.01;
    }
    pr.traveled += step * bestT;
    if (hitPlayer) {
      this.damage(hitPlayer, pr.damage, pr.ownerName, this.players.get(pr.ownerId) ?? null);
      if (pr.poisonDps > 0) this.poison(hitPlayer, pr.poisonDps, pr.poisonSeconds, pr.ownerName);
    } else if (hitAnimal) {
      const owner = this.players.get(pr.ownerId) ?? null;
      this.damageAnimal(hitAnimal, pr.damage * (owner?.mods.beast ?? 1), owner, pr.x - Math.cos(pr.angle) * 100, pr.y - Math.sin(pr.angle) * 100);
    } else if (hitStatic) {
      // Your own and your allies' buildings stop the arrow but take no damage.
      const shooter = this.players.get(pr.ownerId);
      if (hitStatic instanceof Structure && hitStatic.def.anvil && shooter && pr.kind !== ProjectileKind.TurretShot && this.isAlly(hitStatic.ownerId, shooter)) {
        // Shooting your own anvil forges your bow.
        this.forge(shooter, shooter.secondary, hitStatic);
      } else if (hitStatic instanceof Structure && hitStatic.breakable && !this.allied(hitStatic.ownerId, pr.ownerId)) {
        const bow = shooter && hasSecondary(shooter) ? WEAPONS[shooter.secondary].buildingMult : 1;
        this.hurtBuilding(hitStatic, pr.damage * bow * (shooter?.mods.buildingDamage ?? 1), pr.ownerId, pr.angle);
        return true;
      }
      this.sendStaticHit(hitStatic, pr.angle, false);
    }
    return true;
  }

  private sendStaticHit(s: StaticEntity, angle: number, blocked: boolean): void {
    const msg = encodeStaticHit(this.writer, { id: s.id, angle, blocked, hpPercent: s.hpPercent });
    for (const c of this.connections) if (c.knownStatics.has(s.id)) c.send(msg);
  }

  /**
   * Damage to a building by a player (or a boss, `byId` 0). Shows the hit,
   * warns the owner, and queues the building for removal when it breaks.
   * Returns true if it broke.
   */
  private hurtBuilding(s: Structure, amount: number, byId: number, angle: number): boolean {
    if (this.broken.includes(s)) return true;
    if (!s.breakable) return false;
    s.hp -= amount;
    if (byId) s.lastHitBy = byId;
    this.sendStaticHit(s, angle, false);
    const by = this.players.get(byId);
    if (by) by.protectedUntil = 0;
    if (s.ownerId && s.ownerId !== byId) {
      const owner = this.connectionById(s.ownerId);
      if (owner && !owner.headless && this.tickNo - owner.lastAlertTick >= ALERT_TICKS) {
        owner.lastAlertTick = this.tickNo;
        owner.send(encodeMark(this.writer, { id: ATTACK_MARK, kind: MarkKind.Attack, x: s.x, y: s.y, seconds: 12 }));
      }
    }
    if (s.hp > 0) return false;
    this.broken.push(s);
    return true;
  }

  /** Your swing on your own (or a tribemate's) damaged building fixes it a little, for a little of its cost. */
  private repairBuilding(p: Player, s: Structure): boolean {
    const r = RULES.repair;
    if (!r.perHit || !s.breakable || s.hp >= s.maxHp) return false;
    const cost = s.def.cost.map((c) => ({ material: c.material, amount: Math.ceil(c.amount * r.costShare) }));
    if (!cost.every((c) => p.materials[c.material] >= c.amount)) return false;
    for (const c of cost) p.materials[c.material] -= c.amount;
    p.statsDirty = true;
    s.hp = Math.min(s.maxHp, s.hp + s.maxHp * r.perHit);
    this.effect(EffectKind.Repair, 0, s.x, s.y, 0);
    return true;
  }

  /** G: take down your own building and get part of its cost back. */
  private demolish(p: Player, id: number): void {
    const s = this.structures.get(id);
    if (!RULES.demolish.reach || !s || s.ownerId !== p.id) return;
    const o = anchor(s, p.x, p.y);
    if (Math.hypot(o.x - p.x, o.y - p.y) - s.radius - PLAYER_RADIUS > RULES.demolish.reach) return this.notice(p, "Too far away to demolish");
    // Not a way out of a raid: a damaged building returns less.
    const share = RULES.demolish.refundShare * (s.maxHp > 0 && s.hp !== Infinity ? s.hp / s.maxHp : 1);
    for (const c of s.def.cost) p.materials[c.material] += Math.floor(c.amount * share);
    // What was in a chest comes back to you.
    for (const sl of s.slots ?? []) if (sl.material !== EMPTY_SLOT) p.materials[sl.material] += sl.amount;
    p.statsDirty = true;
    this.effect(EffectKind.Break, s.item, s.x, s.y, s.angle);
    this.removeStructure(s);
  }

  /** Hitting an anvil: the next ore stage for this weapon, or why not. */
  private forge(p: Player, weapon: number, anvil: Structure): boolean {
    const problem = forgeAtAnvil(p, weapon);
    if (problem) {
      this.notice(p, problem);
      return false;
    }
    this.updateRacks(p);
    this.effect(EffectKind.Forge, p.skins[weapon], anvil.x, anvil.y, 0);
    this.notice(p, `${WEAPONS[weapon].name} forged: ${SKINS[p.skins[weapon]].name.toLowerCase()}`);
    this.goal(p, "forge");
    return true;
  }

  private canAfford(p: Player, item: ItemIdT): boolean {
    return ITEMS[item].cost.every((c) => p.materials[c.material] >= c.amount);
  }

  private pay(p: Player, item: ItemIdT): void {
    for (const c of ITEMS[item].cost) p.materials[c.material] -= c.amount;
    p.statsDirty = true;
  }

  private notice(p: Player, text: string): void {
    this.connectionOf(p)?.send(encodeNotice(this.writer, { text }));
  }

  private eat(p: Player, item: ItemIdT): void {
    const def = ITEMS[item];
    p.held = HELD_WEAPON; // moomoo puts the item away after one use
    if (!this.canAfford(p, item)) return this.notice(p, "Not enough food");
    this.pay(p, item);
    // A furnace nearby makes food heal 20% more (design doc, "Furniture").
    const heal = (def.heal ?? 0) * p.mods.food * (this.settlements.isWarm(p) ? FURNACE_FOOD_MULT : 1);
    const healed = Math.min(heal, p.maxHp - p.hp);
    p.hp += healed;
    if (def.regen) {
      p.regenPerSecond = def.regen;
      p.regenTicks = (def.regenSeconds ?? 0) * TICK_RATE;
    }
    if (healed > 0) this.sendDamageText(p, -healed);
    this.goal(p, "eat");
  }

  /**
   * Places a building in front of the player, like moomoo: at the aim angle,
   * just touching the player's body. Every rule is checked here, because the
   * client could send anything.
   */
  private place(p: Player, item: ItemIdT): void {
    const def = ITEMS[item];
    if (def.segment !== undefined) return; // segments join two posts: see placeSegment
    p.held = HELD_WEAPON; // moomoo puts the item away after one use, placed or not
    const scale = def.scale!;

    if (!this.canAfford(p, item)) return this.notice(p, "Not enough resources");
    const mine = this.owned.get(p.id);
    let count = 0;
    for (const s of mine ?? []) if (s.def.group === def.group) count++;
    if (count >= GROUP_LIMITS[def.group]) {
      return this.notice(p, `${GROUP_NAMES[def.group]} limit reached (${GROUP_LIMITS[def.group]})`);
    }
    const spot = findPlacement(p.x, p.y, p.angle, scale, (x, y) => this.placeProblem(p, def, x, y, scale));
    if (typeof spot === "string") {
      return this.notice(p, PLACE_PROBLEM_TEXT[spot]);
    }

    const id = this.allocStaticId();
    if (id < 0) return;
    this.pay(p, item);
    this.addStructure(p, new Structure(id, item, spot.x, spot.y, spot.angle, p.id, null, p.mods.buildingHp));
  }

  private addStructure(p: Player, s: Structure): void {
    this.statics[s.id] = s;
    this.structures.set(s.id, s);
    this.staticGrid.insert(s.id, s.x, s.y, s.gridRadius);
    const mine = this.owned.get(p.id);
    if (!mine) this.owned.set(p.id, new Set([s]));
    else mine.add(s);
    this.settlements.add(s);
    if (s.def.turret) this.turrets.add(s);
    if (s.def.farm) this.farms.add(s);
    if (s.def.pps) this.mills.add(s);
    if (s.def.rack) this.updateRacks(p);
    p.protectedUntil = 0;
    this.goal(p, "place", s.def.group);
    p.statsDirty = true; // the hotbar's "placed / limit"
  }

  /**
   * Joins two nodes (posts or walls of your side) with a segment, at any
   * angle, if they are close enough and nothing is in the way. Segments may
   * not cross each other, which keeps the graph planar for room finding.
   */
  private placeSegment(p: Player, item: number, aId: number, bId: number): void {
    const def = ITEMS[item];
    if (!def || def.segment === undefined || !settlementUnlocked(def, p.age, p.items)) return;
    const a = this.structures.get(aId);
    const b = this.structures.get(bId);
    if (!a || !b || a === b || !a.def.node || !b.def.node || !this.isAlly(a.ownerId, p) || !this.isAlly(b.ownerId, p)) return;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len - a.radius - b.radius > MAX_SEGMENT_GAP) return this.notice(p, "Those posts are too far apart");
    const near = { x: 0, y: 0 };
    closestOnSegment(a.x, a.y, b.x, b.y, p.x, p.y, near);
    if (Math.hypot(near.x - p.x, near.y - p.y) - PLAYER_RADIUS > SEGMENT_BUILD_REACH) return;
    if (!this.canAfford(p, item as ItemIdT)) return this.notice(p, "Not enough resources");
    let count = 0;
    for (const s of this.owned.get(p.id) ?? []) if (s.def.group === def.group) count++;
    if (count >= GROUP_LIMITS[def.group]) {
      return this.notice(p, `${GROUP_NAMES[def.group]} limit reached (${GROUP_LIMITS[def.group]})`);
    }
    if (def.needsWorkbench && !this.settlements.nearWorkbench(p, (a.x + b.x) / 2, (a.y + b.y) / 2)) {
      return this.notice(p, "Build this near your workbench (inside a closed room)");
    }

    // Nothing solid in the way except the two nodes and segments that share them.
    const r = def.scale!;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    this.nearby.length = 0;
    this.staticGrid.query(mx - len / 2 - r - 60, my - len / 2 - r - 60, mx + len / 2 + r + 60, my + len / 2 + r + 60, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      if (s === a || s === b || s.radius === 0) continue;
      const seg = s instanceof Structure ? s.seg : null;
      if (seg) {
        if (seg.a === aId && seg.b === bId || seg.a === bId && seg.b === aId) return this.notice(p, "Already joined");
        if (seg.a === aId || seg.a === bId || seg.b === aId || seg.b === bId) continue;
        if (segmentDistance(a.x, a.y, b.x, b.y, seg.ax, seg.ay, seg.bx, seg.by) < r + s.radius) return this.notice(p, "Something is in the way");
      } else {
        closestOnSegment(a.x, a.y, b.x, b.y, s.x, s.y, near);
        if (Math.hypot(near.x - s.x, near.y - s.y) < r + s.radius) return this.notice(p, "Something is in the way");
      }
    }

    const id = this.allocStaticId();
    if (id < 0) return;
    this.pay(p, item as ItemIdT);
    this.addStructure(p, new Structure(id, item as ItemIdT, mx, my, Math.atan2(b.y - a.y, b.x - a.x), p.id, {
      a: aId, b: bId, ax: a.x, ay: a.y, bx: b.x, by: b.y,
    }, p.mods.buildingHp));
  }

  /** The chest with this id, if `p` may use it right now: their side's, in a closed room, within reach. */
  private usableChest(p: Player, id: number): Structure | null {
    const s = this.statics[id];
    if (!(s instanceof Structure) || !s.slots || p.hp <= 0) return null;
    // Only the owner, even in a tribe: a chest is a private stash (design doc).
    if (!s.roomId || s.ownerId !== p.id) return null;
    if (Math.hypot(s.x - p.x, s.y - p.y) - s.radius - PLAYER_RADIUS > CHEST_REACH) return null;
    return s;
  }

  /** F next to your chest opens it. */
  private openChestNear(p: Player): boolean {
    for (const s of this.owned.get(p.id) ?? []) {
      if (!s.slots || !this.usableChest(p, s.id)) continue;
      p.openChest = s.id;
      this.sendChest(p, s);
      return true;
    }
    return false;
  }

  private chestAction(p: Player, m: ChestMsg): void {
    if (m.action === ChestAction.Close) return this.closeChest(p);
    const s = p.openChest >= 0 ? this.usableChest(p, p.openChest) : null;
    if (!s) return;
    if (m.action === ChestAction.Store) {
      if (m.index >= MATERIAL_COUNT) return;
      const n = storeInChest(s.slots!, s.def.chest!.perSlot, m.index, Math.min(m.amount, Math.floor(p.materials[m.index])));
      if (n === 0) return this.notice(p, m.index === Material.Gold ? "Gold can't go in a chest" : "No room in this chest");
      p.materials[m.index] -= n;
    } else if (m.action === ChestAction.Take) {
      const taken = takeFromChest(s.slots!, m.index);
      if (!taken) return;
      p.materials[taken.material] += taken.amount;
    } else return;
    p.statsDirty = true;
    // Everyone looking into this chest (you and your tribe) sees the change.
    for (const q of this.players.values()) if (q.openChest === s.id) this.sendChest(q, s);
  }

  private closeChest(p: Player): void {
    if (p.openChest < 0) return;
    p.openChest = -1;
    this.connectionOf(p)?.send(encodeChestView(this.writer, { id: NO_STATIC, slots: [] }));
  }

  private sendChest(p: Player, s: Structure): void {
    this.connectionOf(p)?.send(encodeChestView(this.writer, { id: s.id, slots: s.slots! }));
  }

  /** Weapon racks show their owner's best forged skin. */
  private updateRacks(p: Player): void {
    const best = Math.max(...p.skins);
    for (const s of this.owned.get(p.id) ?? []) {
      if (!s.def.rack || s.state === best) continue;
      s.state = best;
      this.resendStatic(s);
    }
  }

  private placedCounts(ownerId: number): number[] {
    const counts = new Array<number>(GROUP_LIMITS.length).fill(0);
    for (const s of this.owned.get(ownerId) ?? []) counts[s.def.group]++;
    return counts;
  }

  /** Moomoo's rule: nothing may overlap, and enemy blockers keep a zone clear. */
  private placeProblem(p: Player, def: ItemDef, x: number, y: number, scale: number): PlaceProblem | null {
    const terrain = terrainProblem(x, y, scale);
    if (terrain) return terrain;
    if (def.furniture && !this.settlements.roomAt(x, y, p.id)) return "room";
    const reach = scale + 400; // covers the largest blocker radius
    this.nearby.length = 0;
    this.staticGrid.query(x - reach, y - reach, x + reach, y + reach, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      if (s instanceof Structure && canMount(def, s.def) && this.isAlly(s.ownerId, p)) continue;
      const o = anchor(s, x, y);
      const d2 = (o.x - x) ** 2 + (o.y - y) ** 2;
      // Trees and bushes count with their trunk, so you can build under the canopy.
      if (d2 < (placeFootprint(s.size, s.radius) + scale) ** 2) return "blocked";
      if (s instanceof Structure && s.def.blockRadius && !this.isAlly(s.ownerId, p) && d2 < (s.def.blockRadius + scale) ** 2) {
        return "blocker";
      }
    }
    return null;
  }

  private allocStaticId(): number {
    const first = this.resources.length;
    for (let tries = 0; tries <= MAX_STATIC_ID - first; tries++) {
      const id = this.nextStructureId;
      this.nextStructureId = id >= MAX_STATIC_ID ? first : id + 1;
      if (!this.statics[id]) return id;
    }
    return -1; // 64k buildings on one server: refuse rather than crash
  }

  private removeStructure(s: Structure): void {
    if (this.statics[s.id] !== s) return;
    this.statics[s.id] = undefined;
    this.structures.delete(s.id);
    this.staticGrid.remove(s.id, s.x, s.y, s.gridRadius);
    this.owned.get(s.ownerId)?.delete(s);
    const owner = this.players.get(s.ownerId);
    if (owner) owner.statsDirty = true; // the hotbar's "placed / limit" changed
    this.settlements.remove(s);
    this.turrets.delete(s);
    this.farms.delete(s);
    this.mills.delete(s);
    // A segment can't hang in the air: losing a post takes its segments with it.
    if (s.def.node) for (const t of this.settlements.segmentsOf(s.id)) this.removeStructure(t);
    // Whoever breaks a chest takes half of what was in it.
    const breaker = s.hp <= 0 && s.slots ? this.players.get(s.lastHitBy) : undefined;
    if (breaker && breaker.id !== s.ownerId) {
      for (const sl of s.slots!) if (sl.material !== EMPTY_SLOT) breaker.materials[sl.material] += Math.floor(sl.amount / 2);
      breaker.statsDirty = true;
    }
  }

  /**
   * One melee swing. Like moomoo, the hit lands the moment you swing and the
   * weapon then reloads. Everything inside the reach and the arc in front of
   * the player gets hit: resources are gathered, buildings take damage, and
   * other players take damage and knockback.
   */
  private swing(p: Player): void {
    const w = WEAPONS[p.primary];
    const skin = SKINS[p.skins[p.primary]];
    const dmg = w.damage * skin.damageMult;
    const hat = HATS[p.hat];
    const ambush = this.takeAmbush(p);
    p.reloadPrimary = reloadTicks(p, p.primary, DT_MS);
    p.flags |= PlayerFlag.Swing;
    const reach = PLAYER_RADIUS + w.range;
    const halfArc = MELEE_ARC / 2;

    this.nearby.length = 0;
    this.staticGrid.query(p.x - reach, p.y - reach, p.x + reach, p.y + reach, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      const o = anchor(s, p.x, p.y);
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const hitRadius = s.radius > 0 ? s.radius : s.size * 0.6;
      if (Math.sqrt(dx * dx + dy * dy) - hitRadius > reach) continue;
      const toTarget = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(p.angle, toTarget)) > halfArc) continue;

      let blocked = false;
      if (s instanceof Resource) {
        const def = RESOURCES[s.kind];
        blocked = w.gather === 0 || w.toolTier < def.toolTier;
        if (!blocked) this.gather(p, def.gives, w.gather, def.xp);
      } else {
        const st = s as Structure;
        if (st.def.farm) {
          blocked = !this.harvest(p, st);
        } else if (st.def.anvil && this.isAlly(st.ownerId, p)) {
          // Your (or a tribemate's) anvil forges instead of taking damage.
          blocked = !this.forge(p, p.primary, st);
        } else if (st.def.gathers !== undefined) {
          blocked = w.gather === 0;
          if (!blocked) this.gather(p, st.def.gathers, w.gather, 4);
        } else if (st.breakable) {
          if (!RULES.hurtOwnBuildings && this.isAlly(st.ownerId, p)) this.repairBuilding(p, st);
          else {
            // Punching spikes hurts a bit.
            if (st.def.damage && RULES.spikeThorns && !this.isAlly(st.ownerId, p) && p.hp > st.def.damage * RULES.spikeThorns) {
              this.damage(p, st.def.damage * RULES.spikeThorns, this.players.get(st.ownerId)?.name ?? "a spike", this.players.get(st.ownerId) ?? null);
            }
            this.hurtBuilding(st, dmg * w.buildingMult * p.mods.buildingDamage * (hat.buildingDamageMult ?? 1), p.id, toTarget);
            continue;
          }
        }
      }
      this.sendStaticHit(s, toTarget, blocked);
    }

    this.nearby.length = 0;
    this.playerGrid.query(p.x - reach, p.y - reach, p.x + reach, p.y + reach, this.nearby);
    for (const id of this.nearby) {
      const q = this.players.get(id);
      if (!q || q === p || q.hp <= 0 || this.allied(p.id, q.id)) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d - PLAYER_RADIUS > reach) continue;
      const toTarget = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(p.angle, toTarget)) > halfArc) continue;
      if (this.tickNo >= q.protectedUntil) {
        q.vx += Math.cos(toTarget) * w.knockback * TICK_RATE * 0.5;
        q.vy += Math.sin(toTarget) * w.knockback * TICK_RATE * 0.5;
      }
      p.protectedUntil = 0; // attacking ends your own protection
      const hit = dmg * (hat.meleeDamageMult ?? 1) * ambush;
      const dealt = this.damage(q, hit, p.name, p);
      // Moomoo's ruby weapons make the target bleed; it reuses the poison timer.
      if (skin.bleedDps > 0 && q.hp > 0) this.poison(q, skin.bleedDps, skin.bleedSeconds, p.name);
      if (hat.poison && q.hp > 0) this.poison(q, hat.poison.dps, hat.poison.seconds, p.name);
      if (hat.lifesteal) this.heal(p, dealt * hat.lifesteal);
      // Spike Gear: part of the hit comes back at you.
      const thorns = HATS[q.hat].reflect;
      if (thorns && p.hp > 0) this.damage(p, dealt * thorns, q.name, q);
    }

    this.nearby.length = 0;
    this.animalGrid.query(p.x - reach - 60, p.y - reach - 60, p.x + reach + 60, p.y + reach + 60, this.nearby);
    for (const id of this.nearby) {
      const a = this.animals.get(id);
      if (!a || a.hp <= 0 || this.ledBy(a, p.id)) continue;
      const dx = a.x - p.x;
      const dy = a.y - p.y;
      if (Math.sqrt(dx * dx + dy * dy) - ANIMALS[a.kind].radius > reach) continue;
      const toTarget = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(p.angle, toTarget)) > halfArc) continue;
      a.vx += Math.cos(toTarget) * w.knockback * TICK_RATE * 0.5;
      a.vy += Math.sin(toTarget) * w.knockback * TICK_RATE * 0.5;
      this.damageAnimal(a, dmg * (hat.meleeDamageMult ?? 1) * p.mods.beast * ambush, p, p.x, p.y);
    }
  }

  private gather(p: Player, material: number, amount: number, xpPerUnit: number): void {
    amount += (HATS[p.hat].extraGather ?? 0) + p.mods.gather;
    p.earn(material, amount);
    this.addXp(p, xpPerUnit * amount);
    this.goal(p, "gather", material, amount);
  }

  /** Returns the damage actually dealt, after the target's hat. */
  private damage(target: Player, amount: number, sourceName: string, source: Player | null): number {
    if (target.hp <= 0 || this.tickNo < target.protectedUntil) return 0;
    amount *= (HATS[target.hat].damageTakenMult ?? 1) * target.mods.damageTaken;
    if (source && source !== target) {
      if (target.hp < target.maxHp * 0.4) amount *= source.mods.execute;
      target.lastAttackerId = source.id;
      target.lastAttackedTick = this.tickNo;
      target.attackers.set(source.id, this.tickNo);
    }
    target.hp -= amount;
    target.lastHitBy = sourceName;
    target.lastHurtTick = this.tickNo;
    // Taking damage snaps the rope, so you can't steal animals mid-fight.
    if (target.leading) this.releaseLead(target);
    target.statsDirty = true;
    this.sendDamageText(target, amount);
    if (target.hp <= 0) {
      this.deaths.push(target);
      // Bleeding out, or backing into a cactus, still counts for whoever drove you there.
      const recent = this.tickNo - target.lastAttackedTick < RULES.kill.assistSeconds * TICK_RATE ? this.players.get(target.lastAttackerId) : undefined;
      const killer = source && source !== target ? source : recent;
      if (killer && killer !== target) this.payKill(killer, target);
    }
    return amount;
  }

  /** XP, gold and part of what the victim carried for the killer; XP for everyone who helped. */
  private payKill(killer: Player, victim: Player): void {
    const k = RULES.kill;
    killer.kills++;
    // Newcomers, and the same person over and over (a friend standing still), are worth little.
    const again = this.tickNo - (killer.victims.get(victim.id) ?? -Infinity) < k.repeatSeconds * TICK_RATE;
    killer.victims.set(victim.id, this.tickNo);
    const weak = again || victim.age < killer.age * k.weakBelow ? k.weakMult : 1;
    if (weak === 1) killer.streak++;
    const xp = (k.xpBase + k.xpPerAge * victim.age) * weak;
    this.addXp(killer, xp);
    // Thief Gear takes a bigger share of the victim's gold.
    const share = Math.max(k.goldShare, HATS[killer.hat].stealGold ?? 0);
    const bounty = victim.streak * k.bountyPerKill;
    killer.earn(Material.Gold, Math.floor(victim.materials[Material.Gold] * share + (k.goldPerAge * victim.age * weak) + bounty));
    for (let m = 0; m < MATERIAL_COUNT; m++) {
      if (m !== Material.Gold) killer.earn(m, Math.floor(victim.materials[m] * k.materialShare));
    }
    for (const [id, tick] of victim.attackers) {
      const helper = this.players.get(id);
      if (helper && helper !== killer && this.tickNo - tick < k.assistSeconds * TICK_RATE) {
        this.addXp(helper, xp * k.assistShare);
        this.notice(helper, `Assist: ${victim.name}`);
      }
    }
    if (killer.npc || victim.npc) return;
    this.feed(FeedKind.Kill, `${killer.name} defeated ${victim.name}`);
    if (bounty >= k.bountyPerKill * 3) this.feed(FeedKind.Streak, `${killer.name} ended ${victim.name}'s streak of ${victim.streak} (+${bounty} gold)`);
    if (weak === 1 && RULES.streaks.includes(killer.streak)) this.feed(FeedKind.Streak, `${killer.name} is on a streak of ${killer.streak}`);
  }

  /** Breaking someone's building gives back part of its cost, some XP, and tells the owner who did it. */
  private payRaid(s: Structure): void {
    this.effect(EffectKind.Break, s.item, s.x, s.y, s.angle);
    const by = this.players.get(s.lastHitBy);
    const byOther = by && !this.allied(s.ownerId, by.id);
    if (byOther && s.ownerId) {
      for (const c of s.def.cost) {
        const n = Math.floor(c.amount * RULES.raid.refundShare);
        if (n > 0) by.earn(c.material, n);
      }
      this.addXp(by, s.maxHp * RULES.raid.xpPerHp);
    }
    const owner = this.connectionById(s.ownerId);
    if (owner?.player && !owner.headless && this.tickNo - owner.lastBrokenTick >= BROKEN_NOTICE_TICKS) {
      owner.lastBrokenTick = this.tickNo;
      this.notice(owner.player, `${byOther ? by.name : "Something"} broke your ${s.def.name.toLowerCase()}`);
    }
  }

  /** Poison or bleeding, unless a hat makes you immune. */
  private poison(t: Player, dps: number, seconds: number, by: string): void {
    if (HATS[t.hat].poisonImmune || this.tickNo < t.protectedUntil) return;
    t.poisonDps = dps;
    t.poisonTicks = seconds * TICK_RATE;
    t.poisonBy = by;
  }

  private heal(p: Player, amount: number): void {
    const healed = Math.min(amount, p.maxHp - p.hp);
    if (healed <= 0 || p.hp <= 0) return;
    p.hp += healed;
    p.statsDirty = true;
    this.sendDamageText(p, -healed);
  }

  /** Floating numbers above an animal, for everyone looking at that spot. */
  private sendDamageTextAt(x: number, y: number, amount: number): void {
    const msg = encodeDamageText(this.writer, { x, y, amount });
    const hw = VIEW_WIDTH / 2 + VIEW_MARGIN;
    const hh = VIEW_HEIGHT / 2 + VIEW_MARGIN;
    for (const c of this.connections) {
      const cx = c.player ? c.player.x : c.viewX;
      const cy = c.player ? c.player.y : c.viewY;
      if (Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh) c.send(msg);
    }
  }

  /** Floating numbers, shown to everyone who can see the player. Negative = heal. */
  private sendDamageText(target: Player, amount: number): void {
    const msg = encodeDamageText(this.writer, { x: target.x, y: target.y - PLAYER_RADIUS, amount });
    for (const c of this.connections) if (c.knownPlayers.has(target.id) || c.player === target) c.send(msg);
  }

  private addXp(p: Player, amount: number): void {
    amount *= p.mods.xp * (this.sandbox ? 10 : 1);
    // Making up for the last life: extra XP until the bonus runs out.
    const bonus = Math.min(p.rested, amount * (RULES.rested.mult - 1));
    p.rested -= bonus;
    amount += bonus;
    p.xp += amount;
    p.totalXp += amount;
    p.statsDirty = true;
    const from = p.age;
    while (p.xp >= p.maxXp && p.age < MAX_AGE) {
      p.xp -= p.maxXp;
      p.age++;
      p.maxXp = xpForAge(p.age);
      grantAgeUp(p);
    }
    if (p.age > from && this.players.has(p.id)) {
      this.effect(EffectKind.LevelUp, p.age, p.x, p.y, 0);
      this.goal(p, "age", p.age);
    }
  }

  /**
   * A ripe farm plot gives its food to whoever hits it and starts over (the
   * design doc: fence it in if you don't want passers-by taking it).
   * Returns false if it isn't ripe yet.
   */
  private harvest(p: Player, s: Structure): boolean {
    const farm = s.def.farm!;
    if (s.state < farm.stages) return false;
    this.gather(p, Material.Food, farm.food, farm.xp / farm.food);
    s.state = 0;
    s.growTicks = 0;
    this.resendStatic(s);
    return true;
  }

  /** Makes every client that knows this object receive it again, with its new state. */
  private resendStatic(s: StaticEntity): void {
    for (const c of this.connections) c.knownStatics.delete(s.id);
  }

  /** Phase 5: things that happen over time. */
  private worldSystems(): void {
    for (const s of this.farms) {
      const farm = s.def.farm!;
      if (s.state >= farm.stages) continue;
      if (++s.growTicks >= farm.stageSeconds * TICK_RATE) {
        s.state++;
        s.growTicks = 0;
        this.resendStatic(s);
      }
    }

    // Windmills pay their owner once per second.
    if (this.tickNo % TICK_RATE === 0) {
      for (const s of this.mills) {
        const owner = this.players.get(s.ownerId);
        if (!owner) continue;
        owner.earn(Material.Gold, s.def.pps! * owner.mods.gold);
      }
      // Hats that heal, drain or pay every second.
      for (const p of this.players.values()) {
        const hat = HATS[p.hat];
        if (hat.goldPerSecond) {
          p.earn(Material.Gold, hat.goldPerSecond);
        }
        this.restHeal(p);
        if (hat.regen && hat.regen > 0) this.heal(p, hat.regen);
        else if (hat.regen && p.hp > 1) {
          // Bull Helmet's drain never kills you by itself.
          const loss = Math.min(-hat.regen, p.hp - 1);
          p.hp -= loss;
          p.statsDirty = true;
          this.sendDamageText(p, loss);
        }
      }
    }

    for (const p of this.players.values()) {
      if (p.poisonTicks > 0) {
        p.poisonTicks--;
        if (p.poisonTicks % TICK_RATE === 0) this.damage(p, p.poisonDps, p.poisonBy, null);
      }
      if (p.regenTicks > 0) {
        p.regenTicks--;
        if (p.regenTicks % TICK_RATE === 0 && p.hp > 0 && p.hp < p.maxHp) {
          const healed = Math.min(p.regenPerSecond, p.maxHp - p.hp);
          p.hp += healed;
          p.statsDirty = true;
          this.sendDamageText(p, -healed);
        }
      }
    }
  }

  /** Out of a fight for a while: health comes back slowly, faster at home in a closed room. No numbers shown. */
  private restHeal(p: Player): void {
    const r = RULES.regen;
    if (!r.perSecond || p.hp <= 0 || p.hp >= p.maxHp || p.poisonTicks > 0) return;
    if (this.tickNo - p.lastHurtTick < r.delaySeconds * TICK_RATE) return;
    const home = this.settlements.roomAt(p.x, p.y, p.id) ? r.roomMult : 1;
    p.hp = Math.min(p.maxHp, p.hp + r.perSecond * p.mods.regen * home);
    p.statsDirty = true;
  }

  /** Phase 6: remove the dead and the destroyed. Death resets everything but your buildings, as in moomoo. */
  private cleanup(): void {
    for (const s of this.broken) {
      if (this.statics[s.id] === s) this.payRaid(s);
      this.removeStructure(s);
    }
    this.broken.length = 0;
    this.removeDeadAnimals();

    for (const p of this.deaths) {
      if (!this.players.delete(p.id)) continue;
      this.releaseLead(p);
      this.padTick.delete(p.id);
      const conn = this.connectionOf(p);
      if (!conn) continue;
      conn.player = null;
      conn.viewX = p.x;
      conn.viewY = p.y;
      this.effect(EffectKind.Death, p.skin, p.x, p.y, p.angle);
      // Death costs everything you carry, but the next life catches up faster.
      const { share, mult } = RULES.rested;
      conn.rested = Math.max(p.rested, share > 0 && !this.sandbox ? (p.totalXp * share * (mult - 1)) / mult : 0);
      conn.send(encodeDied(this.writer, {
        killer: p.lastHitBy, age: p.age, kills: p.kills, seconds: (this.tickNo - p.spawnTick) / TICK_RATE, score: p.score, rested: conn.rested,
      }));
    }
    this.deaths.length = 0;
  }

  /** Recomputes rooms after building changes and tells every client what changed. */
  private updateSettlements(): void {
    const st = this.settlements;
    st.update();
    for (const r of st.added) {
      for (const c of this.connections) c.send(encodeRoomAdd(this.writer, r));
      const owner = this.players.get(r.ownerId);
      if (owner && r.roofed) this.goal(owner, "room");
    }
    for (const id of st.removed) for (const c of this.connections) c.send(encodeRoomRemove(this.writer, id));
    st.added.length = st.removed.length = 0;
  }

  /** Hidden traps are only sent to their owner until they catch someone. */
  private visibleTo(s: StaticEntity, conn: Connection): boolean {
    return !(s instanceof Structure) || !s.def.trap || s.revealed || s.ownerId === conn.id;
  }

  /** Phase 7: send every client what it can see. */
  private broadcast(): void {
    for (const conn of this.connections) {
      // NPCs and bots read the world directly; nobody sees their screen.
      if (conn.headless) continue;
      const p = conn.player;
      const cx = p ? p.x : conn.viewX;
      const cy = p ? p.y : conn.viewY;
      const hw = VIEW_WIDTH / 2 + VIEW_MARGIN;
      const hh = VIEW_HEIGHT / 2 + VIEW_MARGIN;
      const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;

      // Players in view: sent in full every tick; names only on first sight.
      this.visiblePlayers.length = 0;
      this.newInfos.length = 0;
      this.nearby.length = 0;
      this.playerGrid.query(x0, y0, x1, y1, this.nearby);
      for (const id of this.nearby) {
        const q = this.players.get(id);
        if (!q || q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1 || !this.canSee(p, q)) continue;
        this.visiblePlayers.push(q);
        if (!conn.knownPlayers.has(id)) this.newInfos.push(q);
        conn.knownPlayers.set(id, this.tickNo);
      }
      for (const [id, seen] of conn.knownPlayers) if (seen !== this.tickNo) conn.knownPlayers.delete(id);

      // Animals move, so like players they are sent in full while in view.
      this.visibleAnimals.length = 0;
      this.nearby.length = 0;
      this.animalGrid.query(x0, y0, x1, y1, this.nearby);
      for (const id of this.nearby) {
        const a = this.animals.get(id);
        if (a && a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1) this.visibleAnimals.push(a);
      }

      // Statics: only what entered or left view since last tick. A destroyed
      // building is simply no longer in the grid, so it shows up as a remove.
      this.staticAdds.length = 0;
      this.removes.length = 0;
      this.nearby.length = 0;
      this.staticGrid.query(x0, y0, x1, y1, this.nearby);
      for (const id of this.nearby) {
        const s = this.statics[id]!;
        if (!this.visibleTo(s, conn)) continue;
        if (!conn.knownStatics.has(id)) this.staticAdds.push(s);
        conn.knownStatics.set(id, this.tickNo);
      }
      for (const [id, seen] of conn.knownStatics) {
        if (seen !== this.tickNo) {
          conn.knownStatics.delete(id);
          this.removes.push(id);
        }
      }

      conn.send(encodeSnapshot(this.writer, this.tickNo, this.newInfos, this.visiblePlayers, this.visibleAnimals, this.staticAdds, this.removes));

      if (p && p.statsDirty) {
        conn.send(encodeStats(this.writer, {
          hp: Math.max(0, p.hp), maxHp: p.maxHp, age: p.age, xp: p.xp, maxXp: p.maxXp,
          kills: p.kills, materials: p.materials, items: p.items,
          primary: p.primary, secondary: p.secondary, cls: p.cls, placed: this.placedCounts(p.id),
          skins: p.skins, perks: p.perks, score: p.score, streak: p.streak, rested: p.rested,
        }));
      }
      if (p && p.abilityDirty) {
        conn.send(encodeAbility(this.writer, {
          id: RULES.abilities ? CLASSES[p.cls].ability : 0,
          cooldownMs: Math.round(ABILITIES[CLASSES[p.cls].ability].cooldownMs * p.mods.cooldown),
          leftMs: Math.max(0, p.abilityReady - this.tickNo) * DT_MS,
        }));
      }
      if (p && p.upgradesDirty) {
        conn.send(encodeUpgrades(this.writer, { points: p.upgradePoints, options: upgradeOptions(p) }));
      }
    }
    for (const p of this.players.values()) p.statsDirty = p.upgradesDirty = p.abilityDirty = false;

    this.sendTribes();
    if (this.tickNo % TICK_RATE === 0) {
      this.sendLeaderboard();
      this.sendAllies();
    }
  }

  private sendLeaderboard(): void {
    const top: LeaderboardEntry[] = [...this.players.values()]
      .filter((p) => !p.npc)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((p) => ({ id: p.id, name: p.name, score: Math.floor(p.score) }));
    const msg = encodeLeaderboard(this.writer, top);
    for (const c of this.connections) c.send(msg);
  }
}

/** Does this hat do anything, or is it only for looks? (The goal asks for one that does.) */
const LOOKS_ONLY = new Set(["name", "description", "price"]);
function hatHasPower(def: (typeof HATS)[number]): boolean {
  return Object.keys(def).some((k) => !LOOKS_ONLY.has(k));
}

/**
 * First t in [0, 1] where the segment from (px, py) along (dx, dy) touches the
 * circle at (cx, cy) with radius r; Infinity if it never does. Solves the
 * quadratic |P + tD - C|^2 = r^2, as in any geometry library.
 */
export function sweepCircle(px: number, py: number, dx: number, dy: number, cx: number, cy: number, r: number): number {
  const fx = px - cx;
  const fy = py - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0; // starts inside
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (a === 0 || disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : Infinity;
}

/** sweepCircle for a capsule: a segment a-b thickened by r (settlement walls). */
export function sweepCapsule(
  px: number, py: number, dx: number, dy: number, ax: number, ay: number, bx: number, by: number, r: number,
): number {
  const o = { x: 0, y: 0 };
  closestOnSegment(ax, ay, bx, by, px, py, o);
  if ((px - o.x) ** 2 + (py - o.y) ** 2 <= r * r) return 0;
  // The rounded ends, then the two long sides (lines offset by r).
  let best = Math.min(sweepCircle(px, py, dx, dy, ax, ay, r), sweepCircle(px, py, dx, dy, bx, by, r));
  const ux = bx - ax;
  const uy = by - ay;
  const len = Math.hypot(ux, uy);
  const den = dx * uy - dy * ux;
  if (len === 0 || den === 0) return best;
  for (const side of [-1, 1]) {
    // Solve p + t*d = q + s*u for the side line through q (Cramer's rule).
    const wx = ax + (-uy / len) * r * side - px;
    const wy = ay + (ux / len) * r * side - py;
    const t = (wx * uy - wy * ux) / den;
    const sp = (wx * dy - wy * dx) / den;
    if (t >= 0 && t <= 1 && sp >= 0 && sp <= 1) best = Math.min(best, t);
  }
  return best;
}
