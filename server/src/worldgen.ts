// Scatters resource nodes over the map. Placement follows the design doc's
// "Map and biomes" and "Rarity and spawn" tables, gathered into forests, ore
// veins and clearings instead of spread evenly, so places look different from
// each other. A fixed seed makes every server start with the same map, which
// helps when reproducing bugs.

import {
  ARENAS, ARENA_ENABLED, ROAD_HALF, RULES, DESERT_START, MAP_SIZE, RESOURCES, RIVER_BOTTOM, RIVER_TOP, ResourceKind, SNOW_END,
  arenaExtent, arenaRocks, createRng, onRoad, type ResourceKindId,
} from "@upperworld/shared";
import { Resource } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";

/** Empty space kept between two nodes, so players can walk between them. */
const GAP = 60;
/** Trees in a forest stand closer; their trunks are small, so you still fit through. */
const FOREST_GAP = 22;
/** Distance kept from the map edge. */
const EDGE = 150;

interface Band { y0: number; y1: number }
const SNOW: Band = { y0: EDGE, y1: SNOW_END };
const NORTH_GRASS: Band = { y0: SNOW_END, y1: RIVER_TOP - 100 };
const SOUTH_GRASS: Band = { y0: RIVER_BOTTOM + 100, y1: DESERT_START };
const DESERT: Band = { y0: DESERT_START, y1: MAP_SIZE - EDGE };
const GRASS = [NORTH_GRASS, SOUTH_GRASS];

/**
 * Smooth random hills between 0 and 1, about `cell` units across: random
 * values on a lattice, blended in between (value noise).
 */
function hills(seed: number, cell: number): (x: number, y: number) => number {
  const at = (i: number, j: number) => {
    let h = Math.imul(i, 0x27d4eb2f) ^ Math.imul(j, 0x165667b1) ^ seed;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell);
    const fx = ease(x / cell - i), fy = ease(y / cell - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

/** `arena`: build the arenas (data/arena.ts) and keep random nodes out of them. `roads`: keep the roads clear. */
export function generateResources(seed: number, arena = ARENA_ENABLED, roads = RULES.roads): Resource[] {
  const rand = createRng(seed);
  const out: Resource[] = [];
  const grid = new SpatialGrid(MAP_SIZE, 300);
  const nearby: number[] = [];

  /** Places a node with no checks. */
  const put = (kind: ResourceKindId, x: number, y: number, size: number) => {
    const r = new Resource(out.length, kind, x, y, size, size * RESOURCES[kind].colliderScale);
    out.push(r);
    grid.insert(r.id, x, y, size);
  };
  /** Inside an arena's ring, where only the arena's own nodes go. */
  const inArena = (x: number, y: number, size: number) =>
    arena && ARENAS.some((a) => (x - a.x) ** 2 + (y - a.y) ** 2 < (arenaExtent(a) + GAP + size) ** 2);

  /** Tries to place one node at (x, y); fails if it would overlap another. */
  const tryPlace = (kind: ResourceKindId, x: number, y: number, gap = GAP): boolean => {
    const def = RESOURCES[kind];
    const size = Math.round(def.minSize + rand() * (def.maxSize - def.minSize));
    if (x < EDGE || y < EDGE || x > MAP_SIZE - EDGE || y > MAP_SIZE - EDGE) return false;
    if (inArena(x, y, size) || (roads && onRoad(x, y, ROAD_HALF + size))) return false;
    nearby.length = 0;
    grid.query(x - size - gap - 100, y - size - gap - 100, x + size + gap + 100, y + size + gap + 100, nearby);
    for (const id of nearby) {
      const o = out[id];
      const min = o.size + size + gap;
      if ((o.x - x) ** 2 + (o.y - y) ** 2 < min * min) return false;
    }
    put(kind, x, y, size);
    return true;
  };

  /**
   * Places `count` nodes over the given bands (weighted by area). `where`
   * gives the chance (0 to 1) that a spot is used: a forest's shape.
   */
  const scatter = (kind: ResourceKindId, count: number, bands: Band[], where?: (x: number, y: number) => number, gap = GAP) => {
    const total = bands.reduce((s, b) => s + (b.y1 - b.y0), 0);
    for (let placed = 0, tries = 0; placed < count && tries < count * 60; tries++) {
      let t = rand() * total;
      let band = bands[0];
      for (const b of bands) {
        if (t < b.y1 - b.y0) { band = b; break; }
        t -= b.y1 - b.y0;
      }
      const x = EDGE + rand() * (MAP_SIZE - 2 * EDGE);
      const y = band.y0 + rand() * (band.y1 - band.y0);
      if (where && rand() > where(x, y)) continue;
      if (tryPlace(kind, x, y, gap)) placed++;
    }
  };

  /** Small groups of rare gems, so the best loot is worth fighting over. */
  const cluster = (kind: ResourceKindId, clusters: number, perCluster: number, pickCenter: () => [number, number]) => {
    for (let c = 0; c < clusters; c++) {
      const [cx, cy] = pickCenter();
      for (let i = 0, tries = 0; i < perCluster && tries < 40; tries++) {
        const a = rand() * Math.PI * 2;
        const d = (perCluster > 3 ? 110 : 130) + rand() * 120;
        if (tryPlace(kind, cx + Math.cos(a) * d, cy + Math.sin(a) * d)) i++;
      }
    }
  };
  const anyX = () => EDGE + 300 + rand() * (MAP_SIZE - 2 * EDGE - 600);

  // The arenas: a ring of big rocks with one gap, and a few nodes inside.
  if (arena) {
    for (const a of ARENAS) {
      for (const r of arenaRocks(a)) put(r.kind, r.x, r.y, a.rockSize);
      for (const n of a.inside) {
        const def = RESOURCES[n.kind];
        put(n.kind, a.x + n.at[0], a.y + n.at[1], Math.round((def.minSize + def.maxSize) / 2));
      }
    }
  }

  // Rare clusters first, so common nodes fill in around them.
  cluster(ResourceKind.DiamondOre, 8, 3, () => [anyX(), rand() < 0.5 ? RIVER_TOP - 260 : RIVER_BOTTOM + 260]);
  cluster(ResourceKind.EmeraldOre, 7, 3, () => [anyX(), EDGE + 350 + rand() * 900]);

  // Ore veins: a few of the same ore side by side, worth building next to.
  const grassY = () => {
    const b = GRASS[rand() < 0.5 ? 0 : 1];
    return b.y0 + 250 + rand() * (b.y1 - b.y0 - 500);
  };
  for (const [kind, veins] of [[ResourceKind.IronOre, 5], [ResourceKind.CoalOre, 5], [ResourceKind.GoldOre, 6], [ResourceKind.SilverOre, 5]] as const) {
    cluster(kind, veins, 4, () => [anyX(), grassY()]);
  }
  cluster(ResourceKind.SapphireOre, 5, 3, () => [anyX(), EDGE + 250 + rand() * (SNOW_END - 600)]);
  cluster(ResourceKind.RubyOre, 5, 3, () => [anyX(), DESERT_START + 250 + rand() * (MAP_SIZE - DESERT_START - 600)]);

  // Grassland: forests where the hills are high, berry patches in the clearings,
  // and enough of everything in between that no spawn is far from wood and food.
  const wood = hills(seed, 1500);
  const patch = hills(seed ^ 0x51f3, 900);
  const forest = (x: number, y: number) => Math.max(0, wood(x, y) - 0.45) * 2.2;
  const clearing = (x: number, y: number) => Math.max(0, patch(x, y) - 0.5) * 2 * (1 - wood(x, y) * 0.7);
  scatter(ResourceKind.Tree, 290, GRASS, forest, FOREST_GAP);
  scatter(ResourceKind.Tree, 150, GRASS);
  scatter(ResourceKind.Bush, 80, GRASS, clearing, FOREST_GAP);
  scatter(ResourceKind.Bush, 80, GRASS);
  scatter(ResourceKind.Stone, 70, GRASS, (x, y) => 1 - wood(x, y));
  scatter(ResourceKind.Stone, 90, GRASS);
  scatter(ResourceKind.IronOre, 18, GRASS);
  scatter(ResourceKind.CoalOre, 14, GRASS);
  scatter(ResourceKind.GoldOre, 16, GRASS);
  scatter(ResourceKind.SilverOre, 12, GRASS);

  // Snow: pines, stone and sapphire.
  scatter(ResourceKind.PineTree, 80, [SNOW], forest, FOREST_GAP);
  scatter(ResourceKind.PineTree, 45, [SNOW]);
  scatter(ResourceKind.Stone, 40, [SNOW]);
  scatter(ResourceKind.SapphireOre, 15, [SNOW]);

  // Desert: dry bushes for wood, cacti for food, stone and ruby.
  scatter(ResourceKind.DesertBush, 90, [DESERT]);
  scatter(ResourceKind.Cactus, 45, [DESERT], clearing, FOREST_GAP);
  scatter(ResourceKind.Cactus, 40, [DESERT]);
  scatter(ResourceKind.Stone, 40, [DESERT]);
  scatter(ResourceKind.RubyOre, 15, [DESERT]);

  return out;
}
