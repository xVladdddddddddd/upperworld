// Using a class ability (shared/src/data/abilities.ts). Each part of an
// ability row (dash, slam, volley, smoke) has its effect here; damage, arrows
// and messages stay the World's job, asked for through AbilityWorld.

import {
  ABILITIES, ANIMALS, CLASSES, DT_MS, EffectKind, Move, PLAYER_RADIUS, RULES,
  type AbilityDef,
} from "@upperworld/shared";
import type { Animal, Player, Structure } from "./entities.ts";

export interface AbilityWorld {
  readonly tickNo: number;
  playersNear(x: number, y: number, range: number): Player[];
  animalsNear(x: number, y: number, range: number): Animal[];
  structuresNear(x: number, y: number, range: number): Structure[];
  allied(a: number, b: number): boolean;
  hurtPlayer(target: Player, amount: number, by: Player): void;
  hurtAnimal(a: Animal, amount: number, by: Player): void;
  hurtBuilding(s: Structure, amount: number, by: Player, angle: number): void;
  /** Fires the player's bow at `angle` without paying for it. */
  freeShot(p: Player, angle: number, damageMult: number): void;
  effect(kind: number, arg: number, x: number, y: number, angle: number): void;
  notice(p: Player, text: string): void;
}

const ticks = (ms: number) => Math.max(1, Math.round(ms / DT_MS));

export function abilityOf(p: Player): AbilityDef {
  return ABILITIES[RULES.abilities ? CLASSES[p.cls].ability : 0];
}

export function cooldownTicks(p: Player): number {
  return ticks(abilityOf(p).cooldownMs * p.mods.cooldown);
}

/** R was pressed. Returns true if the ability went off. */
export function useAbility(p: Player, w: AbilityWorld): boolean {
  const id = RULES.abilities ? CLASSES[p.cls].ability : 0;
  const def = ABILITIES[id];
  if (!id || w.tickNo < p.abilityReady) return false;
  if (p.trappedBy) {
    w.notice(p, "Can't do that while trapped");
    return false;
  }
  p.abilityReady = w.tickNo + cooldownTicks(p);
  p.abilityDirty = true;
  // Any ability but running away in smoke gives up spawn protection.
  if (!def.smoke) p.protectedUntil = 0;

  let angle = p.angle;
  if (def.dash) {
    if (def.dash.toward === "move") {
      const dx = (p.move & Move.Right ? 1 : 0) - (p.move & Move.Left ? 1 : 0);
      const dy = (p.move & Move.Down ? 1 : 0) - (p.move & Move.Up ? 1 : 0);
      if (dx || dy) angle = Math.atan2(dy, dx);
    }
    p.boostX = Math.cos(angle) * def.dash.speed;
    p.boostY = Math.sin(angle) * def.dash.speed;
    p.dashTicks = ticks(def.dash.ms);
    p.dashDamage = def.dash.damage ?? 0;
    p.dashHits.length = 0;
  }
  if (def.slam) {
    const s = def.slam;
    for (const q of w.playersNear(p.x, p.y, s.radius + PLAYER_RADIUS)) {
      if (q === p || w.allied(p.id, q.id)) continue;
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      if (w.tickNo >= q.protectedUntil) {
        q.vx += Math.cos(a) * s.knockback;
        q.vy += Math.sin(a) * s.knockback;
        q.slowUntil = w.tickNo + ticks(s.slowMs);
        q.slowMult = s.slowMult;
      }
      w.hurtPlayer(q, s.damage, p);
    }
    for (const a of w.animalsNear(p.x, p.y, s.radius + 60)) {
      if (Math.hypot(a.x - p.x, a.y - p.y) - ANIMALS[a.kind].radius > s.radius) continue;
      if (!ANIMALS[a.kind].title) {
        const ang = Math.atan2(a.y - p.y, a.x - p.x);
        a.vx += Math.cos(ang) * s.knockback;
        a.vy += Math.sin(ang) * s.knockback;
      }
      w.hurtAnimal(a, s.damage, p);
    }
    for (const b of w.structuresNear(p.x, p.y, s.radius + 50)) {
      if (b.breakable && !w.allied(b.ownerId, p.id)) w.hurtBuilding(b, s.buildingDamage, p, Math.atan2(b.y - p.y, b.x - p.x));
    }
  }
  if (def.volley) {
    const v = def.volley;
    for (let i = 0; i < v.count; i++) w.freeShot(p, p.angle + (i - (v.count - 1) / 2) * v.spread, v.damageMult);
  }
  if (def.smoke) {
    p.smokeUntil = w.tickNo + ticks(def.smoke.ms);
    p.ambush = def.smoke.ambushMult;
  }
  w.effect(EffectKind.Ability, id, p.x, p.y, angle);
  return true;
}

/** Every tick: a damaging dash cuts whoever it touches, once each. */
export function dashHits(p: Player, w: AbilityWorld): void {
  if (p.dashTicks <= 0) return;
  p.dashTicks--;
  if (!p.dashDamage) return;
  const reach = PLAYER_RADIUS + 45;
  for (const q of w.playersNear(p.x, p.y, reach + PLAYER_RADIUS)) {
    if (q === p || p.dashHits.includes(q.id) || w.allied(p.id, q.id)) continue;
    p.dashHits.push(q.id);
    w.hurtPlayer(q, p.dashDamage, p);
  }
  for (const a of w.animalsNear(p.x, p.y, reach + 90)) {
    // Animal and player ids overlap, so animals are remembered as negative numbers.
    if (p.dashHits.includes(-a.id) || Math.hypot(a.x - p.x, a.y - p.y) - ANIMALS[a.kind].radius > reach) continue;
    p.dashHits.push(-a.id);
    w.hurtAnimal(a, p.dashDamage, p);
  }
}
