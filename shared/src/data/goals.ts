// Goals: the short list of "do this next" shown to a new player. Each row
// waits for a number of game events of one kind and pays a reward. They run in
// order, once per visit (dying keeps your place), and nothing depends on them:
// RULES.goals = false hides them.

import { Material } from "./resources.ts";
import { ItemGroup } from "./items.ts";
import { RULES } from "./rules.ts";

export type GoalKind = "gather" | "place" | "eat" | "class" | "age" | "hat" | "hunt" | "ability" | "room" | "forge" | "boss" | "perk";

export interface GoalDef {
  readonly text: string;
  /** How, in a few words: the key to press or where to look. */
  readonly hint: string;
  readonly kind: GoalKind;
  /** Material, ItemGroup, class tier or age it must match; left out = any. For "age", the age to reach. */
  readonly arg?: number;
  readonly count: number;
  readonly xp: number;
  readonly gold: number;
}

const ALL_GOALS: readonly GoalDef[] = [
  { text: "Gather 30 wood", hint: "Hit trees with left click, or press E to keep hitting", kind: "gather", arg: Material.Wood, count: 30, xp: 120, gold: 20 },
  { text: "Gather 20 stone", hint: "Grey rocks give stone", kind: "gather", arg: Material.Stone, count: 20, xp: 120, gold: 20 },
  { text: "Build a windmill", hint: "Pick it from the bar and click. It earns gold for you", kind: "place", arg: ItemGroup.Mill, count: 1, xp: 200, gold: 40 },
  { text: "Choose your class", hint: "At age 3, pick Melee or Archer", kind: "class", count: 1, xp: 200, gold: 40 },
  { text: "Eat something", hint: "Red bushes give food. Q, then click", kind: "eat", count: 1, xp: 120, gold: 20 },
  { text: "Use your ability", hint: "Press R", kind: "ability", count: 1, xp: 160, gold: 30 },
  { text: "Protect your windmills", hint: "Place 4 walls or spikes around them", kind: "place", arg: ItemGroup.Wall, count: 4, xp: 300, gold: 60 },
  { text: "Hunt an animal", hint: "Cows and pigs don't fight back", kind: "hunt", count: 1, xp: 300, gold: 50 },
  { text: "Get a hat with a power", hint: "Press H. The Winter Cap is the cheapest", kind: "hat", count: 1, xp: 400, gold: 0 },
  { text: "Mine 15 gold ore", hint: "Rocks with yellow spots. Needs a sword or better", kind: "gather", arg: Material.Gold, count: 15, xp: 400, gold: 100 },
  { text: "Close a room", hint: "Press B: posts first, then walls and a door between them", kind: "room", count: 1, xp: 600, gold: 100 },
  { text: "Reach age 10", hint: "Your class splits in two", kind: "age", arg: 10, count: 1, xp: 0, gold: 250 },
  { text: "Pick a perk", hint: "From age 12, almost every age offers three", kind: "perk", count: 1, xp: 400, gold: 100 },
  { text: "Forge your weapon", hint: "Build an anvil at age 11 and hit it with 100 silver", kind: "forge", count: 1, xp: 1000, gold: 300 },
  { text: "Defeat a boss or a fallen star", hint: "Arenas lie at the top and bottom of the middle road", kind: "boss", count: 1, xp: 1500, gold: 1000 },
];

/** The goals of this game: one about a feature that is switched off would block all the ones after it. */
export const GOALS: readonly GoalDef[] = ALL_GOALS.filter((g) => (g.kind !== "ability" || RULES.abilities) && (g.kind !== "perk" || RULES.perks));
