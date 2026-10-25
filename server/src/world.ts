// The whole game state and the rules that advance it. World.tick() is the
// "while (true)" body of an olympiad simulation: read inputs, advance by one
// fixed dt, write the output. It never looks at the wall clock; loop.ts calls it
// 20 times per second.

import {
  BinaryWriter, Biome, Button, DT, DT_MS, GROUP_LIMITS, GROUP_NAMES, HELD_WEAPON, ITEMS, MAP_SIZE,
  MAX_NAME_LENGTH, MELEE_ARC, Material, Move, PLAYER_ACCEL, PLAYER_RADIUS, PLAYER_SPEED, PlayerFlag,
  RESOURCES, RIVER_BOTTOM, RIVER_CURRENT, RIVER_SPEED_MULT, RIVER_TOP, SKIN_COLORS, SNOW_SPEED_MULT,
  TICK_RATE, VIEW_HEIGHT, VIEW_WIDTH, WEAPONS, XP_GROWTH, angleDiff, biomeAt, clamp, encodeDamageText,
  encodeDied, encodeLeaderboard, encodeNotice, encodeSnapshot, encodeStaticHit, encodeStats,
  encodeUpgrades, encodeWelcome, isBuilding,
  type ItemIdT, type JoinMsg, type LeaderboardEntry,
} from "@upperworld/shared";
import type { Connection } from "./connection.ts";
import { Player, Resource, Structure, type StaticEntity } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";
import { chooseUpgrade, grantAgeUp, upgradeOptions } from "./progression.ts";
import { generateResources } from "./worldgen.ts";

/** Grid cell size: about four player diameters (see "Spatial partitioning" in the plan). */
const CELL_SIZE = 280;
/** Extra room around the screen when deciding what a client can see, so things appear before they reach the edge. */
const VIEW_MARGIN = 200;
const MAX_AGE = 100;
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
/** A pad or trap triggers when your centre is this close to its centre, as a fraction of its size. */
const PAD_TRIGGER = 0.75;

export interface WorldOptions {
  seed?: number;
  /**
   * Testing mode: everyone spawns with plenty of materials and earns XP ten
   * times faster, so you can try buildings and age-ups without grinding.
   */
  sandbox?: boolean;
}

export class World {
  tickNo = 0;
  readonly connections = new Set<Connection>();
  readonly players = new Map<number, Player>();
  readonly resources: Resource[];
  readonly structures = new Map<number, Structure>();

  /**
   * Every static entity by id: a flat array, like a C++ vector indexed by id.
   * Resources fill 0..N-1 at start; buildings take free ids above them.
   */
  private readonly statics: (StaticEntity | undefined)[] = [];
  /** Buildings per owner, for limits, cleanup on leave, and finding spawn pads. */
  private readonly owned = new Map<number, Set<Structure>>();

  /** Never-moving things: resources and buildings. Updated only when something is built or destroyed. */
  private readonly staticGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);
  /** Moving things. Cleared and refilled every tick, which is cheap for a few hundred movers. */
  private readonly playerGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);

  private nextPlayerId = 1;
  private nextStructureId: number;
  private readonly rand: () => number;
  /** Reused for every outgoing message; finish() copies the bytes out. */
  private readonly writer = new BinaryWriter(4096);

  // Scratch arrays, reused every tick instead of allocated (no GC pressure).
  private readonly nearby: number[] = [];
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

  constructor({ seed = 1337, sandbox = false }: WorldOptions = {}) {
    this.sandbox = sandbox;
    this.resources = generateResources(seed);
    for (const r of this.resources) {
      this.statics[r.id] = r;
      this.staticGrid.insert(r.id, r.x, r.y, r.size);
    }
    this.nextStructureId = this.resources.length;
    // Spawn points use their own sequence so they do not depend on the map's.
    let s = seed ^ 0x9e3779b9;
    this.rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  }

  // ------------------------------------------------------------------ connections

  addConnection(conn: Connection): void {
    conn.id = this.allocPlayerId();
    this.connections.add(conn);
  }

  removeConnection(conn: Connection): void {
    this.connections.delete(conn);
    if (conn.player) this.players.delete(conn.player.id);
    conn.player = null;
    // Moomoo removes your buildings when you leave the server.
    for (const s of this.owned.get(conn.id) ?? []) this.removeStructure(s);
    this.owned.delete(conn.id);
    this.padTick.delete(conn.id);
  }

  private connectionOf(player: Player): Connection | undefined {
    for (const c of this.connections) if (c.id === player.id) return c;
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

  /** Tribes arrive in milestone 9; until then only you are your own ally. */
  private isAlly(ownerId: number, p: Player): boolean {
    return ownerId === p.id;
  }

  // ------------------------------------------------------------------ the tick

  tick(): void {
    this.tickNo++;
    this.applyInputs();
    this.movePlayers();
    this.rebuildPlayerGrid();
    this.resolveCollisions();
    this.combat();
    this.worldSystems();
    this.cleanup();
    this.broadcast();
  }

  /** Phase 1: copy queued client messages onto players. */
  private applyInputs(): void {
    for (const conn of this.connections) {
      if (conn.pendingJoin) {
        if (!conn.player) this.spawn(conn, conn.pendingJoin);
        conn.pendingJoin = null;
      }
      const p = conn.player;
      if (!p) {
        conn.pendingSelect = conn.pendingUpgrade = null;
        continue;
      }
      p.flags = 0;
      p.move = conn.input.move;
      p.angle = conn.input.aim;
      p.attacking = (conn.input.buttons & Button.Attack) !== 0;
      p.autoAttack = (conn.input.buttons & Button.AutoAttack) !== 0;
      if (conn.pendingSelect !== null) {
        this.select(p, conn.pendingSelect);
        conn.pendingSelect = null;
      }
      if (conn.pendingUpgrade !== null) {
        chooseUpgrade(p, conn.pendingUpgrade);
        conn.pendingUpgrade = null;
      }
    }
  }

  /** Switching items, moomoo style: selecting what you already hold puts it away. */
  private select(p: Player, item: number): void {
    if (item === HELD_WEAPON || p.held === item) p.held = HELD_WEAPON;
    else if (p.items.includes(item as ItemIdT)) p.held = item;
  }

  private spawn(conn: Connection, join: JoinMsg): void {
    // Validate everything: the client is untrusted.
    const name = join.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH) || "unknown";
    const skin = clamp(join.skin | 0, 0, SKIN_COLORS.length - 1);
    const p = new Player(conn.id, name, skin);
    if (this.sandbox) for (const m of [Material.Wood, Material.Food, Material.Stone]) p.materials[m] = 5000;
    const pad = [...(this.owned.get(conn.id) ?? [])].find((s) => s.def.spawnPoint);
    if (pad) {
      p.x = pad.x;
      p.y = pad.y;
    } else {
      this.findFreeSpot(p, true);
    }
    this.players.set(p.id, p);
    conn.player = p;
    conn.send(encodeWelcome(this.writer, { playerId: p.id, mapSize: MAP_SIZE, tickRate: TICK_RATE }));
  }

  /** A random spot with nothing solid on it; spawns stay in the grassland, as in moomoo. */
  private findFreeSpot(p: Player, grasslandOnly: boolean): void {
    for (let attempt = 0; attempt < 50; attempt++) {
      const x = 400 + this.rand() * (MAP_SIZE - 800);
      const y = grasslandOnly ? 3000 + this.rand() * (MAP_SIZE - 6000) : 400 + this.rand() * (MAP_SIZE - 800);
      if (grasslandOnly ? biomeAt(y) !== Biome.Grassland : biomeAt(y) === Biome.River) continue;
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
      return (s.x - x) ** 2 + (s.y - y) ** 2 < min * min;
    });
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

      const biome = biomeAt(p.y);
      let speed = PLAYER_SPEED;
      if (biome === Biome.Snow) speed *= SNOW_SPEED_MULT;
      if (biome === Biome.River) speed *= RIVER_SPEED_MULT;

      // Ease toward the target velocity instead of snapping to it; this gives
      // moomoo's slight slide when you let go of a key.
      p.vx += (dx * speed - p.vx) * PLAYER_ACCEL;
      p.vy += (dy * speed - p.vy) * PLAYER_ACCEL;
      if (p.trappedBy) p.vx = p.vy = 0;

      p.x += p.vx * DT;
      p.y += p.vy * DT;
      if (biome === Biome.River && !p.trappedBy) p.x += RIVER_CURRENT * DT;

      p.x = clamp(p.x, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
      p.y = clamp(p.y, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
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
          const dx = p.x - s.x;
          const dy = p.y - s.y;
          const d2 = dx * dx + dy * dy;
          if (s.radius === 0) {
            // Walk-over buildings act once per tick, on the first pass.
            const r = s.size * PAD_TRIGGER;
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
    if (!st.def.damage || this.isAlly(st.ownerId, p)) return;
    p.lastStingTick = this.tickNo;
    p.vx += nx * SPIKE_KNOCKBACK;
    p.vy += ny * SPIKE_KNOCKBACK;
    const owner = this.players.get(st.ownerId) ?? null;
    const ownerName = owner?.name ?? "a spike";
    this.damage(p, st.def.damage, ownerName, owner);
    if (st.def.poisonDps) {
      p.poisonDps = st.def.poisonDps;
      p.poisonTicks = (st.def.poisonSeconds ?? 0) * TICK_RATE;
      p.poisonBy = ownerName;
    }
  }

  /** A player stands on a pad or trap. */
  private touchPad(p: Player, s: Structure): void {
    const def = s.def;
    if (def.trap) {
      if (!this.isAlly(s.ownerId, p) && !p.trappedBy) {
        p.trappedBy = s.id;
        // Once it has caught someone, everyone can see it.
        if (!s.revealed) {
          s.revealed = true;
          for (const c of this.connections) c.knownStatics.delete(s.id);
        }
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
      p.vx += Math.cos(s.angle) * def.boost;
      p.vy += Math.sin(s.angle) * def.boost;
    } else if (def.teleport) {
      this.padTick.set(p.id, this.tickNo);
      this.findFreeSpot(p, false);
      p.vx = p.vy = 0;
    }
  }

  /** Phase 4: swings, gathering, eating, building. */
  private combat(): void {
    for (const p of this.players.values()) {
      if (p.reloadTicks > 0) p.reloadTicks--;
      if (p.hp <= 0) continue;
      if (p.held === HELD_WEAPON) {
        if ((p.attacking || p.autoAttack) && p.reloadTicks === 0) this.swing(p);
      } else if (p.attacking) {
        // Only a real click uses an item; auto attack never does.
        const def = ITEMS[p.held];
        if (isBuilding(def)) this.place(p, p.held as ItemIdT);
        else this.eat(p, p.held as ItemIdT);
      }
    }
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
    const healed = Math.min(def.heal ?? 0, p.maxHp - p.hp);
    p.hp += healed;
    if (def.regen) {
      p.regenPerSecond = def.regen;
      p.regenTicks = (def.regenSeconds ?? 0) * TICK_RATE;
    }
    if (healed > 0) this.sendDamageText(p, -healed);
  }

  /**
   * Places a building in front of the player, like moomoo: at the aim angle,
   * just touching the player's body. Every rule is checked here, because the
   * client could send anything.
   */
  private place(p: Player, item: ItemIdT): void {
    const def = ITEMS[item];
    p.held = HELD_WEAPON; // moomoo puts the item away after one use, placed or not
    const scale = def.scale!;
    const dist = PLAYER_RADIUS + scale + 5;
    const x = p.x + Math.cos(p.angle) * dist;
    const y = p.y + Math.sin(p.angle) * dist;

    if (!this.canAfford(p, item)) return this.notice(p, "Not enough resources");
    const mine = this.owned.get(p.id);
    let count = 0;
    for (const s of mine ?? []) if (s.def.group === def.group) count++;
    if (count >= GROUP_LIMITS[def.group]) {
      return this.notice(p, `${GROUP_NAMES[def.group]} limit reached (${GROUP_LIMITS[def.group]})`);
    }
    if (x < scale || y < scale || x > MAP_SIZE - scale || y > MAP_SIZE - scale) return;
    if (y + scale > RIVER_TOP && y - scale < RIVER_BOTTOM) return this.notice(p, "Can't build in the river");
    if (!this.placementFree(p, x, y, scale)) return;

    const id = this.allocStaticId();
    if (id < 0) return;
    this.pay(p, item);
    const s = new Structure(id, item, x, y, p.angle, p.id);
    this.statics[id] = s;
    this.structures.set(id, s);
    this.staticGrid.insert(id, x, y, s.size);
    if (!mine) this.owned.set(p.id, new Set([s]));
    else mine.add(s);
  }

  /** Moomoo's rule: nothing may overlap, and enemy blockers keep a zone clear. */
  private placementFree(p: Player, x: number, y: number, scale: number): boolean {
    const reach = scale + 400; // covers the largest blocker radius
    this.nearby.length = 0;
    this.staticGrid.query(x - reach, y - reach, x + reach, y + reach, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      const d2 = (s.x - x) ** 2 + (s.y - y) ** 2;
      // Trees and bushes count with their trunk, so you can build under the canopy.
      const other = s.radius > 0 ? s.radius : s.size;
      if (d2 < (other + scale) ** 2) return false;
      if (s instanceof Structure && s.def.blockRadius && !this.isAlly(s.ownerId, p) && d2 < (s.def.blockRadius + scale) ** 2) {
        this.notice(p, "An enemy blocker is too close");
        return false;
      }
    }
    return true;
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
    this.staticGrid.remove(s.id, s.x, s.y, s.size);
    this.owned.get(s.ownerId)?.delete(s);
  }

  /**
   * One melee swing. Like moomoo, the hit lands the moment you swing and the
   * weapon then reloads. Everything inside the reach and the arc in front of
   * the player gets hit: resources are gathered, buildings take damage, and
   * other players take damage and knockback.
   */
  private swing(p: Player): void {
    const w = WEAPONS[p.weapon];
    p.reloadTicks = Math.max(1, Math.round(w.reloadMs / DT_MS));
    p.flags |= PlayerFlag.Swing;
    const reach = PLAYER_RADIUS + w.range;
    const halfArc = MELEE_ARC / 2;

    this.nearby.length = 0;
    this.staticGrid.query(p.x - reach, p.y - reach, p.x + reach, p.y + reach, this.nearby);
    for (const id of this.nearby) {
      const s = this.statics[id]!;
      const dx = s.x - p.x;
      const dy = s.y - p.y;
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
        if (st.def.gathers !== undefined) {
          blocked = w.gather === 0;
          if (!blocked) this.gather(p, st.def.gathers, w.gather, 4);
        } else if (st.breakable) {
          st.hp -= w.damage;
          if (st.hp <= 0) this.broken.push(st);
        }
      }
      const msg = encodeStaticHit(this.writer, { id: s.id, angle: toTarget, blocked });
      for (const c of this.connections) if (c.knownStatics.has(s.id)) c.send(msg);
    }

    this.nearby.length = 0;
    this.playerGrid.query(p.x - reach, p.y - reach, p.x + reach, p.y + reach, this.nearby);
    for (const id of this.nearby) {
      const q = this.players.get(id);
      if (!q || q === p || q.hp <= 0) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d - PLAYER_RADIUS > reach) continue;
      const toTarget = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(p.angle, toTarget)) > halfArc) continue;
      q.vx += Math.cos(toTarget) * w.knockback * TICK_RATE * 0.5;
      q.vy += Math.sin(toTarget) * w.knockback * TICK_RATE * 0.5;
      this.damage(q, w.damage, p.name, p);
    }
  }

  private gather(p: Player, material: number, amount: number, xpPerUnit: number): void {
    p.materials[material] += amount;
    this.addXp(p, xpPerUnit * amount);
    p.statsDirty = true;
  }

  private damage(target: Player, amount: number, sourceName: string, source: Player | null): void {
    if (target.hp <= 0) return;
    target.hp -= amount;
    target.lastHitBy = sourceName;
    target.statsDirty = true;
    this.sendDamageText(target, amount);
    if (target.hp <= 0) {
      this.deaths.push(target);
      if (source && source !== target) {
        source.kills++;
        source.statsDirty = true;
      }
    }
  }

  /** Floating numbers, shown to everyone who can see the player. Negative = heal. */
  private sendDamageText(target: Player, amount: number): void {
    const msg = encodeDamageText(this.writer, { x: target.x, y: target.y - PLAYER_RADIUS, amount });
    for (const c of this.connections) if (c.knownPlayers.has(target.id) || c.player === target) c.send(msg);
  }

  private addXp(p: Player, amount: number): void {
    p.xp += this.sandbox ? amount * 10 : amount;
    while (p.xp >= p.maxXp && p.age < MAX_AGE) {
      p.xp -= p.maxXp;
      p.age++;
      p.maxXp = Math.round(p.maxXp * XP_GROWTH);
      grantAgeUp(p);
    }
  }

  /** Phase 5: things that happen over time. */
  private worldSystems(): void {
    // Windmills pay their owner once per second.
    if (this.tickNo % TICK_RATE === 0) {
      for (const s of this.structures.values()) {
        if (!s.def.pps) continue;
        const owner = this.players.get(s.ownerId);
        if (!owner) continue;
        owner.materials[Material.Gold] += s.def.pps;
        owner.statsDirty = true;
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

  /** Phase 6: remove the dead and the destroyed. Death resets everything but your buildings, as in moomoo. */
  private cleanup(): void {
    for (const s of this.broken) this.removeStructure(s);
    this.broken.length = 0;

    for (const p of this.deaths) {
      if (!this.players.delete(p.id)) continue;
      this.padTick.delete(p.id);
      const conn = this.connectionOf(p);
      if (!conn) continue;
      conn.player = null;
      conn.viewX = p.x;
      conn.viewY = p.y;
      conn.send(encodeDied(this.writer, { killer: p.lastHitBy }));
    }
    this.deaths.length = 0;
  }

  /** Hidden traps are only sent to their owner until they catch someone. */
  private visibleTo(s: StaticEntity, conn: Connection): boolean {
    return !(s instanceof Structure) || !s.def.trap || s.revealed || s.ownerId === conn.id;
  }

  /** Phase 7: send every client what it can see. */
  private broadcast(): void {
    for (const conn of this.connections) {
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
        if (!q || q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1) continue;
        this.visiblePlayers.push(q);
        if (!conn.knownPlayers.has(id)) this.newInfos.push(q);
        conn.knownPlayers.set(id, this.tickNo);
      }
      for (const [id, seen] of conn.knownPlayers) if (seen !== this.tickNo) conn.knownPlayers.delete(id);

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

      conn.send(encodeSnapshot(this.writer, this.tickNo, this.newInfos, this.visiblePlayers, this.staticAdds, this.removes));

      if (p && p.statsDirty) {
        conn.send(encodeStats(this.writer, {
          hp: Math.max(0, p.hp), maxHp: p.maxHp, age: p.age, xp: p.xp, maxXp: p.maxXp,
          kills: p.kills, materials: p.materials, items: p.items,
        }));
      }
      if (p && p.upgradesDirty) {
        conn.send(encodeUpgrades(this.writer, { points: p.upgradePoints, options: upgradeOptions(p) }));
      }
    }
    for (const p of this.players.values()) p.statsDirty = p.upgradesDirty = false;

    if (this.tickNo % TICK_RATE === 0) this.sendLeaderboard();
  }

  private sendLeaderboard(): void {
    const top: LeaderboardEntry[] = [...this.players.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((p) => ({ id: p.id, name: p.name, score: p.score }));
    const msg = encodeLeaderboard(this.writer, top);
    for (const c of this.connections) c.send(msg);
  }
}
