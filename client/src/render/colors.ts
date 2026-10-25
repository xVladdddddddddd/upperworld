// Palette picked from the upperworld.io mock-ups (UpperWorlds.png,
// ResourceTree.png): flat fills, dark grey outlines.

import { Biome } from "@upperworld/shared";

export const OUTLINE = "#4a4a4a";
export const PLAYER_OUTLINE = "#525252";

export const GROUND_COLORS: Record<number, string> = {
  [Biome.Snow]: "#eef2f3",
  [Biome.Grassland]: "#4a8c3a",
  [Biome.River]: "#5b93c7",
  [Biome.Desert]: "#c9b765",
};
export const OUT_OF_MAP = "#2c3a28";
