// A weapon's numbers as little chips, for the upgrade cards and the hotbar's
// tooltip. On a card each chip is green or red against the weapon it replaces.

import { CLASSES, RESOURCES, SKINS, WEAPONS, attackMs } from "@upperworld/shared";
import { el } from "./icons.ts";

interface Stat { label: string; value: string; amount: number }

/** The best thing this tool can mine, by name: "Ruby" says more than "tier 3". */
function mines(toolTier: number): string {
  let best = RESOURCES[0];
  for (const r of RESOURCES) if (r.toolTier <= toolTier && r.toolTier >= best.toolTier) best = r;
  return best.name.replace(/ ore$/, "").toLowerCase();
}

/** `all` adds what only matters once you hold it: buildings, gathering, mining. */
function statsOf(weapon: number, cls: number, skin: number, all: boolean): Stat[] {
  const w = WEAPONS[weapon], shots = w.projectile?.count ?? 1;
  const damage = Math.round(w.damage * SKINS[skin].damageMult);
  const perSecond = 1000 / attackMs(weapon, cls, skin, 0);
  const range = w.range * (w.projectile ? CLASSES[cls].rangeMult : 1);
  const walking = w.speedMult * CLASSES[cls].speedMult;
  const out: Stat[] = [
    { label: "damage", value: shots > 1 ? `${shots} x ${damage}` : String(damage), amount: damage * shots },
    { label: "per second", value: perSecond.toFixed(1), amount: perSecond },
    { label: w.projectile ? "range" : "reach", value: String(Math.round(range)), amount: range },
    { label: "walking", value: `${Math.round(walking * 100)}%`, amount: walking },
  ];
  if (!all || w.projectile) return out;
  const buildings = Math.round(damage * w.buildingMult);
  out.push(
    { label: "to buildings", value: String(buildings), amount: buildings },
    { label: "per gather", value: String(w.gather), amount: w.gather },
    { label: "mines up to", value: mines(w.toolTier), amount: w.toolTier },
  );
  return out;
}

export function weaponChips(weapon: number, cls: number, skin: number, options: { all?: boolean; against?: { weapon: number; cls: number; skin: number } } = {}): HTMLElement {
  const box = el("span", "stat-chips");
  const old = options.against && statsOf(options.against.weapon, options.against.cls, options.against.skin, false);
  statsOf(weapon, cls, skin, options.all ?? false).forEach((s, i) => {
    const diff = old ? s.amount - old[i].amount : 0;
    const chip = el("span", "stat-chip" + (Math.abs(diff) < 1e-6 ? "" : diff > 0 ? " better" : " worse"));
    chip.append(el("b", "", s.value), el("small", "", s.label));
    box.append(chip);
  });
  return box;
}
