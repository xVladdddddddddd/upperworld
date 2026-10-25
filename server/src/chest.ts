// Chests (settlement furniture): a few slots, each holding up to `perSlot` of
// one material, like a small inventory. Plain functions on the slot array, so
// the rules are easy to test and to swap out; world.ts only checks who may
// open which chest and sends the result.

import { EMPTY_SLOT, Material, type ChestSlot, type ItemDef } from "@upperworld/shared";

/** How close (edge to edge) you must stand to use a chest. */
export const CHEST_REACH = 120;

export function emptySlots(def: ItemDef): ChestSlot[] {
  return Array.from({ length: def.chest!.slots }, () => ({ material: EMPTY_SLOT, amount: 0 }));
}

/**
 * Puts up to `amount` of `material` in: first topping up slots that already
 * hold it, then filling empty ones. Gold is your score, so it never goes in.
 * Returns how much was stored.
 */
export function storeInChest(slots: ChestSlot[], perSlot: number, material: number, amount: number): number {
  if (material === Material.Gold || amount <= 0) return 0;
  let left = amount;
  for (const pass of [material, EMPTY_SLOT]) {
    for (const sl of slots) {
      if (left === 0) break;
      if (sl.material !== pass) continue;
      const n = Math.min(left, perSlot - sl.amount);
      if (n <= 0) continue;
      sl.material = material;
      sl.amount += n;
      left -= n;
    }
  }
  return amount - left;
}

/** Empties one slot and returns what was in it (null if it was empty). */
export function takeFromChest(slots: ChestSlot[], slot: number): ChestSlot | null {
  const sl = slots[slot];
  if (!sl || sl.material === EMPTY_SLOT) return null;
  const taken = { ...sl };
  sl.material = EMPTY_SLOT;
  sl.amount = 0;
  return taken;
}
