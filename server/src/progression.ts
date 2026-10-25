// Age-up cards, moomoo style. Each age-up earns one point; the cards offered
// are the items whose age equals the player's next unclaimed age and whose
// `pre` the player owns. Picking one advances to the next age. Ages with no
// cards (class ages in the design doc) are skipped for now; milestone 7 fills
// them with class and weapon cards.

import { HELD_WEAPON, ITEMS, LAST_ITEM_AGE, type ItemIdT } from "@upperworld/shared";
import type { Player } from "./entities.ts";

export function upgradeOptions(p: Player): ItemIdT[] {
  if (p.upgradePoints <= 0) return [];
  const out: ItemIdT[] = [];
  ITEMS.forEach((def, id) => {
    if (def.age !== p.upgradeAge) return;
    if (def.pre !== undefined && !p.items.includes(def.pre)) return;
    out.push(id as ItemIdT);
  });
  return out;
}

/** Skips ages that offer nothing, spending a point on each, as long as points remain. */
export function skipEmptyAges(p: Player): void {
  while (p.upgradePoints > 0 && p.upgradeAge <= LAST_ITEM_AGE && upgradeOptions(p).length === 0) {
    p.upgradeAge++;
    p.upgradePoints--;
  }
  // Past the last item age there is nothing to pick yet; keep the points for
  // milestone 7's class cards rather than throwing them away.
}

export function grantAgeUp(p: Player): void {
  p.upgradePoints++;
  skipEmptyAges(p);
  p.upgradesDirty = true;
}

/** Returns false if the pick was not on offer (an untrusted client can send anything). */
export function chooseUpgrade(p: Player, item: number): boolean {
  if (!upgradeOptions(p).includes(item as ItemIdT)) return false;
  const def = ITEMS[item];
  // The new item takes its group's slot (stone wall replaces wood wall).
  const slot = p.items.findIndex((owned) => ITEMS[owned].group === def.group);
  if (slot >= 0) {
    if (p.held === p.items[slot]) p.held = HELD_WEAPON;
    p.items[slot] = item as ItemIdT;
  } else {
    p.items.push(item as ItemIdT);
  }
  p.upgradePoints--;
  p.upgradeAge++;
  skipEmptyAges(p);
  p.statsDirty = true;
  p.upgradesDirty = true;
  return true;
}
