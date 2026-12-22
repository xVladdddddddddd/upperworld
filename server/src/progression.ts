// Age-up cards, moomoo style. Each age-up earns one point; the cards offered
// are the ones whose age equals the player's next unclaimed age. A card is
// either a building or food (an ItemId, whose `pre` you must own) or a step on
// the class tree (CLASS_CARD_BASE + row, for your current class), or a perk
// (PERK_CARD_BASE + row). Picking one advances to the next age. An age with no
// building or class card for you offers perks instead, so no age is empty.

import {
  CLASS_CARDS, CLASS_CARD_BASE, CLASSES, HATS, HELD_WEAPON, ITEMS, LAST_CARD_AGE, NO_WEAPON, PLAYER_MAX_HP,
  MATERIAL_NAMES, SKINS, WEAPONS, classCard, isClassCard, nextSkin,
  PERK_AGES, PERK_CARD_BASE, PERK_CHOICES, RULES, isPerkCard, perkMods, perkOffers,
  type ItemIdT, type WeaponIdT,
} from "@upperworld/shared";
import type { Player } from "./entities.ts";

export function upgradeOptions(p: Player): number[] {
  if (p.upgradePoints <= 0) return [];
  const out: number[] = [];
  ITEMS.forEach((def, id) => {
    if (def.age !== p.upgradeAge || def.settlement) return;
    if (def.pre !== undefined && !p.items.includes(def.pre)) return;
    out.push(id);
  });
  CLASS_CARDS.forEach((card, i) => {
    if (card.age !== p.upgradeAge || card.requires !== p.cls) return;
    if (card.requiresSecondary !== undefined && p.secondary !== card.requiresSecondary) return;
    out.push(CLASS_CARD_BASE + i);
  });
  // Ages with nothing else offer perks too, like age 8 for someone who never upgraded their windmill.
  if (RULES.perks && PERK_AGES.length > 0 && p.upgradeAge <= LAST_CARD_AGE && (out.length === 0 || PERK_AGES.includes(p.upgradeAge))) {
    const n = out.length > 0 ? PERK_CHOICES - 1 : PERK_CHOICES;
    out.push(...perkOffers(p.perks, p.upgradeAge, p.perkSeed, hasSecondary(p), n));
  }
  return out;
}

/** Skips ages that offer nothing, spending a point on each. Past the last card age, points are dropped. */
export function skipEmptyAges(p: Player): void {
  while (p.upgradePoints > 0 && upgradeOptions(p).length === 0) {
    if (p.upgradeAge > LAST_CARD_AGE) {
      p.upgradePoints = 0;
      break;
    }
    p.upgradeAge++;
    p.upgradePoints--;
  }
}

export function grantAgeUp(p: Player): void {
  p.upgradePoints++;
  skipEmptyAges(p);
  p.upgradesDirty = true;
}

/** Returns false if the pick was not on offer (an untrusted client can send anything). */
export function chooseUpgrade(p: Player, card: number): boolean {
  if (!upgradeOptions(p).includes(card)) return false;
  if (isPerkCard(card)) applyPerk(p, card);
  else if (isClassCard(card)) applyClassCard(p, card);
  else addItem(p, card as ItemIdT);
  p.upgradePoints--;
  p.upgradeAge++;
  skipEmptyAges(p);
  p.statsDirty = true;
  p.upgradesDirty = true;
  return true;
}

function addItem(p: Player, item: ItemIdT): void {
  const def = ITEMS[item];
  // The new item takes its group's slot (stone wall replaces wood wall).
  const slot = p.items.findIndex((owned) => ITEMS[owned].group === def.group);
  if (slot >= 0) {
    if (p.held === p.items[slot]) p.held = HELD_WEAPON;
    p.items[slot] = item;
  } else {
    p.items.push(item);
  }
}

function applyPerk(p: Player, card: number): void {
  p.perks[card - PERK_CARD_BASE]++;
  p.mods = perkMods(p.perks);
  refreshMaxHp(p);
  p.abilityDirty = true;
}

/** Max health from class and perks. A change keeps the same fraction of health you had. */
function refreshMaxHp(p: Player): void {
  const maxHp = Math.round(PLAYER_MAX_HP * CLASSES[p.cls].maxHpMult + p.mods.maxHp);
  if (maxHp === p.maxHp) return;
  p.hp = (p.hp / p.maxHp) * maxHp;
  p.maxHp = maxHp;
}

function applyClassCard(p: Player, card: number): void {
  const c = classCard(card)!;
  if (c.primary !== undefined) p.primary = c.primary;
  if (c.secondary !== undefined) {
    p.secondary = c.secondary;
    p.reloadSecondary = 0;
  }
  if (c.becomes !== undefined) {
    p.cls = c.becomes;
    refreshMaxHp(p);
    p.abilityReady = 0;
    p.abilityDirty = true;
  }
}

/** Reload in ticks for a weapon, after the class perk, the emerald skin and the hat. */
export function reloadTicks(p: Player, weapon: WeaponIdT | number, dtMs: number): number {
  const ms = WEAPONS[weapon].reloadMs / CLASSES[p.cls].attackSpeedMult / SKINS[p.skins[weapon]].attackSpeedMult
    * (HATS[p.hat].reloadMult ?? 1);
  return Math.max(1, Math.round(ms / dtMs));
}

/**
 * Hitting your anvil with a weapon (a swing, or an arrow from your bow) forges
 * that one weapon's next stage and pays its ore. Returns what to tell the
 * player when it can't (last stage, or not enough ore).
 */
export function forgeAtAnvil(p: Player, weapon: number): string | null {
  const next = nextSkin(p.skins[weapon]);
  if (next === null) return `Your ${WEAPONS[weapon].name.toLowerCase()} is already the best ore`;
  const skin = SKINS[next];
  if (p.materials[skin.material] < skin.cost) {
    return `${skin.name} needs ${skin.cost} ${MATERIAL_NAMES[skin.material].toLowerCase()}`;
  }
  p.materials[skin.material] -= skin.cost;
  p.skins[weapon] = next;
  p.statsDirty = true;
  return null;
}

export function hasSecondary(p: Player): boolean {
  return p.secondary !== NO_WEAPON;
}
