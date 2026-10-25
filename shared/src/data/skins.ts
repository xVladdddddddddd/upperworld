// Ore weapon skins (design doc, "Resources and gathering"). They replace
// moomoo's kill-based gold/diamond/ruby variants: you forge them at your anvil
// (an age 11 building), one stage at a time, paying that stage's ore. Your
// skin colours every weapon you hold. Death resets it, like everything else.
// Tune or delete rows freely.

import { Material, type MaterialId } from "./resources.ts";

export const WeaponSkin = { None: 0, Silver: 1, Sapphire: 2, Ruby: 3, Emerald: 4, Diamond: 5 } as const;

export interface SkinDef {
  readonly name: string;
  /** Hitting your anvil with this much `material` forges this stage (from the one before). */
  readonly material: MaterialId;
  readonly cost: number;
  /** Multiplies weapon damage. */
  readonly damageMult: number;
  /** Divides reload time (emerald swings faster). */
  readonly attackSpeedMult: number;
  /** Bleeding on hit, as moomoo's ruby: damage per second for a few seconds. */
  readonly bleedDps: number;
  readonly bleedSeconds: number;
  /** Blade colour, and a darker edge. */
  readonly color: string;
  readonly edge: string;
}

const base = { attackSpeedMult: 1, bleedDps: 0, bleedSeconds: 0 };

/** Indexed by WeaponSkin, in forging order. */
export const SKINS: readonly SkinDef[] = [
  { name: "", material: Material.Wood, cost: 0, damageMult: 1, ...base, color: "#c9cdd1", edge: "#9aa0a6" },
  { name: "Silver", material: Material.Silver, cost: 100, damageMult: 1.03, ...base, color: "#eef1f4", edge: "#b9c0c7" },
  { name: "Sapphire", material: Material.Sapphire, cost: 100, damageMult: 1.06, ...base, color: "#5a6fe0", edge: "#3a48a8" },
  { name: "Ruby", material: Material.Ruby, cost: 100, damageMult: 1.08, ...base, bleedDps: 4, bleedSeconds: 3, color: "#d24848", edge: "#962a2a" },
  { name: "Emerald", material: Material.Emerald, cost: 80, damageMult: 1.1, ...base, attackSpeedMult: 1.1, color: "#3fc277", edge: "#24854d" },
  { name: "Diamond", material: Material.Diamond, cost: 80, damageMult: 1.12, ...base, color: "#7fe3e6", edge: "#3aa3a6" },
];

/** Leaderboard value of one unit of each gem, so miners rank up (gold counts 1). */
export const GEM_SCORE: Partial<Record<number, number>> = {
  [Material.Sapphire]: 2,
  [Material.Ruby]: 3,
  [Material.Emerald]: 4,
  [Material.Diamond]: 5,
};

/** The next stage the anvil can forge, or null at the last one. */
export function nextSkin(skin: number): number | null {
  return skin + 1 < SKINS.length ? skin + 1 : null;
}
