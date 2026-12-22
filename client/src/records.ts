// Your best life so far, number by number, kept in this browser. Only for
// looking at: nothing in the game reads it.

import type { DiedMsg } from "@upperworld/shared";
import { formatNumber } from "./hud.ts";
import { el, iconEl, uiIcon, type UiIcon } from "./icons.ts";

export type LifeStats = Pick<DiedMsg, "age" | "kills" | "seconds" | "score">;
const KEYS = ["age", "kills", "seconds", "score"] as const;

const KEY = "upperworld.records";

export function loadRecords(): LifeStats | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as LifeStats | null;
    return r && KEYS.every((k) => Number.isFinite(r[k])) ? r : null;
  } catch {
    return null;
  }
}

/** Saves what this life did better than any before it, and says which numbers those are. The first life beats nothing. */
export function recordLife(life: LifeStats): Set<keyof LifeStats> {
  const old = loadRecords();
  const beaten = new Set<keyof LifeStats>(old ? KEYS.filter((k) => life[k] > old[k]) : []);
  const best = { age: 0, kills: 0, seconds: 0, score: 0 };
  for (const k of KEYS) best[k] = Math.max(life[k], old?.[k] ?? 0);
  try { localStorage.setItem(KEY, JSON.stringify(best)); } catch { /* private window: no records */ }
  return beaten;
}

/** The row of four numbers on the death screen and in the menu; the ones in `beaten` are marked as new records. */
export function lifeStats(l: LifeStats, beaten?: ReadonlySet<keyof LifeStats>): HTMLElement {
  const box = el("div", "death-stats");
  const stat = (key: keyof LifeStats, icon: UiIcon, value: string, label: string) => {
    const best = beaten?.has(key);
    const s = el("div", best ? "best" : "");
    s.append(iconEl(uiIcon(icon)), el("b", "", value), el("small", "", best ? `best ${label}!` : label));
    box.append(s);
  };
  stat("age", "xp", String(l.age), "age");
  stat("kills", "sword", String(l.kills), l.kills === 1 ? "kill" : "kills");
  stat("seconds", "clock", `${Math.floor(l.seconds / 60)}:${String(l.seconds % 60).padStart(2, "0")}`, "time");
  stat("score", "crown", formatNumber(l.score), "score");
  return box;
}
