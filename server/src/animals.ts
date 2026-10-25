// Animal behaviour: where each animal wants to go this tick, and when it
// bites. The World owns movement, collisions and damage; this module only
// decides. It talks to the World through the small AnimalWorld interface, like
// passing a callback struct in C++, so animals can be switched off (World
// option `animals: false`) or reworked without touching the rest of the game.

import {
  ANIMALS, Behavior, Biome, DT, DT_MS, MAP_SIZE, PLAYER_RADIUS, PLAYER_SPEED, RIVER_BOTTOM, RIVER_TOP,
  SNOW_END, DESERT_START, TICK_RATE,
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

/** The band of map an animal of this biome lives in. Grassland animals keep to their side of the river. */
export function homeBand(biome: number, y: number): [number, number] {
  if (biome === Biome.Snow) return [0, SNOW_END];
  if (biome === Biome.Desert) return [DESERT_START, MAP_SIZE];
  return y < RIVER_TOP ? [SNOW_END, RIVER_TOP] : [RIVER_BOTTOM, DESERT_START];
}

export function createAnimal(id: number, kind: AnimalKindT, x: number, y: number, rand: () => number): Animal {
  const def = ANIMALS[kind];
  const [minY, maxY] = homeBand(def.biome, y);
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
      if (a.moving) {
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

/** Integrates velocity and keeps the animal in its home band. */
export function moveAnimal(a: Animal): void {
  const r = ANIMALS[a.kind].radius;
  a.x = Math.min(MAP_SIZE - r, Math.max(r, a.x + a.vx * DT));
  a.y = Math.min(a.maxY, Math.max(a.minY, a.y + a.vy * DT));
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
