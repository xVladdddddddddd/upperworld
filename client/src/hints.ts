// First-time key hints: one short line above the hotbar at the moment it
// becomes useful, each shown once per browser. Goals (data/goals.ts) say what
// to do next; these only say which key. Delete a row to drop a hint.

import { el } from "./icons.ts";

const HINTS = {
  move: [["W", "A", "S", "D"], "to walk, and point with the mouse"],
  hit: [["Click"], "a tree or a rock to gather from it"],
  auto: [["E"], "keeps hitting without holding the button"],
  build: [["3"], "or click a building below, then click to place it"],
  food: [["Q"], "takes out your food. Click to eat and heal"],
  cards: [["Shift", "1"], "or click picks a card"],
  ability: [["R"], "uses your class ability"],
  settlement: [["B"], "opens walls, doors and furniture for a house"],
  trapped: [["Click"], "to break the pit trap that holds you"],
  repair: [["Click"], "your own damaged building to repair it"],
  demolish: [["G"], "takes down your building under the mouse for half its cost"],
} as const;
export type Hint = keyof typeof HINTS;

const KEY = "upperworld.hints";
const SHOW_MS = 9000;

export class Hints {
  private readonly box = document.getElementById("hint")!;
  private seen: Set<string>;
  private readonly queue: Hint[] = [];
  private current: Hint | null = null;
  private timer = 0;

  constructor() {
    let saved: string[] = [];
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]; } catch { /* first visit */ }
    this.seen = new Set(Array.isArray(saved) ? saved : []);
  }

  /** Shows this hint now, or after the one on screen. Does nothing the second time. `urgent` ones don't wait; the other comes back after. */
  show(h: Hint, urgent = false): void {
    if (this.seen.has(h) || this.current === h || this.queue.includes(h)) return;
    if (urgent && this.current) {
      this.queue.unshift(h, this.current);
      return this.next();
    }
    this.queue.push(h);
    if (!this.current) this.next();
  }

  /** The player just did it: no need to tell them (any more). */
  did(h: Hint): void {
    if (this.seen.has(h)) return;
    this.remember(h);
    const i = this.queue.indexOf(h);
    if (i >= 0) this.queue.splice(i, 1);
    if (this.current === h) this.timer = window.setTimeout(() => this.next(), 700);
  }

  reset(): void {
    this.seen.clear();
    this.save();
    this.show("move");
  }

  private next(): void {
    clearTimeout(this.timer);
    const h = this.queue.shift() ?? null;
    this.current = h;
    this.box.classList.toggle("hidden", !h);
    if (!h) return;
    const [keys, text] = HINTS[h];
    this.box.replaceChildren(...keys.map((k) => el("kbd", "", k)), el("span", "", text));
    this.timer = window.setTimeout(() => {
      this.remember(h);
      this.next();
    }, SHOW_MS);
  }

  private remember(h: Hint): void {
    this.seen.add(h);
    this.save();
  }

  private save(): void {
    try { localStorage.setItem(KEY, JSON.stringify([...this.seen])); } catch { /* private window: hints come back next time */ }
  }
}
