// Animal behaviour: where each animal wants to go this tick, and when it
// bites. The World owns movement, collisions and damage; this module only
// decides. It talks to the World through the small AnimalWorld interface, like
// passing a callback struct in C++, so animals can be switched off (World
// option `animals: false`) or reworked without touching the rest of the game.

import {
  ANIMALS, Behavior, Biome, DT, DT_MS, MAP_SIZE, PLAYER_RADIUS, PLAYER_SPEED, RIVER_CURRENT, RIVER_SPEED_MULT,
  SNOW_END, DESERT_START, TICK_RATE, biomeAt,
  type AnimalKindT,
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

export interface AnimalWorld {
  readonly tickNo: number;
  rand(): number;
  readonly players: ReadonlyMap<number, Player>;
  /** Nearest living player within `range`, or null. */
  nearestPlayer(x: number, y: number, range: number): Player | null;
  /** An animal bit or rammed a player. */
  animalAttack(a: Animal, target: Player): void;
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
export function onAnimalHurt(a: Animal, attacker: Player | null, fromX: number, fromY: number): void {
  const def = ANIMALS[a.kind];
  if (def.behavior === Behavior.Neutral || def.behavior === Behavior.Hostile) {
    if (attacker) {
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
    const giveUp = def.behavior === Behavior.Neutral ? a.timer === 0 : !t || dist(a, t) > def.aggroRange * GIVE_UP_FACTOR;
    if (!t || t.hp <= 0 || giveUp) {
      startWander(a, w);
    } else {
      const d = dist(a, t);
      dir = Math.atan2(t.y - a.y, t.x - a.x);
      speed = def.runSpeed;
      if (d < def.radius + PLAYER_RADIUS + 12) {
        speed = 0; // already touching: bite instead of pushing
        if (a.attackTicks === 0) {
          a.attackTicks = Math.round(def.attackMs / DT_MS);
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
  }

  if (!leader && a.state === AnimalState.Wander) {
    if (def.behavior === Behavior.Hostile) {
      const p = w.nearestPlayer(a.x, a.y, def.aggroRange);
      if (p) {
        a.state = AnimalState.Chase;
        a.targetId = p.id;
      }
    } else if (def.behavior === Behavior.Skittish) {
      const p = w.nearestPlayer(a.x, a.y, SCARE_RANGE);
      if (p) onAnimalHurt(a, null, p.x, p.y);
    }
    if (a.state === AnimalState.Wander) {
      if (a.timer === 0) startWander(a, w);
      if (a.y < a.minY || a.y > a.maxY) {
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

  a.vx += (Math.cos(dir) * speed - a.vx) * ACCEL;
  a.vy += (Math.sin(dir) * speed - a.vy) * ACCEL;
  if (speed > 0) a.angle = turnToward(a.angle, dir, TURN);
}

/** Integrates velocity. Water slows animals and carries them downstream, as it does players. */
export function moveAnimal(a: Animal): void {
  const home = isHome(a);
  const inRiver = biomeAt(a.y) === Biome.River;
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
