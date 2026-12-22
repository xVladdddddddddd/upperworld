// The fallen star event (shared/src/data/events.ts): every few minutes a big
// glowing rock lands somewhere, marked on everyone's minimap. It is an animal
// row that never moves, so hitting it, its health bar and its shared loot all
// work like a boss's. This file only keeps the timetable.

import { ANIMALS, EffectKind, FeedKind, MarkKind, STAR, TICK_RATE } from "@upperworld/shared";
import type { Animal } from "./entities.ts";

export interface StarWorld {
  readonly tickNo: number;
  rand(): number;
  /** An open spot for it, or null when none was found. */
  spot(): [number, number] | null;
  spawn(x: number, y: number): Animal;
  alive(a: Animal): boolean;
  remove(a: Animal): void;
  feed(kind: number, text: string): void;
  mark(id: number, kind: number, x: number, y: number, seconds: number): void;
  effect(kind: number, arg: number, x: number, y: number, angle: number): void;
}

const STAR_MARK = 1;
const seconds = (s: number) => Math.round(s * TICK_RATE);

export class Stars {
  private nextWarn = seconds(STAR.firstSeconds - STAR.warnSeconds);
  private landing: { x: number; y: number; tick: number } | null = null;
  star: Animal | null = null;
  private burnsOut = 0;

  constructor(private readonly w: StarWorld) {}

  update(): void {
    const w = this.w;
    if (this.star && !w.alive(this.star)) {
      this.star = null;
      w.mark(STAR_MARK, MarkKind.Star, 0, 0, 0);
    }
    if (this.star && w.tickNo >= this.burnsOut) {
      w.remove(this.star);
      this.star = null;
      w.mark(STAR_MARK, MarkKind.Star, 0, 0, 0);
      w.feed(FeedKind.Event, "The fallen star burned out");
    }
    if (this.landing && w.tickNo >= this.landing.tick) {
      const { x, y } = this.landing;
      this.landing = null;
      this.star = w.spawn(x, y);
      this.burnsOut = w.tickNo + seconds(STAR.lifeSeconds);
      w.effect(EffectKind.StarLand, 0, x, y, 0);
      w.mark(STAR_MARK, MarkKind.Star, x, y, STAR.lifeSeconds);
      w.feed(FeedKind.Event, "A star has fallen! Break it for gold and gems");
    }
    if (w.tickNo >= this.nextWarn && !this.landing && !this.star) {
      this.nextWarn = w.tickNo + seconds(STAR.everySeconds);
      const at = w.spot();
      if (!at) return;
      this.landing = { x: at[0], y: at[1], tick: w.tickNo + seconds(STAR.warnSeconds) };
      w.mark(STAR_MARK, MarkKind.Star, at[0], at[1], STAR.warnSeconds + STAR.lifeSeconds);
      w.feed(FeedKind.Event, `A star is falling. Look for the mark on your map`);
    }
  }

  /** For someone who joins while a star is up: the mark they missed. */
  current(): { id: number; kind: number; x: number; y: number; seconds: number } | null {
    const left = (tick: number) => Math.ceil((tick - this.w.tickNo) / TICK_RATE);
    if (this.star) return { id: STAR_MARK, kind: MarkKind.Star, x: this.star.x, y: this.star.y, seconds: left(this.burnsOut) };
    if (this.landing) return { id: STAR_MARK, kind: MarkKind.Star, x: this.landing.x, y: this.landing.y, seconds: left(this.landing.tick) + STAR.lifeSeconds };
    return null;
  }

  /** The gem that comes on top of the gold: which one, and how much to share out. */
  gem(): readonly [number, number] {
    return [STAR.gems[Math.floor(this.w.rand() * STAR.gems.length)], STAR.gemAmount];
  }
}

export const isStar = (a: Animal): boolean => ANIMALS[a.kind] === ANIMALS[STAR.kind];
