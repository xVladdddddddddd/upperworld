// What the map preview page (client/preview.html) draws: the whole map at
// once, with every NPC's routine as lines and areas, plus where everyone is
// right now. Served as JSON at /map.json; it is a debugging view, so it is
// plain and unoptimised.

import { type Area, type Point } from "@upperworld/shared";
import type { World } from "./world.ts";

export interface MapPreview {
  name: string;
  coast: number[];
  /** [kind, x, y, size] */
  resources: number[][];
  /** Buildings; segments also carry their two ends as seg = [ax, ay, bx, by]. */
  structures: { item: number; x: number; y: number; angle: number; size: number; seg?: number[] }[];
  rooms: { points: number[] }[];
  npcs: {
    name: string; tribe: string | null; home: Point; fight: string;
    /** Walk and patrol points in routine order, as one path. */
    path: Point[];
    wander: Area[];
    gather: Point[];
  }[];
  /** Everyone alive now: [x, y, isNpc]. */
  players: { name: string; x: number; y: number; npc: boolean }[];
  animals: { kind: number; x: number; y: number }[];
}

export function mapPreview(world: World): MapPreview {
  const map = world.map;
  return {
    name: map?.name ?? "moomoo",
    coast: map?.coast?.flat() ?? [],
    resources: world.resources.map((r) => [r.kind, Math.round(r.x), Math.round(r.y), r.size]),
    structures: [...world.structures.values()].map((s) => ({
      item: s.item, x: Math.round(s.x), y: Math.round(s.y), angle: s.angle, size: s.size,
      seg: s.seg ? [s.seg.ax, s.seg.ay, s.seg.bx, s.seg.by] : undefined,
    })),
    rooms: [...world.settlements.rooms.values()].map((r) => ({ points: r.points })),
    npcs: (map?.npcs ?? []).map((n) => {
      const path: Point[] = [n.home];
      const wander: Area[] = [];
      const gather: Point[] = [];
      for (const s of n.routine ?? []) {
        if ("walk" in s) path.push(s.walk);
        else if ("patrol" in s) path.push(...s.patrol);
        else if ("wander" in s) wander.push(s.wander);
        else if ("gather" in s) gather.push(s.gather);
      }
      return { name: n.name, tribe: n.tribe ?? null, home: n.home, fight: n.fight ?? "never", path, wander, gather };
    }),
    players: [...world.players.values()].map((p) => ({ name: p.name, x: Math.round(p.x), y: Math.round(p.y), npc: p.npc })),
    animals: [...world.animals.values()].map((a) => ({ kind: a.kind, x: Math.round(a.x), y: Math.round(a.y) })),
  };
}
