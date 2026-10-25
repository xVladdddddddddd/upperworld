// Where each biome is. Shared so the server (movement speed) and the client
// (ground colour, minimap) agree.

import { DESERT_START, RIVER_WIDTH, RIVER_Y, SNOW_END } from "./constants.ts";

export const Biome = { Snow: 0, Grassland: 1, River: 2, Desert: 3 } as const;
export type BiomeId = (typeof Biome)[keyof typeof Biome];

export const RIVER_TOP = RIVER_Y - RIVER_WIDTH / 2;
export const RIVER_BOTTOM = RIVER_Y + RIVER_WIDTH / 2;

export function biomeAt(y: number): BiomeId {
  if (y < SNOW_END) return Biome.Snow;
  if (y >= DESERT_START) return Biome.Desert;
  if (y >= RIVER_TOP && y <= RIVER_BOTTOM) return Biome.River;
  return Biome.Grassland;
}
