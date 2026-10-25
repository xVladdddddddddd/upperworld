// Hotbar items other than weapons. Moomoo's building items join this list in
// milestone 6.

import { Material, type MaterialId } from "./resources.ts";

/** What the player holds. Slot 0 is always the primary weapon. */
export const HeldItem = {
  Weapon: 0,
  Apple: 1,
} as const;
export type HeldItemId = (typeof HeldItem)[keyof typeof HeldItem];

export interface ConsumableDef {
  readonly name: string;
  readonly heal: number;
  readonly cost: readonly { material: MaterialId; amount: number }[];
}

/** Moomoo's apple: 10 food for 20 health. */
export const APPLE: ConsumableDef = {
  name: "Apple",
  heal: 20,
  cost: [{ material: Material.Food, amount: 10 }],
};
