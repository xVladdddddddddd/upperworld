// Animal behaviour: where each animal wants to go this tick, and when it
// bites. The World owns movement, collisions and damage; this module only
// decides. It talks to the World through the small AnimalWorld interface, like
// passing a callback struct in C++, so animals can be switched off (World
// option `animals: false`) or reworked without touching the rest of the game.

import {
  onBridge, ANIMALS, Behavior, BossAction, Biome, DT, DT_MS, MAP_SIZE, PLAYER_RADIUS, PLAYER_SPEED, RIVER_CURRENT, RIVER_SPEED_MULT,
  SNOW_END, DESERT_START, TICK_RATE, biomeAt,
  RULES,
  type AnimalKindT, type ChargeDef, type SwingDef,
} from "@upperworld/shared";
import { Animal, AnimalState, type Player } from "./entities.ts";

/** Skittish animals bolt when a player comes this close. */
const SCARE_RANGE = 220;
const FLEE_TICKS = 3 * TICK_RATE;
/** A neutral animal holds a grudge this long. */
const GRUDGE_TICKS = 8 * TICK_RATE;
/** Hostile animals give up when you get this much further than they can see. */
const GIVE_UP_FACTOR = 1.6;
/** A led animal walks to within this gap of its leader, and the rope snaps past LEAD_BREAK. */
const LEAD_GAP = 60;
export const LEAD_BREAK = 600;
/** Pick up a lead from this far (edge to edge). */
export const LEAD_REACH = 120;
const TURN = 0.3;
const ACCEL = 0.25;
/** A charging boss swings round this much faster while it aims. */
const AIM_TURN = 0.55;
/** A leashed boss strolls back toward its spawn once it wanders this far away. */
const HOME_WANDER = 250;
/** Hits count toward fleeAfterHits only if they land within this window. */
const HIT_WINDOW_TICKS = 2 * TICK_RATE;
/** A predator that gave up a chase ignores everyone for this long. */
const CALM_TICKS = 6 * TICK_RATE;
/** After a charge a boss walks at least this long before it can charge again. */
const CHARGE_COOLDOWN_TICKS = TICK_RATE;

export interface AnimalWorld {
  readonly tickNo: number;
  rand(): number;
  readonly players: ReadonlyMap<number, Player>;
  /** Nearest living player within `range`, or null. `prey`: skips anyone a predator leaves alone (just spawned, hidden, Bull Mask, below `minAge`). */
  nearestPlayer(x: number, y: number, range: number, prey?: boolean, minAge?: number): Player | null;
  /** Predators see this much further at night. */
  readonly aggroMult: number;
  /** An animal bit or rammed a player. */
  animalAttack(a: Animal, target: Player): void;
  /** A Brute's swipe lands: hit every player and building in the arc in front of it. */
  bossSwing(a: Animal): void;
  /** A Brute's ice ring lands around it. */
  bossNova(a: Animal): void;
}

/**
 * Animals spawn in their own biome but then roam the whole map, as in moomoo.
 * Set this to true to keep each kind in its biome (grassland animals could
 * still wade the river, and a led animal goes anywhere).
 */
export const STAY_IN_BIOME = false;

/** The band of map an animal of this biome may wander in. */
export function homeBand(biome: number): [number, number] {
  if (!STAY_IN_BIOME) return [0, MAP_SIZE];
  if (biome === Biome.Snow) return [0, SNOW_END];
  if (biome === Biome.Desert) return [DESERT_START, MAP_SIZE];
  return [SNOW_END, DESERT_START];
}

export function createAnimal(id: number, kind: AnimalKindT, x: number, y: number, rand: () => number): Animal {
  const def = ANIMALS[kind];
  const [minY, maxY] = homeBand(def.biome);
  return new Animal(id, kind, x, y, minY + def.radius, maxY - def.radius, def.hp, rand() * Math.PI * 2);
}

/** Called by the World when something hurt the animal. */
export function onAnimalHurt(a: Animal, attacker: Player | null, fromX: number, fromY: number, tick: number): void {
  const def = ANIMALS[a.kind];
  a.lastFightTick = tick;
  if (def.behavior === Behavior.Still) return;
  if (def.fleeAfterHits && attacker) {
    // Moomoo's MOOFIE: a quick flurry of hits sends it running.
    if (tick - a.recentHitsTick > HIT_WINDOW_TICKS) {
      a.recentHits = 0;
      a.recentHitsTick = tick;
    }
    if (++a.recentHits >= def.fleeAfterHits) {
      a.recentHits = 0;
      a.state = AnimalState.Flee;
      a.fleeX = fromX;
      a.fleeY = fromY;
      a.timer = FLEE_TICKS;
      return;
    }
  }
  if (def.behavior === Behavior.Neutral || def.behavior === Behavior.Hostile || def.behavior === Behavior.Charger || def.behavior === Behavior.Brute) {
    if (attacker && !outsideLeash(a, attacker)) {
      a.state = AnimalState.Chase;
      a.targetId = attacker.id;
      a.timer = GRUDGE_TICKS;
    }
    return;
  }
  a.state = AnimalState.Flee;
  a.fleeX = fromX;
  a.fleeY = fromY;
  a.timer = FLEE_TICKS;
}

/** Decides this tick's velocity and attacks. */
export function thinkAnimal(a: Animal, w: AnimalWorld): void {
  const def = ANIMALS[a.kind];
  if (a.attackTicks > 0) a.attackTicks--;
  if (a.timer > 0) a.timer--;

  if (def.behavior === Behavior.Still) return steer(a, a.angle, 0);
  if (def.charge && a.action !== BossAction.None) return thinkCharge(a, w, def.charge);
  if (def.swing && a.action !== BossAction.None) return thinkSwing(a, w, def.swing);

  let speed = 0;
  let dir = a.angle;

  const leader = a.leaderId ? w.players.get(a.leaderId) : undefined;
  if (a.leaderId && !leader) a.leaderId = 0;

  if (leader) {
    const dx = leader.x - a.x;
    const dy = leader.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > def.radius + PLAYER_RADIUS + LEAD_GAP) {
      dir = Math.atan2(dy, dx);
      // Keeps up with a walking player, as the design doc asks.
      speed = Math.max(def.walkSpeed, PLAYER_SPEED * 1.05);
    }
  } else if (a.state === AnimalState.Chase) {
    const t = w.players.get(a.targetId);
    const giveUp = def.behavior === Behavior.Neutral ? a.timer === 0 : !t || dist(a, t) > def.aggroRange * w.aggroMult * GIVE_UP_FACTOR;
    if (t && (outsideLeash(a, t) || outsideLeash(a, a))) {
      a.state = AnimalState.ReturnHome;
      a.targetId = 0;
    } else if (!t || t.hp <= 0 || giveUp) {
      startWander(a, w);
    } else if (!a.leash && RULES.predatorPatienceSeconds > 0 && w.tickNo - a.lastFightTick > RULES.predatorPatienceSeconds * TICK_RATE) {
      // You outran it: it loses interest for a while instead of following you across the map.
      startWander(a, w);
      a.calmUntil = w.tickNo + CALM_TICKS;
    } else {
      const d = dist(a, t);
      dir = Math.atan2(t.y - a.y, t.x - a.x);
      speed = def.runSpeed;
      const touching = d < def.radius + PLAYER_RADIUS + 12;
      // Up close it swipes with its horns; from a few steps away it charges.
      if (def.charge && a.attackTicks === 0 && d < def.charge.range && d > def.radius + PLAYER_RADIUS + 60) {
        // Plant the hooves and line up the charge.
        a.action = BossAction.Aim;
        a.actionTicks = ticks(def.charge.aimMs);
        speed = 0;
      } else if (def.swing && a.attackTicks === 0 && d - def.radius - PLAYER_RADIUS < def.swing.range) {
        a.action = BossAction.Aim;
        a.actionTicks = ticks(def.swing.aimMs);
        speed = 0;
      } else if (touching) {
        speed = 0; // already touching: bite instead of pushing
        if (a.attackTicks === 0) {
          a.attackTicks = Math.round(def.attackMs / DT_MS);
          a.lastFightTick = w.tickNo;
          w.animalAttack(a, t);
        }
      }
    }
  } else if (a.state === AnimalState.Flee) {
    if (a.timer === 0) startWander(a, w);
    else {
      dir = Math.atan2(a.y - a.fleeY, a.x - a.fleeX);
      speed = def.runSpeed;
    }
  } else if (a.state === AnimalState.ReturnHome) {
    // Walks back without looking at anyone, so you can't kite a boss across the map.
    if (Math.hypot(a.homeX - a.x, a.homeY - a.y) < HOME_WANDER * 0.5) startWander(a, w);
    else {
      dir = Math.atan2(a.homeY - a.y, a.homeX - a.x);
      speed = def.runSpeed;
    }
  }

  if (!leader && a.state === AnimalState.Wander) {
    if (def.behavior === Behavior.Hostile || def.behavior === Behavior.Charger || def.behavior === Behavior.Brute) {
      // Newcomers are left alone out in the open; an arena's boss fights whoever walks in.
      const minAge = def.behavior === Behavior.Hostile ? RULES.predatorsIgnoreBelowAge : 0;
      const p = w.tickNo < a.calmUntil ? null : w.nearestPlayer(a.x, a.y, def.aggroRange * w.aggroMult, true, minAge);
      if (p && !outsideLeash(a, p)) {
        a.state = AnimalState.Chase;
        a.targetId = p.id;
        a.lastFightTick = w.tickNo;
      }
    } else if (def.behavior === Behavior.Skittish) {
      const p = w.nearestPlayer(a.x, a.y, SCARE_RANGE);
      if (p) onAnimalHurt(a, null, p.x, p.y, w.tickNo);
    }
    if (a.state === AnimalState.Wander) {
      if (a.timer === 0) startWander(a, w);
      if (a.leash && Math.hypot(a.homeX - a.x, a.homeY - a.y) > HOME_WANDER) {
        speed = def.walkSpeed;
        dir = Math.atan2(a.homeY - a.y, a.homeX - a.x);
      } else if (a.y < a.minY || a.y > a.maxY) {
        // Let go of the rope far from home: walk back.
        speed = def.walkSpeed;
        dir = a.y < a.minY ? Math.PI / 2 : -Math.PI / 2;
      } else if (a.moving) {
        speed = def.walkSpeed;
        dir = a.angle;
        // Turn back at the edge of home.
        if ((a.y <= a.minY + 5 && Math.sin(dir) < 0) || (a.y >= a.maxY - 5 && Math.sin(dir) > 0)) dir = -dir;
        if ((a.x <= def.radius + 5 && Math.cos(dir) < 0) || (a.x >= MAP_SIZE - def.radius - 5 && Math.cos(dir) > 0)) dir = Math.PI - dir;
      }
    }
  }

  steer(a, dir, speed);
}

/** Eases the velocity toward `speed` along `dir`, turning to face where it walks. */
function steer(a: Animal, dir: number, speed: number): void {
  a.vx += (Math.cos(dir) * speed - a.vx) * ACCEL;
  a.vy += (Math.sin(dir) * speed - a.vy) * ACCEL;
  if (speed > 0) a.angle = turnToward(a.angle, dir, TURN);
}

/**
 * A Charger mid-attack: aim, wind up, dash, then rest. The dash's hits and
 * what stops it are the World's job (it knows what the boss ran into); it
 * calls stunCharger when the boss rams something solid.
 */
function thinkCharge(a: Animal, w: AnimalWorld, c: ChargeDef): void {
  const t = w.players.get(a.targetId);
  if (a.actionTicks > 0) a.actionTicks--;
  switch (a.action) {
    case BossAction.Aim:
      if (t && t.hp > 0) a.angle = turnToward(a.angle, Math.atan2(t.y - a.y, t.x - a.x), AIM_TURN);
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        // The direction is locked here: during the wind-up you can step aside.
        a.chargeAngle = t && t.hp > 0 ? Math.atan2(t.y - a.y, t.x - a.x) : a.angle;
        a.action = BossAction.Windup;
        a.actionTicks = ticks(c.windupMs);
      }
      return;
    case BossAction.Windup:
      a.angle = turnToward(a.angle, a.chargeAngle, AIM_TURN);
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        a.action = BossAction.Dash;
        a.actionTicks = ticks(c.dashMs);
        a.dashHits.length = 0;
      }
      return;
    case BossAction.Dash:
      a.angle = a.chargeAngle;
      a.vx = Math.cos(a.chargeAngle) * c.dashSpeed;
      a.vy = Math.sin(a.chargeAngle) * c.dashSpeed;
      if (a.actionTicks === 0) {
        a.action = BossAction.Recover;
        a.actionTicks = ticks(c.recoverMs);
      }
      return;
    default: // Recover, Stunned
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        a.action = BossAction.None;
        a.attackTicks = CHARGE_COOLDOWN_TICKS;
      }
  }
}

/**
 * A Brute mid-attack, like moomoo's MOOSTAFA: snap round to aim, pause (the
 * tell), lunge and swipe, then rest, or now and then swing again at once.
 */
function thinkSwing(a: Animal, w: AnimalWorld, c: SwingDef): void {
  const t = w.players.get(a.targetId);
  const alive = t !== undefined && t.hp > 0;
  if (a.actionTicks > 0) a.actionTicks--;
  switch (a.action) {
    case BossAction.Aim:
      if (alive) a.angle = turnToward(a.angle, Math.atan2(t.y - a.y, t.x - a.x), AIM_TURN);
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        a.chargeAngle = alive ? Math.atan2(t.y - a.y, t.x - a.x) : a.angle;
        if (c.nova && ++a.swings >= c.nova.every) {
          a.swings = 0;
          a.action = BossAction.NovaWindup;
          a.actionTicks = ticks(c.nova.windupMs);
          return;
        }
        a.action = BossAction.Windup;
        a.actionTicks = ticks(c.windupMs);
      }
      return;
    case BossAction.NovaWindup:
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        w.bossNova(a);
        a.action = BossAction.Recover;
        a.actionTicks = ticks(c.cooldownMs);
      }
      return;
    case BossAction.Windup:
      a.angle = turnToward(a.angle, a.chargeAngle, AIM_TURN);
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) {
        a.action = BossAction.Swing;
        a.actionTicks = ticks(c.lungeMs);
      }
      return;
    case BossAction.Swing:
      a.angle = a.chargeAngle;
      a.vx = Math.cos(a.chargeAngle) * c.lungeSpeed;
      a.vy = Math.sin(a.chargeAngle) * c.lungeSpeed;
      if (a.actionTicks === 0) {
        w.bossSwing(a);
        if (alive && w.rand() < c.doubleChance) {
          // A second swing straight after the first, with only half the pause.
          a.chargeAngle = Math.atan2(t.y - a.y, t.x - a.x);
          a.action = BossAction.Windup;
          a.actionTicks = ticks(c.windupMs / 2);
        } else {
          a.action = BossAction.Recover;
          a.actionTicks = ticks(c.cooldownMs);
        }
      }
      return;
    default:
      steer(a, a.angle, 0);
      if (a.actionTicks === 0) a.action = BossAction.None;
  }
}

/** The dash hit something it can't break: the boss stands dazed, open to a beating. */
export function stunCharger(a: Animal): void {
  const c = ANIMALS[a.kind].charge;
  if (!c || a.action !== BossAction.Dash) return;
  a.action = BossAction.Stunned;
  a.actionTicks = ticks(c.stunMs);
  a.vx = a.vy = 0;
}

/** `p` is further from the animal's spawn than its leash lets it chase. */
function outsideLeash(a: Animal, p: { x: number; y: number }): boolean {
  return a.leash > 0 && Math.hypot(p.x - a.homeX, p.y - a.homeY) > a.leash;
}

function ticks(ms: number): number {
  return Math.max(1, Math.round(ms / DT_MS));
}

/** Integrates velocity. Water slows animals and carries them downstream, as it does players. */
export function moveAnimal(a: Animal, bridges: boolean): void {
  const home = isHome(a);
  const inRiver = biomeAt(a.y) === Biome.River && !(bridges && onBridge(a.x));
  const k = inRiver ? RIVER_SPEED_MULT : 1;
  a.x += a.vx * k * DT;
  a.y += a.vy * k * DT;
  if (inRiver && !a.trappedBy) a.x += RIVER_CURRENT * DT;
  const r = ANIMALS[a.kind].radius;
  a.x = Math.min(MAP_SIZE - r, Math.max(r, a.x));
  a.y = Math.min(MAP_SIZE - r, Math.max(r, a.y));
  if (home) keepHome(a);
}

/** Inside its home band, and not on a lead (a led animal goes wherever it is led). */
export function isHome(a: Animal): boolean {
  return !a.leaderId && a.y >= a.minY && a.y <= a.maxY;
}

/** Stops an animal that was home from leaving; one outside walks back on its own. */
export function keepHome(a: Animal): void {
  a.y = Math.min(a.maxY, Math.max(a.minY, a.y));
}

function startWander(a: Animal, w: AnimalWorld): void {
  a.state = AnimalState.Wander;
  a.targetId = 0;
  a.moving = w.rand() < 0.6;
  if (a.moving) a.angle = w.rand() * Math.PI * 2;
  a.timer = Math.round((2 + w.rand() * 3) * TICK_RATE);
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function turnToward(from: number, to: number, f: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * f;
}
