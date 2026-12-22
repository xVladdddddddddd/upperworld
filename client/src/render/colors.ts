// The palette. Flat fills with thick dark grey outlines, picked from the
// upperworld.io mock-ups (UpperWorlds.png, ResourceTree.png, ClassTree.png).

import { Biome } from "@upperworld/shared";

export const OUTLINE = "#454649";
export const PLAYER_OUTLINE = "#4d4a4a";

export const GROUND_COLORS: Record<number, string> = {
  [Biome.Snow]: "#e6eef2",
  [Biome.Grassland]: "#4f963f",
  [Biome.River]: "#4f93c9",
  [Biome.Desert]: "#cdb566",
};
export const OUT_OF_MAP = "#2c3a28";
/** Custom maps with a coast (render/coast.ts). */
export const SEA = "#3f86c4";
export const SHALLOWS = "rgba(120, 190, 230, 0.5)";
export const BEACH = "#e6d39a";

/** Building materials, dark to light: outer shape, lit top, detail lines. */
export const WOOD = "#a0744a";
export const WOOD_LIGHT = "#c1935f";
export const WOOD_DARK = "#7b5334";
export const STONE = "#8d9197";
export const STONE_LIGHT = "#b3b8be";
export const STONE_DARK = "#686c73";
export const IRON = "#6b737b";
export const IRON_LIGHT = "#929ba4";
export const GOLD = "#e0b43c";
export const CREAM = "#f3ead2";

/** Whose is it? One colour each, used on buildings, bars and rings everywhere. */
export const MINE = "#63c04f";
export const TRIBE = "#4aa6e0";
export const ENEMY = "#df5148";
