// The whole game state and the rules that advance it. World.tick() is the
// "while (true)" body of an olympiad simulation: read inputs, advance by one
// fixed dt, write the output. It never looks at the wall clock; loop.ts calls it
// 20 times per second.

import {
  APPLE, BinaryWriter, Biome, Button, DT, DT_MS, HeldItem, MAP_SIZE, MAX_NAME_LENGTH,
  MELEE_ARC, Move, PLAYER_ACCEL, PLAYER_RADIUS, PLAYER_SPEED, PlayerFlag, RESOURCES,
  RIVER_CURRENT, RIVER_SPEED_MULT, SKIN_COLORS, SNOW_SPEED_MULT, TICK_RATE, VIEW_HEIGHT, VIEW_WIDTH,
  WEAPONS, XP_GROWTH, angleDiff, biomeAt, clamp, encodeDamageText, encodeDied, encodeLeaderboard,
  encodeResourceHit, encodeSnapshot, encodeStats, encodeWelcome,
  type JoinMsg, type LeaderboardEntry,
} from "@upperworld/shared";
import type { Connection } from "./connection.ts";
import { Player, Resource } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";
import { generateResources } from "./worldgen.ts";

/** Grid cell size: about four player diameters (see "Spatial partitioning" in the plan). */
const CELL_SIZE = 280;
/** Extra room around the screen when deciding what a client can see, so things appear before they reach the edge. */
const VIEW_MARGIN = 200;
const MAX_AGE = 100;
/** Collision passes per tick; a few passes settle crowds without jitter. */
const COLLISION_PASSES = 2;

export class World {
  tickNo = 0;
  readonly connections = new Set<Connection>();
  readonly players = new Map<number, Player>();
  readonly resources: Resource[];

  /** Never-moving things. Filled once at start; later, buildings add and remove themselves. */
  private readonly staticGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);
  /** Moving things. Cleared and refilled every tick, which is cheap for a few hundred movers. */
  private readonly playerGrid = new SpatialGrid(MAP_SIZE, CELL_SIZE);

  private nextPlayerId = 1;
  private readonly rand: () => number;
  /** Reused for every outgoing message; finish() copies the bytes out. */
  private readonly writer = new BinaryWriter(4096);

  // Scratch arrays, reused every tick instead of allocated (no GC pressure).
  private readonly nearby: number[] = [];
  private readonly visiblePlayers: Player[] = [];
  private readonly newInfos: Player[] = [];
  private readonly staticAdds: Resource[] = [];
  private readonly removes: number[] = [];
  private readonly deaths: Player[] = [];

  constructor(seed = 1337) {
    this.resources = generateResources(seed);
    for (const r of this.resources) this.staticGrid.insert(r.id, r.x, r.y, r.size);
    // Spawn points use their own sequence so they do not depend on the map's.
    let s = seed ^ 0x9e3779b9;
    this.rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  }

  // ------------------------------------------------------------------ connections

  addConnection(conn: Connection): void {
    this.connections.add(conn);
  }

  removeConnection(conn: Connection): void {
    this.connections.delete(conn);
    if (conn.player) this.players.delete(conn.player.id);
    conn.player = null;
  }

  private connectionOf(player: Player): Connection | undefined {
    for (const c of this.connections) if (c.player === player) return c;
    return undefined;
  }

  // ------------------------------------------------------------------ the tick

  tick(): void {
    this.tickNo++;
    this.applyInputs();
    this.movePlayers();
    this.rebuildPlayerGrid();
    this.resolveCollisions();
    this.combat();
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
      if (!p) continue;
      p.flags = 0;
      p.move = conn.input.move;
      p.angle = conn.input.aim;
      p.attacking = (conn.input.buttons & Button.Attack) !== 0;
      p.autoAttack = (conn.input.buttons & Button.AutoAttack) !== 0;
      if (conn.pendingSelect !== null) {
        const item = conn.pendingSelect;
        // Moomoo's Q: pressing the food key again puts it away.
        if (item === HeldItem.Apple) p.held = p.held === HeldItem.Apple ? HeldItem.Weapon : HeldItem.Apple;
        else if (item === HeldItem.Weapon) p.held = HeldItem.Weapon;
        conn.pendingSelect = null;
      }
    }
  }

  private spawn(conn: Connection, join: JoinMsg): void {
    // Validate everything: the client is untrusted.
    const name = join.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH) || "unknown";
    const skin = clamp(join.skin | 0, 0, SKIN_COLORS.length - 1);
    const p = new Player(this.allocPlayerId(), name, skin);
    this.findSpawnPoint(p);
    this.players.set(p.id, p);
    conn.player = p;
    conn.send(encodeWelcome(this.writer, { playerId: p.id, mapSize: MAP_SIZE, tickRate: TICK_RATE }));
  }

  /**
   * Ids come from a wrapping counter rather than reusing the slot of whoever
   * left, so a client never mistakes a new player for an old one with the same id.
   */
  private allocPlayerId(): number {
    while (this.players.has(this.nextPlayerId)) this.nextPlayerId = (this.nextPlayerId % 65535) + 1;
    const id = this.nextPlayerId;
    this.nextPlayerId = (this.nextPlayerId % 65535) + 1;
    return id;
  }

  /** A random free spot in the grassland, as in moomoo. */
  private findSpawnPoint(p: Player): void {
    for (let attempt = 0; attempt < 50; attempt++) {
      const x = 400 + this.rand() * (MAP_SIZE - 800);
      const y = 3000 + this.rand() * (MAP_SIZE - 6000);
      if (biomeAt(y) !== Biome.Grassland) continue;
      this.nearby.length = 0;
      this.staticGrid.query(x - 150, y - 150, x + 150, y + 150, this.nearby);
      const blocked = this.nearby.some((id) => {
        const r = this.resources[id];
        const min = r.radius + PLAYER_RADIUS + 20;
        return (r.x - x) ** 2 + (r.y - y) ** 2 < min * min;
      });
      if (!blocked) {
        p.x = x;
        p.y = y;
        return;
      }
    }
    p.x = MAP_SIZE / 2;
    p.y = MAP_SIZE / 3;
  }

  /** Phase 2: integrate velocity from input and biome. */
  private movePlayers(): void {
    for (const p of this.players.values()) {
      let dx = 0;
      let dy = 0;
      if (p.move & Move.Up) dy -= 1;
      if (p.move & Move.Down) dy += 1;
      if (p.move & Move.Left) dx -= 1;
      if (p.move & Move.Right) dx += 1;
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

      p.x += p.vx * DT;
      p.y += p.vy * DT;
      if (biome === Biome.River) p.x += RIVER_CURRENT * DT;

      p.x = clamp(p.x, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
      p.y = clamp(p.y, PLAYER_RADIUS, MAP_SIZE - PLAYER_RADIUS);
    }
  }

  private rebuildPlayerGrid(): void {
    this.playerGrid.clear();
    for (const p of this.players.values()) this.playerGrid.insert(p.id, p.x, p.y, PLAYER_RADIUS);
  }

  /** Phase 3: push players out of resources and out of each other. */
  private resolveCollisions(): void {
    for (let pass = 0; pass < COLLISION_PASSES; pass++) {
      for (const p of this.players.values()) {
        // Against static nodes: only the player moves.
        this.nearby.length = 0;
        this.staticGrid.query(p.x - PLAYER_RADIUS, p.y - PLAYER_RADIUS, p.x + PLAYER_RADIUS, p.y + PLAYER_RADIUS, this.nearby);
        for (const id of this.nearby) {
          const r = this.resources[id];
          const dx = p.x - r.x;
          const dy = p.y - r.y;
          const min = PLAYER_RADIUS + r.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.0001;
          const push = min - d;
          p.x += (dx / d) * push;
          p.y += (dy / d) * push;
          const sting = RESOURCES[r.kind].touchDamage;
          if (sting > 0 && this.tickNo - p.lastStingTick >= TICK_RATE) {
            p.lastStingTick = this.tickNo;
            this.damage(p, sting, "a cactus", null);
          }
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

  /** Phase 4: swings, gathering, eating. */
  private combat(): void {
    for (const p of this.players.values()) {
      if (p.reloadTicks > 0) p.reloadTicks--;
      if (p.hp <= 0) continue;
      if (p.held === HeldItem.Weapon) {
        if ((p.attacking || p.autoAttack) && p.reloadTicks === 0) this.swing(p);
      } else if (p.held === HeldItem.Apple && p.attacking) {
        // Only a real click eats; auto-attack never uses items.
        this.eat(p);
      }
    }
  }

  private eat(p: Player): void {
    for (const c of APPLE.cost) if (p.materials[c.material] < c.amount) return;
    for (const c of APPLE.cost) p.materials[c.material] -= c.amount;
    const healed = Math.min(APPLE.heal, p.maxHp - p.hp);
    p.hp += healed;
    p.held = HeldItem.Weapon;
    p.statsDirty = true;
    if (healed > 0) this.sendDamageText(p, -healed);
  }

  /**
   * One melee swing. Like moomoo, the hit lands the moment you swing and the
   * weapon then reloads. Everything inside the reach and the arc in front of
   * the player gets hit: all resources (gathered) and all other players.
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
      const r = this.resources[id];
      const dx = r.x - p.x;
      const dy = r.y - p.y;
      if (Math.sqrt(dx * dx + dy * dy) - r.radius > reach) continue;
      const toTarget = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(p.angle, toTarget)) > halfArc) continue;

      const def = RESOURCES[r.kind];
      const blocked = w.gather === 0 || w.toolTier < def.toolTier;
      if (!blocked) {
        p.materials[def.gives] += w.gather;
        this.addXp(p, def.xp * w.gather);
        p.statsDirty = true;
      }
      const msg = encodeResourceHit(this.writer, { id: r.id, angle: toTarget, blocked });
      for (const c of this.connections) if (c.knownStatics.has(r.id)) c.send(msg);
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

  private damage(target: Player, amount: number, sourceName: string, source: Player | null): void {
    if (target.hp <= 0) return;
    target.hp -= amount;
    target.lastHitBy = sourceName;
    target.statsDirty = true;
    this.sendDamageText(target, amount);
    if (target.hp <= 0) {
      this.deaths.push(target);
      if (source) {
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
    p.xp += amount;
    while (p.xp >= p.maxXp && p.age < MAX_AGE) {
      p.xp -= p.maxXp;
      p.age++;
      p.maxXp = Math.round(p.maxXp * XP_GROWTH);
      // Milestone 7 sends the age's item or class choice here.
    }
  }

  /** Phase 6: remove the dead. Death resets everything, as in moomoo. */
  private cleanup(): void {
    for (const p of this.deaths) {
      if (!this.players.delete(p.id)) continue;
      const conn = this.connectionOf(p);
      if (!conn) continue;
      conn.player = null;
      conn.viewX = p.x;
      conn.viewY = p.y;
      conn.send(encodeDied(this.writer, { killer: p.lastHitBy }));
    }
    this.deaths.length = 0;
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

      // Statics: only what entered or left view since last tick.
      this.staticAdds.length = 0;
      this.removes.length = 0;
      this.nearby.length = 0;
      this.staticGrid.query(x0, y0, x1, y1, this.nearby);
      for (const id of this.nearby) {
        if (!conn.knownStatics.has(id)) this.staticAdds.push(this.resources[id]);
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
          kills: p.kills, materials: p.materials,
        }));
      }
    }
    for (const p of this.players.values()) p.statsDirty = false;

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
