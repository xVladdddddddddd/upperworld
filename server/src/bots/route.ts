// The few detours a person knows by heart: cross the river at a bridge, and go
// in and out of a boss arena by its zig-zag door. Everything in between is a
// straight line (walker.ts steps around small things).

import { ARENAS, BRIDGE_HALF, RIVER_BOTTOM, RIVER_TOP, ROADS, type ArenaDef, type Point } from "@upperworld/shared";

/** A bridge further out of the way than this isn't worth it: wade. */
const MAX_DETOUR = 2600;
const BRIDGES = ROADS.filter((r) => r.vertical).map((r) => r.at);

/** Where to walk now to end up at (tx, ty). Keep one per bot: it remembers how far through a door it is. */
export class Route {
  private door: ArenaDef | null = null;
  private inward = false;
  private step = 0;

  constructor(private readonly roads: boolean, private readonly arenas: boolean) {}

  reset(): void {
    this.door = null;
  }

  /** `fast` = the river doesn't bother this player (Flipper Hat, Pathfinder). */
  next(x: number, y: number, tx: number, ty: number, fast = false): Point {
    if (this.arenas) {
      for (const a of ARENAS) {
        const inside = within(a, x, y), wants = within(a, tx, ty);
        if (this.door === a && this.inward !== wants) this.door = null; // changed our mind
        if (this.door !== a && inside === wants) continue;
        if (this.door !== a) {
          this.door = a;
          this.inward = wants;
          this.step = 0;
        }
        const way = doorway(a);
        if (!this.inward) way.reverse();
        while (this.step < way.length && Math.hypot(way[this.step][0] - x, way[this.step][1] - y) < 30) this.step++;
        if (this.step < way.length) {
          // Still on the way to the outer end: use the bridge if that's across the river.
          return this.step === 0 && this.inward ? this.bridge(x, y, way[0][0], way[0][1], fast) : way[this.step];
        }
        this.door = null;
      }
    }
    return this.bridge(x, y, tx, ty, fast);
  }

  private bridge(x: number, y: number, tx: number, ty: number, fast: boolean): Point {
    const mid = (RIVER_TOP + RIVER_BOTTOM) / 2;
    if (!this.roads || fast || (y < mid) === (ty < mid) && (y < RIVER_TOP || y > RIVER_BOTTOM)) return [tx, ty];
    let best = 0, bestD = Infinity;
    for (const b of BRIDGES) {
      const d = Math.abs(x - b) + Math.abs(tx - b);
      if (d < bestD) { best = b; bestD = d; }
    }
    const onIt = Math.abs(x - best) < BRIDGE_HALF - 25;
    const inWater = y > RIVER_TOP && y < RIVER_BOTTOM;
    if (inWater && !onIt) return [tx, ty]; // already wet
    if (bestD - Math.abs(tx - x) > MAX_DETOUR) return [tx, ty];
    const south = ty > mid;
    if (onIt && y > RIVER_TOP - 120 && y < RIVER_BOTTOM + 120) return [best, south ? RIVER_BOTTOM + 140 : RIVER_TOP - 140];
    return [best, south ? RIVER_TOP - 80 : RIVER_BOTTOM + 80];
  }
}

const within = (a: ArenaDef, x: number, y: number) => Math.hypot(x - a.x, y - a.y) < a.radius;

/** From outside to inside, around the two rocks that guard the gap. */
function doorway(a: ArenaDef): Point[] {
  const c = Math.cos(a.entranceAngle), s = Math.sin(a.entranceAngle);
  // (out along the entrance's direction, sideways)
  const at = (out: number, side: number): Point => [a.x + c * out - s * side, a.y + s * out + c * side];
  const g = a.entranceGuard, r = a.radius;
  return [at(r + g + 220, 0), at(r + g, 130), at(r, 0), at(r - g, -130), at(r - g - 200, 0)];
}
