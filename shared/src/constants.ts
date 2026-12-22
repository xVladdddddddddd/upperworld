// Numbers both the server and the client must agree on. If you change one,
// both sides pick it up, because they import this same file.

/** Simulation steps per second. */
export const TICK_RATE = 20;
/** Milliseconds per tick. */
export const DT_MS = 1000 / TICK_RATE;
/** Seconds per tick; every system multiplies by this, never by measured time. */
export const DT = DT_MS / 1000;

/** The map is a square, MAP_SIZE units wide, like moomoo.io. */
export const MAP_SIZE = 14400;
/** Snow covers y in [0, SNOW_END). */
export const SNOW_END = 2400;
/** Desert covers y in [DESERT_START, MAP_SIZE). */
export const DESERT_START = MAP_SIZE - 2400;
/** The river runs horizontally through the middle of the map. */
export const RIVER_Y = MAP_SIZE / 2;
export const RIVER_WIDTH = 724;

/** What the server considers "on screen", in world units. The client scales its canvas to show this area. */
export const VIEW_WIDTH = 1920;
export const VIEW_HEIGHT = 1080;

export const PLAYER_RADIUS = 35;
export const PLAYER_MAX_HP = 100;
/** Top walking speed in units per second, with fists or an axe in hand; moomoo's works out to 328. Weapons slow you (heldSpeed()). */
export const PLAYER_SPEED = 320;
/** Fraction of the gap to the target velocity closed each tick (0..1). Lower feels more slippery. */
export const PLAYER_ACCEL = 0.3;
export const SNOW_SPEED_MULT = 0.75;
export const RIVER_SPEED_MULT = 0.33;
/** The river pushes everything in it to the right, in units per second. */
export const RIVER_CURRENT = 110;

/** XP needed for age 2; each next age needs XP_GROWTH times more. */
export const BASE_MAX_XP = 800;
export const XP_GROWTH = 1.2;
/** From this age on, ages grow by XP_GROWTH_LATE instead: a perk stays a few minutes away, not half an hour. */
export const XP_LATE_AGE = 10;
export const XP_GROWTH_LATE = 1.05;

/** XP to get from `age` to the next one. */
export function xpForAge(age: number): number {
  const early = Math.min(age, XP_LATE_AGE) - 1;
  const late = Math.max(0, age - XP_LATE_AGE);
  return Math.round(BASE_MAX_XP * XP_GROWTH ** early * XP_GROWTH_LATE ** late);
}

export const MAX_NAME_LENGTH = 16;
/** Moomoo's chat limit: short lines that fit in a bubble. */
export const MAX_CHAT_LENGTH = 30;

/** The client draws the world this far in the past, so it always has two snapshots to blend between. */
export const INTERP_DELAY_MS = 100;

/** Moomoo.io's skin colours, picked on the start screen. */
export const SKIN_COLORS = [
  "#bf8f54", "#cbb091", "#896c4b", "#fadadc", "#ececec",
  "#c37373", "#4c4c4c", "#ecaff7", "#738cc3", "#8bc373",
] as const;
