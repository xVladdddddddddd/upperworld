// Arrow keys toward a spot, for anything the server drives (map NPCs in
// npc.ts, bots in bots/). They walk in straight lines; if something blocks
// them they sidestep for a moment and try again, which gets them round a tree
// or a house corner. Longer detours are the caller's job.

import { Move } from "@upperworld/shared";
import type { Player } from "./entities.ts";

/** Moving less than this per tick while trying to walk counts as stuck. */
const STUCK_SPEED = 1.5;
const STUCK_TICKS = 12;
const SIDESTEP_TICKS = 14;
/** Not getting closer for this long is stuck too: rocking left and right against a rock. */
const NO_PROGRESS_TICKS = 50;

export class Walker {
  private lastX = 0;
  private lastY = 0;
  private stuckTicks = 0;
  private sidestepTicks = 0;
  private sidestepDir = 1;
  private goalX = 0;
  private goalY = 0;
  private closest = Infinity;
  private noProgress = 0;
  /** Sidesteps since the last reset(), so callers can give up on a spot they can't reach. */
  sidesteps = 0;

  constructor(private readonly rand: () => number) {}

  reset(): void {
    this.stuckTicks = this.sidestepTicks = this.sidesteps = this.noProgress = 0;
    this.closest = Infinity;
  }

  /** The Move bits that walk `p` toward (x, y); `dead` is how close counts as there on each axis. */
  steer(p: Player, x: number, y: number, dead: number): number {
    let dx = x - p.x, dy = y - p.y;
    const moved = Math.hypot(p.x - this.lastX, p.y - this.lastY);
    this.lastX = p.x;
    this.lastY = p.y;
    const d = Math.hypot(dx, dy);
    if (d < this.closest - 10 || d < 100 || Math.abs(x - this.goalX) + Math.abs(y - this.goalY) > 60) {
      this.closest = d;
      this.goalX = x;
      this.goalY = y;
      this.noProgress = 0;
    } else this.noProgress++;
    if (this.sidestepTicks > 0) {
      this.sidestepTicks--;
      [dx, dy] = [-dy * this.sidestepDir, dx * this.sidestepDir];
    } else if (Math.hypot(dx, dy) > dead && moved < STUCK_SPEED) {
      if (++this.stuckTicks > STUCK_TICKS) {
        this.stuckTicks = 0;
        this.sidestepTicks = SIDESTEP_TICKS;
        this.sidestepDir = this.rand() < 0.5 ? 1 : -1;
        this.sidesteps++;
      }
    } else {
      this.stuckTicks = 0;
      if (this.noProgress > NO_PROGRESS_TICKS) {
        this.noProgress = 0;
        this.closest = d;
        // Longer than a normal sidestep: a short one is what didn't help.
        this.sidestepTicks = SIDESTEP_TICKS * 2;
        this.sidestepDir = this.rand() < 0.5 ? 1 : -1;
        this.sidesteps++;
      }
    }
    return moveKeys(dx, dy, dead);
  }
}

/**
 * Arrow keys for a direction. A key is pressed for an axis that matters: a big
 * share of the way, or far enough off (a river current pushing sideways) that
 * it needs fixing.
 */
export function moveKeys(dx: number, dy: number, dead = 0): number {
  let m = 0;
  const big = Math.max(Math.abs(dx), Math.abs(dy));
  const press = (d: number) => d > dead && (d > big * 0.4 || d > 50);
  if (press(dx)) m |= Move.Right;
  if (press(-dx)) m |= Move.Left;
  if (press(dy)) m |= Move.Down;
  if (press(-dy)) m |= Move.Up;
  return m;
}
