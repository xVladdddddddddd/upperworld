// What a custom map file (maps/*.ts) describes. A map is plain data: the
// server reads it once at start-up (server/src/maploader.ts) and the NPC
// routines (server/src/npc.ts) play out the `npcs` part every tick. Like the
// data tables in data/, nothing here runs on its own, so a map can be checked,
// previewed and tested without starting the game.

import type { AnimalKindT } from "../data/animals.ts";
import type { ClassIdT } from "../data/classes.ts";
import type { HatIdT } from "../data/hats.ts";
import type { ItemIdT } from "../data/items.ts";
import type { ResourceKindId } from "../data/resources.ts";
import type { WeaponIdT } from "../data/weapons.ts";

/** A spot in world units: [x, y]. The map is MAP_SIZE (14400) wide and tall. */
export type Point = readonly [number, number];

/** A region of the map. */
export type Area =
  | { readonly rect: readonly [x0: number, y0: number, x1: number, y1: number] }
  | { readonly circle: readonly [x: number, y: number, r: number] }
  | { readonly polygon: readonly Point[] };

/** Fill an area with nature, at random but the same every start (the map's seed). */
export interface Scatter {
  readonly area: Area;
  /** What grows there. Repeat a kind to make it more common: [Tree, Tree, Bush]. */
  readonly kinds: readonly ResourceKindId[];
  /** Roughly how many per 1000 x 1000 units. */
  readonly density: number;
  /** Drawn radius range; defaults to the kind's normal size. Rocks up to 250 make good mountains. */
  readonly size?: readonly [min: number, max: number];
}

/**
 * One entry of `buildings`. Usually written with the helpers in map/helpers.ts
 * (house, wallRing, fence, row...) rather than by hand.
 */
export type Building =
  /** A single building or furniture piece. `id` lets segments join it. */
  | { readonly item: ItemIdT; readonly at: Point; readonly angle?: number; readonly id?: string; readonly owner?: string }
  /** A settlement segment (wall, door, window, fence) between two posts or walls, named by id. */
  | { readonly segment: ItemIdT; readonly from: string; readonly to: string; readonly owner?: string }
  /** No nature here (keeps trees out of houses and streets). Draws nothing. */
  | { readonly clear: Area };

/** What an NPC carries and wears. Everything is optional. */
export interface Kit {
  readonly class?: ClassIdT;
  /** Melee weapon (WeaponId). Fists if left out. */
  readonly weapon?: WeaponIdT;
  /** A bow (WeaponId), used when `useBow` is set or while fighting at range. */
  readonly bow?: WeaponIdT;
  readonly useBow?: boolean;
  /** Ore skin on both weapons (WeaponSkin). */
  readonly ore?: number;
  readonly hat?: HatIdT;
}

/**
 * One step of a routine. An NPC does its steps in order and then starts over,
 * forever. While fighting (see NpcDef.fight) the routine pauses and resumes
 * where it was afterwards.
 */
export type Step =
  /** Walk to a spot. */
  | { readonly walk: Point }
  /** Walk through these spots in order, `times` times (default once). */
  | { readonly patrol: readonly Point[]; readonly times?: number }
  /** Stroll to random spots in an area for a while. */
  | { readonly wander: Area; readonly seconds: number }
  /** Walk up to the resource or building at this spot and hit it (chop, mine, farm). */
  | { readonly gather: Point; readonly seconds: number }
  /** Stand still, optionally looking at a spot. */
  | { readonly idle: number; readonly face?: Point }
  /** A chat bubble. */
  | { readonly say: string }
  /** Take the nearest friendly animal within 300 of this spot on a lead (or let go of it, if leading one). */
  | { readonly lead: Point };

export interface NpcDef {
  /** Shown over their head; also how buildings name their owner. */
  readonly name: string;
  /** Body colour, an index into SKIN_COLORS (0 to 9). */
  readonly skin?: number;
  /** Tribe tag. NPCs (and their buildings) in one tribe are allies. */
  readonly tribe?: string;
  /** Where they appear, and come back to after dying. */
  readonly home: Point;
  readonly kit?: Kit;
  /** Leave out to just stand at home. */
  readonly routine?: readonly Step[];
  /**
   * When to fight: "never" (default), "back" (whoever hits them or a tribemate
   * nearby) or "enemies" (anyone not in their tribe who comes within fightRange).
   */
  readonly fight?: "never" | "back" | "enemies";
  /** How close an enemy must come before they react (default 450). */
  readonly fightRange?: number;
  /** Give up the chase this far from where the fight began (default 700). */
  readonly leash?: number;
  /** Seconds before coming back after dying (default 10). */
  readonly respawnSeconds?: number;
  /** Never dies: health refills before it can run out. For shopkeepers and the like. */
  readonly immortal?: boolean;
}

export interface MapDef {
  readonly name: string;
  /** Seeds the scatter and the normal world generator, so every start looks the same. */
  readonly seed?: number;
  /**
   * The coastline, as a polygon. Everything outside is sea that nobody can walk
   * into; the client draws a beach along it. Leave out for moomoo's square map.
   */
  readonly coast?: readonly Point[];
  /**
   * "generate" (default) keeps the usual random trees, rocks and bushes (only
   * on land and outside `clear` areas); "none" leaves only what this file adds.
   */
  readonly nature?: "generate" | "none";
  /** Areas the generated nature must keep out of. */
  readonly clear?: readonly Area[];
  readonly scatter?: readonly Scatter[];
  /** Single resources, placed exactly. */
  readonly resources?: readonly { readonly kind: ResourceKindId; readonly at: Point; readonly size?: number }[];
  readonly buildings?: readonly Building[];
  /**
   * Animals placed exactly. When this is given the usual random herds are
   * skipped; killed ones still come back somewhere on land.
   */
  readonly animals?: readonly { readonly kind: AnimalKindT; readonly at: Point; readonly count?: number }[];
  /** Where real players spawn. Defaults to anywhere on land in the grassland. */
  readonly spawn?: Area;
  readonly npcs?: readonly NpcDef[];
  /** Map buildings can't be broken by players (default true). */
  readonly protectBuildings?: boolean;
}
