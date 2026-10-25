// Scatters resource nodes over the map. Placement follows the design doc's
// "Map and biomes" and "Rarity and spawn" tables. A fixed seed makes every
// server start with the same map, which helps when reproducing bugs.

import {
  ARENA, ARENA_ENABLED, DESERT_START, MAP_SIZE, RESOURCES, RIVER_BOTTOM, RIVER_TOP, ResourceKind, SNOW_END,
  arenaRocks, createRng, type ResourceKindId,
} from "@upperworld/shared";
import { Resource } from "./entities.ts";
import { SpatialGrid } from "./grid.ts";

/** Empty space kept between two nodes, so players can walk between them. */
const GAP = 60;
/** Distance kept from the map edge. */
const EDGE = 150;

interface Band { y0: number; y1: number }
const SNOW: Band = { y0: EDGE, y1: SNOW_END };
const NORTH_GRASS: Band = { y0: SNOW_END, y1: RIVER_TOP - 100 };
const SOUTH_GRASS: Band = { y0: RIVER_BOTTOM + 100, y1: DESERT_START };
const DESERT: Band = { y0: DESERT_START, y1: MAP_SIZE - EDGE };
const GRASS = [NORTH_GRASS, SOUTH_GRASS];

/** `arena`: build the Sun Pit (data/arena.ts) and keep random nodes out of it. */
export function generateResources(seed: number, arena = ARENA_ENABLED): Resource[] {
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
  /** Inside the arena's ring, where only the arena's own nodes go. */
  const reserved = arena ? ARENA.radius + ARENA.rockSize + GAP : 0;

  /** Tries to place one node at (x, y); fails if it would overlap another. */
  const tryPlace = (kind: ResourceKindId, x: number, y: number): boolean => {
    const def = RESOURCES[kind];
    const size = Math.round(def.minSize + rand() * (def.maxSize - def.minSize));
    if (x < EDGE || y < EDGE || x > MAP_SIZE - EDGE || y > MAP_SIZE - EDGE) return false;
    if (reserved && (x - ARENA.x) ** 2 + (y - ARENA.y) ** 2 < (reserved + size) ** 2) return false;
    nearby.length = 0;
    grid.query(x - size - GAP - 100, y - size - GAP - 100, x + size + GAP + 100, y + size + GAP + 100, nearby);
    for (const id of nearby) {
      const o = out[id];
      const min = o.size + size + GAP;
      if ((o.x - x) ** 2 + (o.y - y) ** 2 < min * min) return false;
    }
    put(kind, x, y, size);
    return true;
  };

  /** Places `count` nodes spread over the given bands (weighted by area). */
  const scatter = (kind: ResourceKindId, count: number, bands: Band[]) => {
    const total = bands.reduce((s, b) => s + (b.y1 - b.y0), 0);
    for (let placed = 0, tries = 0; placed < count && tries < count * 30; tries++) {
      let t = rand() * total;
      let band = bands[0];
      for (const b of bands) {
        if (t < b.y1 - b.y0) { band = b; break; }
        t -= b.y1 - b.y0;
      }
      const x = EDGE + rand() * (MAP_SIZE - 2 * EDGE);
      const y = band.y0 + rand() * (band.y1 - band.y0);
      if (tryPlace(kind, x, y)) placed++;
    }
  };

  /** Small groups of rare gems, so the best loot is worth fighting over. */
  const cluster = (kind: ResourceKindId, clusters: number, perCluster: number, pickCenter: () => [number, number]) => {
    for (let c = 0; c < clusters; c++) {
      const [cx, cy] = pickCenter();
      for (let i = 0, tries = 0; i < perCluster && tries < 40; tries++) {
        const a = rand() * Math.PI * 2;
        const d = 130 + rand() * 120;
        if (tryPlace(kind, cx + Math.cos(a) * d, cy + Math.sin(a) * d)) i++;
      }
    }
  };
  const anyX = () => EDGE + 300 + rand() * (MAP_SIZE - 2 * EDGE - 600);

  // The Sun Pit: a ring of big rocks with one gap, and a few cacti inside.
  if (arena) {
    for (const r of arenaRocks()) put(r.kind, r.x, r.y, ARENA.rockSize);
    for (const n of ARENA.inside) {
      const def = RESOURCES[n.kind];
      put(n.kind, ARENA.x + n.at[0], ARENA.y + n.at[1], Math.round((def.minSize + def.maxSize) / 2));
    }
  }

  // Rare clusters first, so common nodes fill in around them.
  cluster(ResourceKind.DiamondOre, 8, 3, () => [anyX(), rand() < 0.5 ? RIVER_TOP - 260 : RIVER_BOTTOM + 260]);
  cluster(ResourceKind.EmeraldOre, 7, 3, () => [anyX(), EDGE + 350 + rand() * 900]);

  // Grassland: moomoo's trees, bushes and stone, plus the tier 3 ores.
  scatter(ResourceKind.Tree, 380, GRASS);
  scatter(ResourceKind.Bush, 140, GRASS);
  scatter(ResourceKind.Stone, 150, GRASS);
  scatter(ResourceKind.IronOre, 35, GRASS);
  scatter(ResourceKind.CoalOre, 30, GRASS);
  scatter(ResourceKind.GoldOre, 30, GRASS);
  scatter(ResourceKind.SilverOre, 25, GRASS);

  // Snow: pines, stone and sapphire.
  scatter(ResourceKind.PineTree, 110, [SNOW]);
  scatter(ResourceKind.Stone, 40, [SNOW]);
  scatter(ResourceKind.SapphireOre, 30, [SNOW]);

  // Desert: dry bushes for wood, cacti for food, stone and ruby.
  scatter(ResourceKind.DesertBush, 90, [DESERT]);
  scatter(ResourceKind.Cactus, 80, [DESERT]);
  scatter(ResourceKind.Stone, 40, [DESERT]);
  scatter(ResourceKind.RubyOre, 30, [DESERT]);

  return out;
}
