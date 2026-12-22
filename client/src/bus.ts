// A tiny event bus: main.ts announces what the server just told us, and the
// parts that only react (sound, particles, screen shake) listen. It keeps
// audio.ts and the particle code out of the message handler; removing either is
// removing one line that subscribes it.

import type { AbilityMsg, EffectMsg, FeedMsg, GoalMsg, MarkMsg, StatsMsg } from "@upperworld/shared";
import type { StaticObject } from "./state.ts";

export interface GameEvents {
  effect: EffectMsg;
  /** A floating number appeared: damage (positive) or healing (negative). `mine`: it is on your own body. */
  damage: { x: number; y: number; amount: number; mine: boolean };
  /** Something solid was hit. `blocked`: the tool was too weak. */
  staticHit: { target: StaticObject; angle: number; blocked: boolean };
  /** A building was placed just now, not merely scrolled into view. */
  built: StaticObject;
  /** An arrow or bolt was fired. `kind` is a ProjectileKind. */
  shot: { x: number; y: number; angle: number; kind: number };
  /** Somebody swung or shot; `mine` if it was you. */
  swing: { id: number; weapon: number; x: number; y: number; mine: boolean };
  stats: { prev: StatsMsg; next: StatsMsg };
  ability: AbilityMsg;
  goal: GoalMsg;
  feed: FeedMsg;
  mark: MarkMsg;
  notice: { text: string };
  spawned: { x: number; y: number };
  died: { x: number; y: number };
}

type Handler<K extends keyof GameEvents> = (e: GameEvents[K]) => void;

class Bus {
  private readonly handlers = new Map<keyof GameEvents, Handler<never>[]>();

  on<K extends keyof GameEvents>(name: K, fn: Handler<K>): void {
    const list = this.handlers.get(name);
    if (list) list.push(fn as Handler<never>);
    else this.handlers.set(name, [fn as Handler<never>]);
  }

  emit<K extends keyof GameEvents>(name: K, e: GameEvents[K]): void {
    for (const fn of this.handlers.get(name) ?? []) (fn as Handler<K>)(e);
  }
}

export const bus = new Bus();
