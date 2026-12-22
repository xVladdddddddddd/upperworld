// How fast the ground lets you walk. The server moves every player with this,
// and the client moves its own player with it ahead of the server's answer
// (client/src/predict.ts), so both must read the same rule.

import { Biome, biomeAt } from "./biomes.ts";
import { RIVER_CURRENT, RIVER_SPEED_MULT, SNOW_SPEED_MULT } from "./constants.ts";
import { ROAD_SPEED_MULT, onBridge, onRoad } from "./data/roads.ts";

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
