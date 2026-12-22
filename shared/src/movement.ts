// How fast the ground lets you walk. The server moves every player with this,
// and the client moves its own player with it ahead of the server's answer
// (client/src/predict.ts), so both must read the same rule.

import { Move } from "./protocol.ts";
import { Biome, biomeAt } from "./biomes.ts";
import { DT, MAP_SIZE, PLAYER_ACCEL, PLAYER_RADIUS, RIVER_CURRENT, RIVER_SPEED_MULT, SNOW_SPEED_MULT } from "./constants.ts";
import { distToPolygonEdge, inPolygon } from "./map/helpers.ts";
import type { Point } from "./map/types.ts";
import { ROAD_SPEED_MULT, onBridge, onRoad } from "./data/roads.ts";

/** Collision passes per tick; a few passes settle crowds without jitter. */
export const COLLISION_PASSES = 2;
/** Boost pads and teleporters wait this long before working on the same player again. */
export const PAD_COOLDOWN_TICKS = 10;
/** Boost pad launches and dashes fade to this fraction each tick (moomoo's launch carries about 500 units). */
export const BOOST_DECAY = 0.85;
/** How far from the coastline the sea stops you (the client draws a beach there). */
export const COAST_MARGIN = 25;

export interface TerrainFlags {
  /** This map has roads and bridges. */
  readonly roads: boolean;
  /** Snow doesn't slow you (hat, furnace, perk). */
  readonly cold: boolean;
  /** The river doesn't slow you (hat). */
  readonly water: boolean;
  /** Pathfinder perk: the river slows you only a little. */
  readonly wade: boolean;
  /** Standing on a platform: a home-made bridge. */
  readonly platform: boolean;
}

/** Speed multiplier at (x, y), and the river's push, written into `out`. */
export function terrain(x: number, y: number, f: TerrainFlags, out: { speed: number; push: number }): void {
  out.speed = 1;
  out.push = 0;
  const biome = biomeAt(y);
  if (biome === Biome.River) {
    if (f.platform || (f.roads && onBridge(x))) return;
    out.push = RIVER_CURRENT;
    if (!f.water) out.speed = f.wade ? 0.75 : RIVER_SPEED_MULT;
    return;
  }
  if (biome === Biome.Snow && !f.cold) out.speed = SNOW_SPEED_MULT;
  if (f.roads && onRoad(x, y)) out.speed *= ROAD_SPEED_MULT;
}

/** Longer moves than this in one tick (dashes, boost pads) are checked in pieces. */
const SAFE_STEP = 30;
/** A dash stops once it is this deep into something solid; the normal push-out does the rest. */
export const DASH_DEPTH = 8;

/**
 * Moves (x, y) by (dx, dy) without jumping over thin walls: a dash covers more
 * ground per tick than a wall segment is thick. `blocked` says whether a player
 * standing there would be more than DASH_DEPTH inside something solid.
 */
export function sweepMove(x: number, y: number, dx: number, dy: number, blocked: (x: number, y: number) => boolean, out: { x: number; y: number }): void {
  const n = Math.ceil(Math.hypot(dx, dy) / SAFE_STEP);
  if (n <= 1) {
    out.x = x + dx;
    out.y = y + dy;
    return;
  }
  for (let i = 0; i < n; i++) {
    x += dx / n;
    y += dy / n;
    if (blocked(x, y)) break;
  }
  out.x = x;
  out.y = y;
}

/** The part of a player that moves. */
export interface Mover { x: number; y: number; vx: number; vy: number; boostX: number; boostY: number }

/**
 * One tick of walking: `move` is the Move bits held, `speed` the full walking
 * speed here, `push` the river. Collisions come after it. The server and the
 * client's prediction both call this, so they can only disagree about what
 * they know, not about how walking works.
 */
export function walkTick(m: Mover, move: number, speed: number, push: number, blocked: (x: number, y: number) => boolean): void {
  let dx = (move & Move.Right ? 1 : 0) - (move & Move.Left ? 1 : 0);
  let dy = (move & Move.Down ? 1 : 0) - (move & Move.Up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }
  // Ease toward the target velocity instead of snapping to it; this gives
  // moomoo's slight slide when you let go of a key.
  m.vx += (dx * speed - m.vx) * PLAYER_ACCEL;
  m.vy += (dy * speed - m.vy) * PLAYER_ACCEL;
  sweepMove(m.x, m.y, (m.vx + m.boostX) * DT, (m.vy + m.boostY) * DT, blocked, m);
  m.boostX *= BOOST_DECAY;
  m.boostY *= BOOST_DECAY;
  m.x += push * DT;
  keepOnMap(m);
}

export function keepOnMap(m: { x: number; y: number }): void {
  m.x = Math.min(MAP_SIZE - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, m.x));
  m.y = Math.min(MAP_SIZE - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, m.y));
}

/** At least `margin` from the sea or, on a map without one, from the map's edge. */
export function insideCoast(coast: readonly Point[] | undefined, x: number, y: number, margin = 0): boolean {
  if (x < margin || y < margin || x > MAP_SIZE - margin || y > MAP_SIZE - margin) return false;
  return !coast || (inPolygon(coast, x, y) && distToPolygonEdge(coast, x, y) >= margin);
}

/** The sea stops you like a wall: slide along the coast if one axis still works. (ox, oy) is where you came from. */
export function stayOnLand(coast: readonly Point[], m: { x: number; y: number; vx: number; vy: number }, ox: number, oy: number): void {
  if (insideCoast(coast, m.x, m.y, COAST_MARGIN)) return;
  if (insideCoast(coast, m.x, oy, COAST_MARGIN)) {
    m.y = oy;
    m.vy = 0;
  } else if (insideCoast(coast, ox, m.y, COAST_MARGIN)) {
    m.x = ox;
    m.vx = 0;
  } else {
    m.x = ox;
    m.y = oy;
    m.vx = m.vy = 0;
  }
}
