// Everything the client knows about the world, plus the interpolation that
// turns 20 snapshots per second into smooth motion.
//
// Timeline: the server stamps each snapshot with its tick. We estimate "what
// tick is it on the server right now", then draw the world INTERP_DELAY_MS in
// the past, blending between the two snapshots around that moment.

import {
  BASE_MAX_XP, ClassId, DT_MS, GROUP_LIMITS, HELD_WEAPON, INTERP_DELAY_MS, MATERIAL_COUNT, NO_STATIC,
  NO_WEAPON, PLAYER_MAX_HP, PlayerFlag, STARTING_ITEMS, STRUCTURE_KIND_BASE, VIEW_HEIGHT, VIEW_WIDTH, WeaponId, lerp, lerpAngle,
  type AnimalState, type LeaderboardEntry, type PlayerState, type ProjectileAddMsg, type SnapshotMsg, type StatsMsg,
  type UpgradesMsg, pointInPolygon, type TribeInfo, type AbilityMsg, type GoalMsg, type MarkMsg,
  MapFeature, darkness,
} from "@upperworld/shared";
import { bus } from "./bus.ts";
import { PREDICTION } from "./config.ts";
import { Predictor } from "./predict.ts";

export interface StaticObject {
  id: number;
  /** Resource kind, or STRUCTURE_KIND_BASE + ItemId for a building. */
  kind: number;
  x: number;
  y: number;
  size: number;
  angle: number;
  ownerId: number;
  /** Per-object state from the server, e.g. a farm plot's growth stage. */
  state: number;
  /** Building health, 0 to 100; UNBREAKABLE (255) for nature and unbreakable things. */
  hpPercent: number;
  /** performance.now() when it appeared, and whether it was built just then (for the pop-in animation). */
  born: number;
  /** Wiggle when hit: direction and the time it started (performance.now()). */
  wiggleAngle: number;
  wiggleStart: number;
  /** performance.now() when its health last dropped, to show its bar for a while. */
  hurtAt?: number;
}

/** A player as drawn this frame (interpolated). */
export interface RenderPlayer {
  id: number;
  x: number;
  y: number;
  angle: number;
  hpPercent: number;
  weapon: number;
  held: number;
  cls: number;
  weaponSkin: number;
  hat: number;
  name: string;
  skin: number;
  /** PlayerFlag bits: protected, slowed, poisoned, hidden, in an ability. */
  flags: number;
  age: number;
  /** Server time (ms) this player was last hurt, for the flash; -1e9 for never. */
  hurtTime: number;
  /** Server time (ms) of this player's most recent swing, and which hand. */
  swingTime: number;
  swingHand: number;
  /** Whether that swing hit something: a miss turns the player further round. */
  swingHit: boolean;
}

interface BufferedSnapshot {
  tick: number;
  players: Map<number, PlayerState>;
  animals: Map<number, AnimalState>;
}

/** An animal as drawn this frame (interpolated). */
export interface RenderAnimal {
  id: number;
  kind: number;
  x: number;
  y: number;
  angle: number;
  hpPercent: number;
  leaderId: number;
  /** A boss's BossAction, for its tells. */
  action: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
}

/** An arrow in flight. The server told us once where and when it was fired; we move it. */
export interface ProjectileObject {
  x: number;
  y: number;
  angle: number;
  speed: number;
  kind: number;
  /** Server time (ms) it was fired. */
  start: number;
  /** Distance after which it disappears: its range, or where the server says it hit. */
  stopAt: number;
}

const MAX_BUFFERED = 40;

/** A settlement room from the server: floor and roof polygon. */
export interface Room {
  id: number;
  ownerId: number;
  roofed: boolean;
  points: number[];
  /** Bounding box, so off-screen rooms are skipped without looking at their corners. */
  minX: number; minY: number; maxX: number; maxY: number;
}

export function makeRoom(id: number, ownerId: number, roofed: boolean, points: number[]): Room {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  return { id, ownerId, roofed, points, minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Is (x, y) inside this room? The box test first, since it rules out almost every room. */
export function inRoom(r: Room, x: number, y: number): boolean {
  return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY && pointInPolygon(x, y, r.points);
}

export class GameState {
  myId: number | null = null;
  alive = false;
  /** Settlement rooms, all of them (the server sends every one). */
  readonly rooms = new Map<number, Room>();
  /** Every tribe, and each player's tribe name for the "[tag] name" label. */
  tribes: TribeInfo[] = [];
  readonly tribeOf = new Map<number, TribeInfo>();
  /** Chat bubbles by player id; each shows until `until` (performance.now()). */
  readonly chat = new Map<number, { text: string; until: number }>();
  /** Where your tribemates are, flat [x, y, ...], for the minimap. */
  allies: number[] = [];
  /** The map's coastline, flat [x, y, ...]; empty on moomoo's map (no sea). */
  coast: number[] = [];
  /** MapFeature bits: which arenas this map has, and whether it has roads. */
  features = 0;
  /** Minimap marks by id, with when each one goes (performance.now()). */
  readonly marks = new Map<number, MarkMsg & { until: number }>();
  ability: AbilityMsg & { readyAt: number } = { id: 0, cooldownMs: 0, leftMs: 0, readyAt: 0 };
  goal: GoalMsg = { index: 0, progress: 0, done: false };

  /** Your own player, drawn ahead of the server's answer (predict.ts). */
  readonly predictor = new Predictor(this);

  private readonly snapshots: BufferedSnapshot[] = [];
  private readonly infos = new Map<number, { name: string; skin: number }>();
  private readonly swings = new Map<number, { time: number; hand: number; hit: boolean }>();
  private readonly hurts = new Map<number, number>();
  readonly statics = new Map<number, StaticObject>();
  readonly projectiles = new Map<number, ProjectileObject>();
  readonly texts: FloatingText[] = [];

  stats: StatsMsg = {
    hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP, age: 1, xp: 0, maxXp: BASE_MAX_XP, kills: 0,
    materials: new Array<number>(MATERIAL_COUNT).fill(0),
    items: [...STARTING_ITEMS],
    primary: WeaponId.Fists, secondary: NO_WEAPON, cls: ClassId.None,
    placed: new Array<number>(GROUP_LIMITS.length).fill(0),
    skins: [], perks: [], score: 0, streak: 0, rested: 0,
  };
  upgrades: UpgradesMsg = { points: 0, options: [] };
  leaderboard: LeaderboardEntry[] = [];
  /** The ItemId the local player holds (or HELD_WEAPON); mirrors the server. */
  held: number = HELD_WEAPON;

  /**
   * performance.now() minus server time. Estimated from the earliest-arriving
   * snapshots: a late packet only makes the sample bigger, so the minimum is
   * the best guess. It is allowed to creep up slowly in case latency grows.
   */
  private clockOffset: number | null = null;

  onSnapshot(s: SnapshotMsg): void {
    const sample = performance.now() - s.tick * DT_MS;
    if (this.clockOffset === null || sample < this.clockOffset) this.clockOffset = sample;
    else this.clockOffset += (sample - this.clockOffset) * 0.002;

    for (const info of s.playerInfos) this.infos.set(info.id, { name: info.name, skin: info.skin });

    const players = new Map<number, PlayerState>();
    for (const p of s.players) {
      players.set(p.id, p);
      if (p.flags & PlayerFlag.Swing) {
        const prev = this.swings.get(p.id);
        this.swings.set(p.id, { time: s.tick * DT_MS, hand: prev ? 1 - prev.hand : 0, hit: (p.flags & PlayerFlag.SwingHit) !== 0 });
        bus.emit("swing", { id: p.id, weapon: p.weapon, x: p.x, y: p.y, mine: p.id === this.myId });
      }
      const before = this.snapshots[this.snapshots.length - 1]?.players.get(p.id);
      if (before && p.hpPercent < before.hpPercent) this.hurts.set(p.id, s.tick * DT_MS);
      if (p.id === this.myId) this.held = p.held;
    }
    const animals = new Map<number, AnimalState>();
    for (const a of s.animals) animals.set(a.id, a);
    this.snapshots.push({ tick: s.tick, players, animals });
    if (this.snapshots.length > MAX_BUFFERED) this.snapshots.shift();

    const now = performance.now();
    const first = this.snapshots.length === 1;
    for (const a of s.staticAdds) {
      const old = this.statics.get(a.id);
      const obj: StaticObject = { ...a, born: old ? old.born : -1e9, wiggleAngle: old?.wiggleAngle ?? 0, wiggleStart: old?.wiggleStart ?? -1e9,
        hurtAt: old && a.hpPercent < old.hpPercent ? now : old?.hurtAt };
      this.statics.set(a.id, obj);
      // Something appearing well inside the screen was just built; at the edge it only scrolled into view.
      const me = this.myId === null ? undefined : players.get(this.myId);
      if (!old && !first && a.kind >= STRUCTURE_KIND_BASE && me
        && Math.abs(a.x - me.x) < VIEW_WIDTH / 2 && Math.abs(a.y - me.y) < VIEW_HEIGHT / 2) {
        obj.born = now;
        bus.emit("built", obj);
      }
    }
    for (const id of s.staticRemoves) this.statics.delete(id);
    if (PREDICTION) this.predictor.onSnapshot(s.tick, s.players, s.animals);
  }

  /** Server time we are drawing, in ms. */
  renderTime(): number {
    if (this.clockOffset === null) return 0;
    return performance.now() - this.clockOffset - INTERP_DELAY_MS;
  }

  /**
   * The two buffered snapshots around renderTime() and how far between them
   * we are (0 to 1). If we ran out of snapshots (lag), hold the newest rather
   * than guessing where things went.
   */
  private bracket(): { a: BufferedSnapshot; b: BufferedSnapshot; f: number } | null {
    const n = this.snapshots.length;
    if (n === 0) return null;
    const t = this.renderTime() / DT_MS; // in ticks, fractional

    // Find a, b with a.tick <= t < b.tick.
    let a = this.snapshots[n - 1];
    let b = a;
    for (let i = n - 2; i >= 0; i--) {
      if (this.snapshots[i].tick <= t) {
        a = this.snapshots[i];
        b = this.snapshots[i + 1];
        break;
      }
      a = b = this.snapshots[i];
    }
    const span = b.tick - a.tick;
    const f = span > 0 ? Math.min(1, Math.max(0, (t - a.tick) / span)) : 0;
    return { a, b, f };
  }

  /** All animals as they were at renderTime(). */
  interpolatedAnimals(out: RenderAnimal[]): RenderAnimal[] {
    out.length = 0;
    const br = this.bracket();
    if (!br) return out;
    const { a, b, f } = br;
    for (const ab of b.animals.values()) {
      const aa = a.animals.get(ab.id) ?? ab;
      out.push({
        id: ab.id, kind: ab.kind,
        x: lerp(aa.x, ab.x, f), y: lerp(aa.y, ab.y, f), angle: lerpAngle(aa.angle, ab.angle, f),
        hpPercent: ab.hpPercent, leaderId: ab.leaderId, action: ab.action,
      });
    }
    return out;
  }

  /** All players as they were at renderTime(), blended between snapshots. */
  interpolatedPlayers(out: RenderPlayer[]): RenderPlayer[] {
    out.length = 0;
    const br = this.bracket();
    if (!br) return out;
    const { a, b, f } = br;

    for (const pb of b.players.values()) {
      const pa = a.players.get(pb.id) ?? pb;
      const info = this.infos.get(pb.id);
      const swing = this.swings.get(pb.id);
      out.push({
        id: pb.id,
        x: lerp(pa.x, pb.x, f),
        y: lerp(pa.y, pb.y, f),
        angle: lerpAngle(pa.angle, pb.angle, f),
        hpPercent: pb.hpPercent,
        weapon: pb.weapon,
        held: pb.held,
        cls: pb.cls,
        weaponSkin: pb.weaponSkin,
        hat: pb.hat,
        name: info?.name ?? "",
        skin: info?.skin ?? 0,
        flags: pb.flags,
        age: pb.age,
        hurtTime: this.hurts.get(pb.id) ?? -1e9,
        swingTime: swing?.time ?? -1e9,
        swingHand: swing?.hand ?? 0,
        swingHit: swing?.hit ?? true,
      });
    }
    const me = this.predictor.active ? out.find((p) => p.id === this.myId) : undefined;
    if (me) {
      me.x = this.predictor.x;
      me.y = this.predictor.y;
      me.angle = this.predictor.aim;
    }
    return out;
  }

  /** How dark it is right now, 0 (day) to 1 (night). */
  darkness(): number {
    return this.clockOffset === null ? 0 : darkness(this.renderTime() / DT_MS);
  }

  hasFeature(bit: (typeof MapFeature)[keyof typeof MapFeature]): boolean {
    return (this.features & bit) !== 0;
  }

  onProjectileAdd(m: ProjectileAddMsg): void {
    bus.emit("shot", { x: m.x, y: m.y, angle: m.angle, kind: m.kind });
    this.projectiles.set(m.id, {
      x: m.x, y: m.y, angle: m.angle, speed: m.speed, kind: m.kind, start: m.tick * DT_MS, stopAt: m.range,
    });
    // Turn the turret that fired toward its target.
    if (m.turretId !== NO_STATIC) {
      const t = this.statics.get(m.turretId);
      if (t) t.angle = m.angle;
    }
  }

  onProjectileRemove(id: number, traveled: number): void {
    const p = this.projectiles.get(id);
    if (p) p.stopAt = Math.min(p.stopAt, traveled);
  }

  /** Damage (white, red on yourself) or healing (green, negative amount) number. */
  addDamageText(x: number, y: number, amount: number): void {
    const me = this.myId === null ? undefined : this.snapshots[this.snapshots.length - 1]?.players.get(this.myId);
    const mine = !!me && Math.hypot(me.x - x, me.y - y) < 60;
    this.addText(x, y, String(Math.abs(amount)), amount < 0 ? "#8ecc51" : mine ? "#ff8a7a" : "#fff");
    bus.emit("damage", { x, y, amount, mine });
  }

  addText(x: number, y: number, text: string, color: string): void {
    this.texts.push({ x, y, text, color, born: performance.now() });
  }

  /** Forget everything about the world, e.g. after the socket drops. */
  setTribes(tribes: TribeInfo[]): void {
    this.tribes = tribes;
    this.tribeOf.clear();
    for (const t of tribes) for (const m of t.members) this.tribeOf.set(m.id, t);
    if (this.myId === null || !this.tribeOf.has(this.myId)) this.allies = [];
  }

  /** Same side as you: yourself, or a tribemate. */
  isAlly(id: number): boolean {
    if (id === this.myId) return true;
    const t = this.myId === null ? undefined : this.tribeOf.get(this.myId);
    return t !== undefined && this.tribeOf.get(id) === t;
  }

  reset(): void {
    this.predictor.reset();
    this.chat.clear();
    this.allies = [];
    this.coast = [];
    this.features = 0;
    this.marks.clear();
    this.hurts.clear();
    this.snapshots.length = 0;
    this.statics.clear();
    this.projectiles.clear();
    this.rooms.clear();
    this.infos.clear();
    this.swings.clear();
    this.clockOffset = null;
    this.myId = null;
    this.alive = false;
  }
}
