// Where a building goes when you place it. Shared so the client's ghost
// preview and the server agree exactly, the way both already share the data
// tables.
//
// Moomoo's rule: the building appears in front of you at a fixed distance, and
// only if it overlaps nothing. On top of that we "snap": if the spot straight
// ahead is blocked, we try turning the spot a little around you (up to
// PLACE_SNAP either way) and use the closest free one. Packing walls side by
// side then makes them touch, instead of failing or leaving a gap. Set
// PLACE_SNAP to 0 for pure moomoo behaviour.

import { RIVER_BOTTOM, RIVER_TOP } from "./biomes.ts";
import { MAP_SIZE, PLAYER_RADIUS } from "./constants.ts";
import { ItemGroup, SegmentKind, type ItemDef } from "./data/items.ts";
import { RULES } from "./data/rules.ts";

/** Gap between your body and the building's edge. */
export const PLACE_GAP = 5;
/** How far (radians) the spot may turn to find room. 0 disables snapping. */
export const PLACE_SNAP = (30 * Math.PI) / 180;
const SNAP_STEPS = 15;

export interface Placement {
  x: number;
  y: number;
  angle: number;
}

/** Why a spot is no good, or null if it is fine. "blocked" covers plain overlaps. */
export type PlaceProblem = "bounds" | "river" | "blocked" | "blocker" | "room";

/** What to tell the player for each problem. */
export const PLACE_PROBLEM_TEXT: Record<PlaceProblem, string> = {
  bounds: "Can't build past the edge of the map",
  river: "Can't build in the river",
  blocked: "No room here: something is in the way",
  blocker: "An enemy blocker is too close",
  room: "Furniture goes inside your closed room",
};

/** Map edges and the river, which no building may touch. */
export function terrainProblem(x: number, y: number, scale: number): PlaceProblem | null {
  if (x < scale || y < scale || x > MAP_SIZE - scale || y > MAP_SIZE - scale) return "bounds";
  if (y + scale > RIVER_TOP && y - scale < RIVER_BOTTOM) return "river";
  return null;
}

/**
 * The spot for a building of radius `scale` placed by a player at (px, py)
 * aiming at `angle`. `check` says what is wrong with a spot (terrain, overlaps).
 * Returns the free spot closest to straight ahead, or the problem with the
 * straight-ahead spot when none is free.
 */
export function findPlacement(
  px: number, py: number, angle: number, scale: number,
  check: (x: number, y: number) => PlaceProblem | null,
): Placement | PlaceProblem {
  const dist = PLAYER_RADIUS + scale + PLACE_GAP;
  let first: PlaceProblem | null = null;
  const steps = PLACE_SNAP > 0 ? SNAP_STEPS : 0;
  for (let i = 0; i <= steps; i++) {
    const off = (PLACE_SNAP * i) / SNAP_STEPS;
    for (const sign of i === 0 ? [0] : [1, -1]) {
      const a = angle + sign * off;
      const x = px + Math.cos(a) * dist;
      const y = py + Math.sin(a) * dist;
      const problem = check(x, y);
      if (!problem) return { x, y, angle: a };
      first ??= problem;
    }
  }
  return first!;
}

/**
 * May `def` overlap this building of your side? Spikes sit against walls,
 * turrets on posts, traps in doorways. Corner posts never get in the way of a
 * piece mounted on the wall next to them.
 */
export function canMount(def: ItemDef, on: ItemDef): boolean {
  if (!RULES.mounts || !def.mounts) return false;
  if (on.group === ItemGroup.Post) return true;
  if (def.mounts === "wall") return on.segment !== undefined && on.segment !== SegmentKind.Fence;
  return def.mounts === "door" && on.segment === SegmentKind.Door;
}

/** How much room an existing object takes from new buildings: its solid body, or its drawn size if you walk over it. */
export function placeFootprint(size: number, radius: number): number {
  return radius > 0 ? radius : size;
}
