// Turns a MapDef (maps/*.ts) into world content. Split in two because of id
// order: resources must take the low static ids (they are indexed by id), so
// mapResources() runs first in the World constructor, and the buildings are
// placed once the NPCs who own them exist (placeMapBuildings).

import {
  ITEMS, MAP_SIZE, RESOURCES, RIVER_BOTTOM, RIVER_TOP, areaSize, createRng, distToPolygonEdge, inArea, inPolygon,
  randomPointIn, type Area, type Building, type ItemIdT, type MapDef, type Point,
} from "@upperworld/shared";
import { Resource } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";
import { generateResources } from "./worldgen.ts";

/** Room kept between scattered nature and anything else. */
const GAP = 45;

/** On land: inside the coast (with `margin` to spare) or, with no coast, inside the map. */
export function onLand(map: MapDef | null, x: number, y: number, margin = 0): boolean {
  if (x < margin || y < margin || x > MAP_SIZE - margin || y > MAP_SIZE - margin) return false;
  if (!map?.coast) return true;
  return inPolygon(map.coast, x, y) && distToPolygonEdge(map.coast, x, y) >= margin;
}

/** Circles that buildings will cover, so nature grows around them. */
function buildingFootprints(buildings: readonly Building[]): { x: number; y: number; r: number }[] {
  const at = new Map<string, Point>();
  const out: { x: number; y: number; r: number }[] = [];
  for (const b of buildings) {
    if (!("item" in b)) continue;
    if (b.id) at.set(b.id, b.at);
    out.push({ x: b.at[0], y: b.at[1], r: (ITEMS[b.item].scale ?? 40) + GAP });
  }
  for (const b of buildings) {
    if (!("segment" in b)) continue;
    const a = at.get(b.from), c = at.get(b.to);
    if (!a || !c) continue;
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    for (let d = 0; d <= len; d += 30) {
      out.push({ x: a[0] + ((c[0] - a[0]) * d) / len, y: a[1] + ((c[1] - a[1]) * d) / len, r: 20 + GAP });
    }
  }
  return out;
}

/**
 * Every resource node of the map, with ids 0..n-1: the generated nature that
 * survives the coast and clear areas, then exact resources, then scatter.
 */
export function mapResources(map: MapDef, seed: number): Resource[] {
  const buildings = map.buildings ?? [];
  const clear: Area[] = [...(map.clear ?? []), ...buildings.flatMap((b) => ("clear" in b ? [b.clear] : []))];
  const blocked = buildingFootprints(buildings);
  const out: Resource[] = [];
  const grid = new SpatialGrid(MAP_SIZE, 300);
  const nearby: number[] = [];

  const free = (x: number, y: number, size: number, gap: number) => {
    if (clear.some((a) => inArea(a, x, y))) return false;
    if (blocked.some((b) => (b.x - x) ** 2 + (b.y - y) ** 2 < (b.r + size) ** 2)) return false;
    nearby.length = 0;
    grid.query(x - size - gap - 260, y - size - gap - 260, x + size + gap + 260, y + size + gap + 260, nearby);
    return nearby.every((id) => (out[id].x - x) ** 2 + (out[id].y - y) ** 2 >= (out[id].size + size + gap) ** 2);
  };
  const add = (kind: number, x: number, y: number, size: number) => {
    const r = new Resource(out.length, kind as Resource["kind"], x, y, size, size * RESOURCES[kind].colliderScale);
    out.push(r);
    grid.insert(r.id, x, y, size);
  };
  const outOfRiver = (y: number, size: number) => y < RIVER_TOP - size - 30 || y > RIVER_BOTTOM + size + 30;

  // Exact resources go first so scatter and generated nature grow around them.
  for (const r of map.resources ?? []) {
    const def = RESOURCES[r.kind];
    add(r.kind, r.at[0], r.at[1], Math.min(255, r.size ?? Math.round((def.minSize + def.maxSize) / 2)));
  }

  const rand = createRng(seed ^ 0x51ed);
  for (const s of map.scatter ?? []) {
    const want = Math.round((areaSize(s.area) / 1e6) * s.density);
    for (let placed = 0, tries = 0; placed < want && tries < want * 25; tries++) {
      const kind = s.kinds[Math.floor(rand() * s.kinds.length)];
      const def = RESOURCES[kind];
      const [lo, hi] = s.size ?? [def.minSize, def.maxSize];
      const size = Math.min(255, Math.round(lo + rand() * (hi - lo)));
      const [x, y] = randomPointIn(s.area, rand);
      if (!onLand(map, x, y, size + 60) || !outOfRiver(y, size) || !free(x, y, size, GAP)) continue;
      add(kind, x, y, size);
      placed++;
    }
  }

  if ((map.nature ?? "generate") === "generate") {
    for (const r of generateResources(seed, false, false)) {
      if (onLand(map, r.x, r.y, r.size + 60) && free(r.x, r.y, r.size, 60)) add(r.kind, r.x, r.y, r.size);
    }
  }
  return out;
}

/** What placeMapBuildings needs from the World. */
export interface MapBuilder {
  /** Adds a building as-is (no cost, limits or placement rules) and returns its static id. */
  addMapStructure(item: ItemIdT, x: number, y: number, angle: number, ownerId: number,
    seg: { a: number; b: number } | null, unbreakable: boolean): number;
  /** Player id for an NPC name, or undefined. */
  ownerId(name: string): number | undefined;
}

/** Places the map's buildings. Throws on a segment naming an unknown post, so typos show up at start. */
export function placeMapBuildings(map: MapDef, w: MapBuilder): void {
  const unbreakable = map.protectBuildings ?? true;
  const ids = new Map<string, number>();
  const owner = (name: string | undefined) => {
    if (!name) return 0;
    const id = w.ownerId(name);
    if (id === undefined) throw new Error(`map "${map.name}": building owner "${name}" is not an NPC on this map`);
    return id;
  };
  const buildings = map.buildings ?? [];
  // Posts and other pieces first, so every segment finds both of its ends.
  for (const b of buildings) {
    if (!("item" in b)) continue;
    const id = w.addMapStructure(b.item, b.at[0], b.at[1], b.angle ?? 0, owner(b.owner), null, unbreakable);
    if (b.id) ids.set(b.id, id);
  }
  for (const b of buildings) {
    if (!("segment" in b)) continue;
    const a = ids.get(b.from), c = ids.get(b.to);
    if (a === undefined || c === undefined) {
      throw new Error(`map "${map.name}": segment joins unknown id "${a === undefined ? b.from : b.to}"`);
    }
    w.addMapStructure(b.segment, 0, 0, 0, owner(b.owner), { a, b: c }, unbreakable);
  }
}

/** A random spot on land inside `area` that `ok` accepts, or null. */
export function spotIn(map: MapDef | null, area: Area, rand: () => number, ok: (x: number, y: number) => boolean): Point | null {
  for (let i = 0; i < 60; i++) {
    const [x, y] = randomPointIn(area, rand);
    if (onLand(map, x, y, 80) && ok(x, y)) return [x, y];
  }
  return null;
}
