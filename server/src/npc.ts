// Computer-controlled players for custom maps (MapDef.npcs). An NPC is an
// ordinary player whose "socket" is this module: every tick it decides what
// keys a person would be holding and writes them into the connection, exactly
// where real input lands. So NPCs walk, swing, shoot and die by the same rules
// as everyone else, and the World needs no special cases for them.
//
// Like animals.ts, this module only decides; it reaches the World through the
// small NpcWorld interface, so maps without NPCs never load it.

import {
  Button, HELD_SECONDARY, HELD_WEAPON, Material, Move, NO_WEAPON, PLAYER_RADIUS, TICK_RATE, WEAPONS, WeaponId,
  randomPointIn, type NpcDef, type Point, type Step,
} from "@upperworld/shared";
import { Connection } from "./connection.ts";
import type { Player } from "./entities.ts";
import type { Tribes } from "./tribes.ts";

/** Close enough to a spot to call it reached. */
const ARRIVE = 35;
/** "back" NPCs remember who hit them (or a tribemate) for this long. */
const GRUDGE_TICKS = 6 * TICK_RATE;
/** Moving less than this per tick while trying to walk counts as stuck. */
const STUCK_SPEED = 1.5;
const STUCK_TICKS = 12;
const SIDESTEP_TICKS = 14;
/** One chat line per second is the server's limit, so a `say` step takes that long. */
const SAY_TICKS = TICK_RATE;

export interface NpcWorld {
  readonly tickNo: number;
  readonly players: ReadonlyMap<number, Player>;
  readonly tribes: Tribes;
  addConnection(conn: Connection): void;
  allied(a: number, b: number): boolean;
  /** The resource or building nearest to (x, y) within `range`, as a circle. */
  staticNear(x: number, y: number, range: number): { x: number; y: number; radius: number } | null;
  /** Takes the nearest animal near (x, y) on a lead, or lets go. */
  toggleLeadNear(p: Player, x: number, y: number): void;
}

class Npc {
  body: Player | null = null;
  step = 0;
  /** Ticks spent on the current step, and a step's own counters. */
  stepTicks = 0;
  patrolIndex = 0;
  patrolLoops = 0;
  wanderTo: Point | null = null;
  wanderTicks = 0;
  gatherSpot: { x: number; y: number; radius: number } | null | undefined = undefined;
  targetId = 0;
  fightFrom: Point = [0, 0];
  respawnTick = -1;
  lastX = 0;
  lastY = 0;
  stuckTicks = 0;
  sidestepTicks = 0;
  sidestepDir = 1;

  constructor(readonly def: NpcDef, readonly conn: Connection) {}
}

export class Npcs {
  readonly list: Npc[] = [];

  constructor(private readonly w: NpcWorld, defs: readonly NpcDef[], private readonly rand: () => number) {
    for (const def of defs) {
      const conn = new Connection(() => {}, () => {});
      conn.isNpc = true;
      w.addConnection(conn);
      conn.pendingJoin = { name: def.name, skin: def.skin ?? 0 };
      this.list.push(new Npc(def, conn));
    }
    // Tribes: the first NPC with a tag founds it, the rest join.
    const founders = new Map<string, Npc>();
    for (const n of this.list) {
      const tag = n.def.tribe;
      if (!tag) continue;
      const founder = founders.get(tag);
      if (!founder) {
        founders.set(tag, n);
        w.tribes.create(n.conn.id, n.def.name, tag);
      } else {
        w.tribes.request(n.conn.id, w.tribes.tribeOf(founder.conn.id)!.name);
        w.tribes.answer(founder.conn.id, n.conn.id, n.def.name, true);
      }
    }
  }

  /** Connection id of the NPC with this name, for building owners. */
  idOf(name: string): number | undefined {
    return this.list.find((n) => n.def.name === name)?.conn.id;
  }

  /** Called at the start of every tick, before inputs are applied. */
  think(): void {
    for (const n of this.list) this.thinkOne(n);
  }

  private thinkOne(n: Npc): void {
    const p = n.conn.player;
    if (!p) {
      // Dead (or not spawned yet): wait, then ask to spawn like a player clicking Play.
      n.body = null;
      if (n.respawnTick < 0) n.respawnTick = this.w.tickNo + Math.round((n.def.respawnSeconds ?? 10) * TICK_RATE);
      if (this.w.tickNo >= n.respawnTick || this.w.tickNo < 2) n.conn.pendingJoin = { name: n.def.name, skin: n.def.skin ?? 0 };
      return;
    }
    if (n.body !== p) this.setup(n, p);
    if (n.def.immortal && p.hp < p.maxHp * 0.3) {
      p.hp = p.maxHp;
      p.statsDirty = true;
    }

    const target = this.pickTarget(n, p);
    if (target) this.fight(n, p, target);
    else this.doRoutine(n, p);
  }

  /** A fresh body: put on the kit and go home. Starts the routine over. */
  private setup(n: Npc, p: Player): void {
    n.body = p;
    n.respawnTick = -1;
    n.step = n.stepTicks = n.patrolIndex = n.patrolLoops = 0;
    n.gatherSpot = undefined;
    n.wanderTo = null;
    n.targetId = 0;
    const k = n.def.kit ?? {};
    if (k.class !== undefined) p.cls = k.class;
    p.primary = k.weapon ?? WeaponId.Fists;
    if (k.bow !== undefined) p.secondary = k.bow;
    p.skins[p.primary] = k.ore ?? 0;
    if (k.bow !== undefined) p.skins[k.bow] = k.ore ?? 0;
    p.hat = k.hat ?? 0;
    n.conn.hat = p.hat;
    p.held = k.useBow && k.bow !== undefined ? HELD_SECONDARY : HELD_WEAPON;
    // Plenty of arrows, and coal for turrets they own.
    for (const m of [Material.Wood, Material.Stone, Material.Iron, Material.Coal]) p.materials[m] = Math.max(p.materials[m], 100000);
    p.x = n.def.home[0];
    p.y = n.def.home[1];
    p.vx = p.vy = 0;
    p.statsDirty = true;
  }

  // ---------------------------------------------------------------- fighting

  private pickTarget(n: Npc, p: Player): Player | null {
    const mode = n.def.fight ?? "never";
    if (mode === "never") return null;
    const range = n.def.fightRange ?? 450;
    const leash = n.def.leash ?? 700;
    const valid = (q: Player | undefined): q is Player =>
      !!q && q.hp > 0 && q !== p && !this.w.allied(p.id, q.id);

    // Keep the current target while it is near enough and we have not run too far.
    const cur = this.w.players.get(n.targetId);
    if (valid(cur) && Math.hypot(cur.x - p.x, cur.y - p.y) < range * 2 &&
      Math.hypot(p.x - n.fightFrom[0], p.y - n.fightFrom[1]) < leash) return cur;
    n.targetId = 0;

    let best: Player | null = null;
    let bestD = range;
    const consider = (q: Player | undefined) => {
      if (!valid(q)) return;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) { best = q; bestD = d; }
    };
    if (mode === "enemies") {
      for (const q of this.w.players.values()) consider(q);
    } else {
      // "back": whoever recently hit this NPC or a tribemate in range.
      for (const q of this.w.players.values()) {
        const hurt = q === p || (this.w.allied(p.id, q.id) && Math.hypot(q.x - p.x, q.y - p.y) < range);
        if (hurt && this.w.tickNo - q.lastAttackedTick < GRUDGE_TICKS) consider(this.w.players.get(q.lastAttackerId));
      }
    }
    if (best) {
      n.targetId = (best as Player).id;
      n.fightFrom = [p.x, p.y];
    }
    return best;
  }

  private fight(n: Npc, p: Player, t: Player): void {
    const dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    const aim = Math.atan2(dy, dx);
    const bow = p.secondary !== NO_WEAPON;
    const useBow = bow && (n.def.kit?.useBow || d > 300 || p.primary === WeaponId.Fists);
    n.conn.pendingSelect = useBow ? HELD_SECONDARY : HELD_WEAPON;
    const reach = useBow ? WEAPONS[p.secondary].range * 0.8 : PLAYER_RADIUS * 2 + WEAPONS[p.primary].range;

    // Melee: close in, then circle the target in and out like a moomoo player.
    // Bow: hold a comfortable distance and strafe.
    const ph = this.w.tickNo / 20 + p.id;
    let gx: number, gy: number;
    if (useBow) {
      const want = Math.min(reach, 420);
      const side = aim + Math.PI + Math.sin(ph * 0.5) * 0.6;
      gx = t.x + Math.cos(side) * want;
      gy = t.y + Math.sin(side) * want;
    } else if (d > 200) {
      gx = t.x; gy = t.y;
    } else {
      const want = 105 + 30 * Math.sin(ph * 1.3);
      const side = aim + Math.PI + (Math.sin(ph * 0.4) > 0 ? 0.9 : -0.9);
      gx = t.x + Math.cos(side) * want;
      gy = t.y + Math.sin(side) * want;
    }
    const move = this.steer(n, p, gx, gy, 20);
    n.conn.input = { move, aim, buttons: d < reach + 30 ? Button.AutoAttack : 0 };
  }

  // ---------------------------------------------------------------- routines

  private doRoutine(n: Npc, p: Player): void {
    const steps = n.def.routine ?? [];
    // Back to normal: put the bow away unless it is the NPC's main weapon.
    const k = n.def.kit;
    n.conn.pendingSelect = k?.useBow && k.bow !== undefined ? HELD_SECONDARY : HELD_WEAPON;
    if (steps.length === 0) {
      this.goTo(n, p, n.def.home, p.angle);
      return;
    }
    const s = steps[n.step % steps.length];
    n.stepTicks++;
    if (this.runStep(n, p, s)) this.nextStep(n);
  }

  private nextStep(n: Npc): void {
    n.step = (n.step + 1) % Math.max(1, n.def.routine?.length ?? 1);
    n.stepTicks = n.patrolIndex = n.patrolLoops = 0;
    n.wanderTo = null;
    n.gatherSpot = undefined;
  }

  /** Plays one tick of a step; returns true when the step is finished. */
  private runStep(n: Npc, p: Player, s: Step): boolean {
    const idle = (aim = p.angle) => { n.conn.input = { move: 0, aim, buttons: 0 }; };

    if ("walk" in s) return this.goTo(n, p, s.walk);

    if ("patrol" in s) {
      if (s.patrol.length === 0) return true;
      if (this.goTo(n, p, s.patrol[n.patrolIndex])) {
        n.patrolIndex++;
        if (n.patrolIndex >= s.patrol.length) {
          n.patrolIndex = 0;
          if (++n.patrolLoops >= (s.times ?? 1)) return true;
        }
      }
      return false;
    }

    if ("wander" in s) {
      if (n.stepTicks > s.seconds * TICK_RATE) return true;
      n.wanderTicks--;
      if (!n.wanderTo || n.wanderTicks <= 0) {
        n.wanderTo = randomPointIn(s.wander, this.rand);
        n.wanderTicks = Math.round((3 + this.rand() * 4) * TICK_RATE);
      }
      // Reach the spot, then loiter there until it is time to pick another.
      if (this.goTo(n, p, n.wanderTo)) idle();
      return false;
    }

    if ("gather" in s) {
      if (n.stepTicks > s.seconds * TICK_RATE) return true;
      if (n.gatherSpot === undefined) n.gatherSpot = this.w.staticNear(s.gather[0], s.gather[1], 200);
      const g = n.gatherSpot;
      if (!g) {
        idle();
        return false;
      }
      // Stand just outside it on the side we came from, then keep hitting it.
      const from = Math.atan2(p.y - g.y, p.x - g.x);
      const stand: Point = [g.x + Math.cos(from) * (g.radius + PLAYER_RADIUS + 15), g.y + Math.sin(from) * (g.radius + PLAYER_RADIUS + 15)];
      const aim = Math.atan2(g.y - p.y, g.x - p.x);
      if (Math.hypot(stand[0] - p.x, stand[1] - p.y) > 60) this.goTo(n, p, stand);
      else n.conn.input = { move: 0, aim, buttons: Button.AutoAttack };
      return false;
    }

    if ("idle" in s) {
      idle(s.face ? Math.atan2(s.face[1] - p.y, s.face[0] - p.x) : p.angle);
      return n.stepTicks >= s.idle * TICK_RATE;
    }

    if ("say" in s) {
      if (n.stepTicks === 1) n.conn.pendingChat = s.say;
      idle();
      return n.stepTicks >= SAY_TICKS;
    }

    if ("lead" in s) {
      this.w.toggleLeadNear(p, s.lead[0], s.lead[1]);
      idle();
      return true;
    }
    return true;
  }

  // ---------------------------------------------------------------- walking

  /** Walks toward a spot; returns true once there. */
  private goTo(n: Npc, p: Player, to: Point, aim?: number): boolean {
    const dx = to[0] - p.x, dy = to[1] - p.y;
    if (Math.hypot(dx, dy) < ARRIVE) {
      n.conn.input = { move: 0, aim: aim ?? p.angle, buttons: 0 };
      return true;
    }
    const move = this.steer(n, p, to[0], to[1], 10);
    n.conn.input = { move, aim: aim ?? Math.atan2(dy, dx), buttons: 0 };
    return false;
  }

  /**
   * Arrow keys toward (x, y). NPCs walk in straight lines; if something
   * blocks them they sidestep for a moment and try again, which gets them
   * round a tree or a house corner. Long detours belong in the routine as
   * extra `walk` or `patrol` points.
   */
  private steer(n: Npc, p: Player, x: number, y: number, dead: number): number {
    let dx = x - p.x, dy = y - p.y;
    const moved = Math.hypot(p.x - n.lastX, p.y - n.lastY);
    n.lastX = p.x;
    n.lastY = p.y;
    if (n.sidestepTicks > 0) {
      n.sidestepTicks--;
      [dx, dy] = [-dy * n.sidestepDir, dx * n.sidestepDir];
    } else if (Math.hypot(dx, dy) > dead && moved < STUCK_SPEED) {
      if (++n.stuckTicks > STUCK_TICKS) {
        n.stuckTicks = 0;
        n.sidestepTicks = SIDESTEP_TICKS;
        n.sidestepDir = this.rand() < 0.5 ? 1 : -1;
      }
    } else {
      n.stuckTicks = 0;
    }
    let m = 0;
    // Press a key for an axis that matters: a big share of the way, or far
    // enough off (a river current pushing sideways) that it needs fixing.
    const big = Math.max(Math.abs(dx), Math.abs(dy));
    const press = (d: number) => d > dead && (d > big * 0.4 || d > 50);
    if (press(dx)) m |= Move.Right;
    if (press(-dx)) m |= Move.Left;
    if (press(dy)) m |= Move.Down;
    if (press(-dy)) m |= Move.Up;
    return m;
  }
}
