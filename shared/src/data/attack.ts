// How fast somebody attacks, in one place: the server times real attacks with
// it, the client predicts, animates and shows it.

import { CLASSES } from "./classes.ts";
import { HATS } from "./hats.ts";
import { SKINS } from "./skins.ts";
import { WEAPONS } from "./weapons.ts";

/** Milliseconds between attacks, after the class, the ore on the weapon and the hat. */
export const attackMs = (weapon: number, cls: number, skin: number, hat: number): number =>
  WEAPONS[weapon].reloadMs / CLASSES[cls].attackSpeedMult / SKINS[skin].attackSpeedMult * (HATS[hat].reloadMult ?? 1);
