// Three roads down the map and two across, with a stone bridge where each of
// the three meets the river. They make the map readable ("follow the middle
// road to the boss"), give a small speed bonus, and are where people meet.
// Only on the default map. Both sides compute them from this file, so the
// server's speed bonus is exactly where the client draws the road.

import { MAP_SIZE, RIVER_WIDTH, RIVER_Y } from "../constants.ts";

export const ROAD_HALF = 70;
export const BRIDGE_HALF = 95;
export const ROAD_SPEED_MULT = 1.1;

export interface Road {
  /** Runs north to south (true) or west to east. */
  readonly vertical: boolean;
  /** Its x (vertical) or y (horizontal) before the curves. */
  readonly at: number;
  readonly from: number;
  readonly to: number;
  readonly phase: number;
}

export const ROADS: readonly Road[] = [
  // The middle road ends at both arenas' doors.
  { vertical: true, at: MAP_SIZE / 2, from: 2160, to: 12240, phase: 0 },
  { vertical: true, at: 2700, from: 700, to: MAP_SIZE - 700, phase: 1.7 },
  { vertical: true, at: MAP_SIZE - 2700, from: 700, to: MAP_SIZE - 700, phase: 4.1 },
  { vertical: false, at: 4500, from: 500, to: MAP_SIZE - 500, phase: 2.6 },
  { vertical: false, at: MAP_SIZE - 4500, from: 500, to: MAP_SIZE - 500, phase: 5.2 },
];

/** Where the road's centre line is at `along` (y for a vertical road, x for a horizontal one). */
export function roadCenter(r: Road, along: number): number {
  let wave = Math.sin(along / 760 + r.phase) * 190 + Math.sin(along / 310 + r.phase * 2) * 45;
  if (r.vertical) {
    // Straighten out for the bridge, and for the arena doors at both ends.
    const fromRiver = Math.abs(along - RIVER_Y) - RIVER_WIDTH / 2 - 60;
    const fromEnd = Math.min(along - r.from, r.to - along);
    wave *= clamp01(Math.min(fromRiver, r.at === MAP_SIZE / 2 ? fromEnd : Infinity) / 700);
  }
  return r.at + wave;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Is (x, y) within `half` of a road's centre line? */
export function onRoad(x: number, y: number, half = ROAD_HALF): boolean {
  for (const r of ROADS) {
    const along = r.vertical ? y : x;
    const across = r.vertical ? x : y;
    if (Math.abs(across - r.at) > 240 + half || along < r.from || along > r.to) continue;
    if (Math.abs(across - roadCenter(r, along)) < half) return true;
  }
  return false;
}

/** Is (x, y), a spot in the river, on one of the bridges? */
export function onBridge(x: number): boolean {
  for (const r of ROADS) if (r.vertical && Math.abs(x - r.at) < BRIDGE_HALF) return true;
  return false;
}
