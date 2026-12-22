// The Sun Pit: our version of moomoo's boss arena. Same idea as MOOSTAFA's
// ring of stone in the middle of the desert: a solid wall of rock with one way
// in, a boss, its pet, and a loot pinata that pays whoever lands the last hit.
// Like moomoo's, the way in is a zig-zag: a gap in the wall with a rock just
// inside and just outside it, so you step around them, and the gap is too
// narrow for DUNEHORN (fight it from the doorway, as moomoo players did).
// Ours is guarded by DUNEHORN (a desert ox with a wide horn swipe), CACKLE (a
// hyena that charges) and the SUN URN. Cacti inside are there on purpose:
// Cackle is stunned when its charge rams something it can't break.
//
// The Frost Hollow is its twin at the other end of the middle road: a ring in
// the snow, guarded by RIMEMAW and a few wolves.
//
// They are only built on the default map. Set ARENA_ENABLED to false to remove
// them (ring, floor, bosses and all), delete a row of ARENAS to drop one, or a
// row in `spawns` to drop one boss.

import { DESERT_START, MAP_SIZE, SNOW_END } from "../constants.ts";
import { AnimalKind, type AnimalKindT } from "./animals.ts";
import { ResourceKind, type ResourceKindId } from "./resources.ts";

export const ARENA_ENABLED = true;

export interface ArenaSpawn {
  readonly kind: AnimalKindT;
  /** Offset from the arena's centre. */
  readonly at: readonly [number, number];
  /** Comes back here this long after it dies (moomoo: MOOFIE 30 s, MOOSTAFA 60 s, Treasure 120 s). */
  readonly respawnSeconds: number;
}

export interface ArenaDef {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  /** Radius of the ring of rocks, centre to centre. */
  readonly radius: number;
  /** Rocks around the full circle, before the entrance is cut. */
  readonly rocks: number;
  readonly rockSize: number;
  /** Every Nth rock is a gem ore instead of stone, so the arena is worth visiting with a good pickaxe. */
  readonly oreEvery: number;
  readonly ore: ResourceKindId;
  /** Where the way in faces (radians; -PI/2 is north, toward the river) and how many rocks it removes (odd keeps it centred). */
  readonly entranceAngle: number;
  readonly entranceRocks: number;
  /** A rock this far inside and outside the gap, on its centre line, makes the zig-zag. 0 for a straight way in. */
  readonly entranceGuard: number;
  /** Fixed nodes inside the ring, as offsets from the centre. */
  readonly inside: readonly { readonly kind: ResourceKindId; readonly at: readonly [number, number] }[];
  /** Bosses that walk this far from their spawn drop the chase and walk home. */
  readonly leash: number;
  readonly spawns: readonly ArenaSpawn[];
}

export const ARENA: ArenaDef = {
  name: "Sun Pit",
  x: MAP_SIZE / 2,
  y: DESERT_START + 1200,
  radius: 650,
  // 26 rocks of this size touch each other, so the wall has no gaps.
  rocks: 26,
  rockSize: 85,
  oreEvery: 4,
  ore: ResourceKind.RubyOre,
  entranceAngle: -Math.PI / 2,
  entranceRocks: 1,
  entranceGuard: 190,
  inside: [
    { kind: ResourceKind.Cactus, at: [-300, 120] },
    { kind: ResourceKind.Cactus, at: [280, 200] },
    { kind: ResourceKind.Cactus, at: [200, -270] },
  ],
  leash: 1000,
  spawns: [
    { kind: AnimalKind.SunUrn, at: [0, 0], respawnSeconds: 120 },
    { kind: AnimalKind.Dunehorn, at: [0, 260], respawnSeconds: 60 },
    { kind: AnimalKind.Cackle, at: [-260, -120], respawnSeconds: 30 },
  ],
};

export const FROST_HOLLOW: ArenaDef = {
  name: "Frost Hollow",
  x: MAP_SIZE / 2,
  y: SNOW_END - 1200,
  radius: 650,
  rocks: 26,
  rockSize: 85,
  oreEvery: 4,
  ore: ResourceKind.SapphireOre,
  entranceAngle: Math.PI / 2,
  entranceRocks: 1,
  entranceGuard: 190,
  inside: [
    { kind: ResourceKind.PineTree, at: [-330, 160] },
    { kind: ResourceKind.PineTree, at: [320, -210] },
    { kind: ResourceKind.EmeraldOre, at: [-240, -340] },
  ],
  leash: 1000,
  spawns: [
    { kind: AnimalKind.Rimemaw, at: [0, -120], respawnSeconds: 75 },
    { kind: AnimalKind.Wolf, at: [-220, 60], respawnSeconds: 40 },
    { kind: AnimalKind.Wolf, at: [230, 80], respawnSeconds: 40 },
  ],
};

/** Every arena on the default map. The Sun Pit is the one exported as ARENA. */
export const ARENAS: readonly ArenaDef[] = [ARENA, FROST_HOLLOW];

/** How far from the centre the arena's rocks reach (outer guard included), for keeping other nodes away. */
export function arenaExtent(a: ArenaDef = ARENA): number {
  return a.radius + a.entranceGuard + a.rockSize;
}

/** Centres of the ring's rocks, with the entrance cut out, plus the two rocks guarding it. */
export function arenaRocks(a: ArenaDef = ARENA): { kind: ResourceKindId; x: number; y: number }[] {
  const out: { kind: ResourceKindId; x: number; y: number }[] = [];
  const step = (Math.PI * 2) / a.rocks;
  for (let i = 0; i < a.rocks; i++) {
    const ang = a.entranceAngle + i * step;
    // The entrance is centred on entranceAngle: skip the rocks nearest it.
    if (Math.min(i, a.rocks - i) <= (a.entranceRocks - 1) / 2) continue;
    out.push({
      kind: i % a.oreEvery === a.oreEvery - 1 ? a.ore : ResourceKind.Stone,
      x: a.x + Math.cos(ang) * a.radius,
      y: a.y + Math.sin(ang) * a.radius,
    });
  }
  if (a.entranceGuard) {
    for (const r of [a.radius - a.entranceGuard, a.radius + a.entranceGuard]) {
      out.push({ kind: ResourceKind.Stone, x: a.x + Math.cos(a.entranceAngle) * r, y: a.y + Math.sin(a.entranceAngle) * r });
    }
  }
  return out;
}
