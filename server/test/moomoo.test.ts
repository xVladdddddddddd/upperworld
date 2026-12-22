// Fighting by moomoo's rules: how weapons, spikes and pit traps feel. The
// numbers live in shared/src/data (weapons.ts, items.ts, rules.ts); these check
// that the rules around them hold.

import { describe, expect, it } from "vitest";
import {
  Button, ClassId, EffectKind, HELD_WEAPON, ITEMS, ItemId, LAST_CARD_AGE, Move, PLAYER_HIT_SCALE, PLAYER_RADIUS, PLAYER_SPEED, RULES, ServerMsg, WEAPONS, WeaponId, isPerkCard,
  type ItemIdT,
} from "@upperworld/shared";
import { Structure } from "../src/entities.ts";
import { grantAgeUp, upgradeOptions } from "../src/progression.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

/** Two players on open grass, `dx` apart. */
function pair(dx: number) {
  const world = new World({ animals: false });
  const a = connect(world, "a"), b = connect(world, "b");
  const [x, y] = clearSpot(world, 480);
  Object.assign(a.player, { x, y, vx: 0, vy: 0 });
  Object.assign(b.player, { x: x + dx, y, vx: 0, vy: 0 });
  return { world, a, b, x, y };
}

let nextId = 0;
function put(world: World, owner: TestClient, item: ItemIdT, x: number, y: number): Structure {
  const s = new Structure(world.resources.length + 50 + nextId++, item, x, y, 0, owner.player.id, null);
  (world as unknown as { addStructure(p: unknown, s: Structure): void }).addStructure(owner.player, s);
  return s;
}

const run = (world: World, ticks: number) => { for (let i = 0; i < ticks; i++) world.tick(); };
const sees = (c: TestClient, id: number) => c.received.some((m) => m.type === ServerMsg.Snapshot && m.staticAdds.some((s) => s.id === id));

describe("weapons", () => {
  it("every blade needs three hits for 100 health, two with the Bull Helmet's 50%", () => {
    for (const w of [WeaponId.Sword, WeaponId.LargeSword, WeaponId.BasicAxe, WeaponId.DoubleAxe, WeaponId.ShortKatana, WeaponId.Katana]) {
      expect(Math.ceil(100 / WEAPONS[w].damage)).toBe(3);
      expect(Math.ceil(100 / (WEAPONS[w].damage * 1.5))).toBe(2);
    }
  });

  it("reach a player a little beyond their body, and push them back", () => {
    const reach = PLAYER_RADIUS * (1 + PLAYER_HIT_SCALE) + WEAPONS[WeaponId.Sword].range;
    for (const [dx, hp] of [[reach - 2, 65], [reach + 2, 100]]) {
      const { world, a, b } = pair(dx);
      a.player.primary = WeaponId.Sword;
      a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
      world.tick();
      a.conn.input = { move: 0, aim: 0, buttons: 0 };
      expect(b.player.hp).toBe(hp);
      const x = b.player.x;
      run(world, 20);
      if (hp < 100) expect(b.player.x - x).toBeGreaterThan(50);
    }
  });

  it("a Heavy Knight is pushed less than half as far", () => {
    const pushed = (cls: number) => {
      const { world, a, b } = pair(90);
      b.player.cls = cls as typeof b.player.cls;
      const x = b.player.x;
      a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
      world.tick();
      a.conn.input = { move: 0, aim: 0, buttons: 0 };
      run(world, 20);
      return b.player.x - x;
    };
    expect(pushed(ClassId.HeavyKnight)).toBeLessThan(pushed(ClassId.None) / 2);
  });

  /** How far you walk right in a second and a half. */
  const walk = (weapon: number, buttons: number, held: number = HELD_WEAPON) => {
    const { world, a, x } = pair(2000);
    a.player.primary = weapon as typeof a.player.primary;
    if (held !== HELD_WEAPON) a.conn.pendingSelect = held;
    a.conn.input = { move: Move.Right, aim: Math.PI, buttons };
    run(world, 30);
    return a.player.x - x;
  };

  it("a sword is heavier to carry than fists, a building heavier still, and swinging slows you", () => {
    const fists = walk(WeaponId.Fists, 0);
    expect(fists).toBeLessThan(PLAYER_SPEED * 1.5);
    expect(walk(WeaponId.Sword, 0) / fists).toBeCloseTo(WEAPONS[WeaponId.Sword].speedMult, 1);
    expect(walk(WeaponId.Fists, 0, ItemId.WoodWall) / fists).toBeCloseTo(RULES.carrySpeedMult, 1);
    expect(walk(WeaponId.Fists, Button.Attack)).toBeLessThan(fists * 0.85);
  });
});

describe("spikes", () => {
  it("do moomoo's damage and throw you back", () => {
    const { world, a, b, x, y } = pair(300);
    const spike = put(world, a, ItemId.Spikes, x + 150, y);
    b.player.x = spike.x + spike.radius + PLAYER_RADIUS - 2;
    world.tick();
    expect(b.player.hp).toBe(100 - ITEMS[ItemId.Spikes].damage!);
    run(world, 20);
    expect(b.player.x - spike.x).toBeGreaterThan(300);
    expect(b.player.hp).toBe(100 - ITEMS[ItemId.Spikes].damage!); // once, not again on the way out
  });

  it("hitting them costs you nothing", () => {
    const { world, a, b, x, y } = pair(400);
    const spike = put(world, b, ItemId.Spikes, x + 100, y);
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(spike.hp).toBe(spike.maxHp - WEAPONS[WeaponId.Fists].damage);
    expect(a.player.hp).toBe(100);
  });
});

describe("pit traps", () => {
  it("hold you, spikes and all, until the trap breaks", () => {
    const { world, a, b, x, y } = pair(600);
    const trap = put(world, a, ItemId.PitTrap, x + 300, y);
    Object.assign(b.player, { x: trap.x, y: trap.y });
    world.tick();
    expect(b.player.trappedBy).toBe(trap.id);
    // The follow-up: spikes placed against somebody who can't leave.
    put(world, a, ItemId.Spikes, trap.x - 49 - PLAYER_RADIUS + 3, trap.y);
    b.conn.input = { move: Move.Right, aim: 0, buttons: 0 };
    run(world, 20);
    expect(b.player.hp).toBeLessThanOrEqual(100 - ITEMS[ItemId.Spikes].damage!);
    expect(Math.abs(b.player.x - trap.x)).toBeLessThan(10);
    // Hitting the trap from inside is the way out.
    b.conn.input = { move: Move.Right, aim: Math.PI, buttons: Button.Attack };
    run(world, Math.ceil(trap.maxHp / WEAPONS[WeaponId.Fists].damage) * 6);
    b.conn.input = { move: Move.Right, aim: 0, buttons: 0 };
    run(world, 20);
    expect(b.player.trappedBy).toBe(0);
    expect(b.player.x).toBeGreaterThan(trap.x + 50);
  });

  it("are seen by your tribe, and nobody else can see or hit them before they catch someone", () => {
    const { world, a, b, x, y } = pair(500);
    const c = connect(world, "c");
    Object.assign(c.player, { x: x + 100, y: y + 300 });
    world.tribes.create(a.player.id, "a", "moo");
    world.tribes.request(c.player.id, "moo");
    world.tribes.answer(a.player.id, c.player.id, "c", true);
    const trap = put(world, a, ItemId.PitTrap, x + 500 - 130, y);
    b.conn.input = { move: 0, aim: Math.PI, buttons: Button.Attack };
    b.player.x = trap.x + 88;
    world.tick();
    expect(b.player.trappedBy).toBe(0);
    expect(trap.hp).toBe(trap.maxHp);
    expect(sees(c, trap.id)).toBe(true);
    expect(sees(b, trap.id)).toBe(false);
  });
});

describe("what everybody sees and hears", () => {
  it("a trap closing and spikes biting are announced, once each", () => {
    const { world, a, b, x, y } = pair(700);
    const effects = (kind: number) => a.received.filter((m) => m.type === ServerMsg.Effect && m.kind === kind);
    const trap = put(world, a, ItemId.PitTrap, x + 300, y);
    Object.assign(b.player, { x: trap.x, y: trap.y });
    run(world, 10);
    expect(effects(EffectKind.Trap)).toHaveLength(1);

    const c = connect(world, "c");
    const spikes = put(world, a, ItemId.Spikes, x + 300, y + 200);
    Object.assign(c.player, { x: spikes.x + 49 + PLAYER_RADIUS - 2, y: spikes.y });
    run(world, 3);
    const [bite, ...more] = effects(EffectKind.Spike) as { angle: number }[];
    expect(more).toHaveLength(0);
    expect(Math.cos(bite.angle)).toBeGreaterThan(0.9); // thrown to the right, away from them
  });
});

describe("bots", () => {
  it("walk round enemy spikes on their way into a fight", () => {
    let stung = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const world = new World({ animals: false, seed, bots: { count: 1, staggerTicks: 1, seed, roles: { pvp: 1, wanderer: 0, farmer: 0, builder: 0, raider: 0 } } });
      const a = connect(world, "a");
      run(world, 5);
      const bot = world.bots!.list[0], p = bot.conn.player!;
      (bot as { skill: number }).skill = 0.9;
      const [x, y] = clearSpot(world, 480);
      Object.assign(a.player, { x, y, age: 6 });
      Object.assign(p, { x: x + 420, y: y + 5, age: 6, protectedUntil: 0 });
      p.lastAttackerId = a.player.id;
      p.lastAttackedTick = world.tickNo;
      put(world, a, ItemId.Spikes, x + 230, y);
      for (let i = 0; i < 50 && Math.hypot(p.x - x, p.y - y) > 150; i++) {
        const before = p.lastStingTick;
        world.tick();
        if (p.lastStingTick !== before) stung++;
      }
      expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(200);
    }
    expect(stung).toBe(0);
  });
});

describe("perks, switched off", () => {
  it("are never offered, and no age gets stuck without a card", () => {
    const { a } = pair(500);
    a.player.upgradeAge = 2;
    for (let age = 2; age <= LAST_CARD_AGE + 2; age++) {
      grantAgeUp(a.player);
      expect(upgradeOptions(a.player).some(isPerkCard)).toBe(false);
      if (a.player.upgradePoints > 0) expect(upgradeOptions(a.player).length).toBeGreaterThan(0);
    }
  });
});
