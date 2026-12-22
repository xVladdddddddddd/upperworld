// Things that happen to the whole server: day and night, and fallen stars.
// Both follow from the tick number, so the client works out the time of day by
// itself and nothing has to be sent.

import { TICK_RATE } from "../constants.ts";
import { AnimalKind } from "./animals.ts";
import { Material } from "./resources.ts";
import { RULES } from "./rules.ts";

/** One full day, in seconds, and which part of it is dark. */
export const DAY_SECONDS = 540;
const DUSK = 0.62, NIGHT = 0.7, DAWN = 0.92;

/** How dark it is: 0 by day, 1 in the middle of the night, in between at dusk and dawn. */
export function darkness(tick: number): number {
  if (!RULES.dayNight) return 0;
  const t = ((tick / TICK_RATE) % DAY_SECONDS) / DAY_SECONDS;
  if (t < DUSK) return 0;
  if (t < NIGHT) return (t - DUSK) / (NIGHT - DUSK);
  if (t < DAWN) return 1;
  return (1 - t) / (1 - DAWN);
}

/** At night predators notice you from further away and are worth more XP. */
export const NIGHT_AGGRO_MULT = 1.35;
export const NIGHT_XP_MULT = 1.5;

/** A fallen star: a big glowing rock (an animal row that never moves) the whole map can see on the minimap. */
export const STAR = {
  kind: AnimalKind.FallenStar,
  firstSeconds: 150,
  everySeconds: 300,
  /** It burns out if nobody breaks it by then. */
  lifeSeconds: 210,
  /** Announced this long before it lands. */
  warnSeconds: 15,
  /** One of these gems comes on top of the gold in its animal row. */
  gems: [Material.Sapphire, Material.Ruby, Material.Emerald, Material.Diamond],
  gemAmount: 24,
} as const;
