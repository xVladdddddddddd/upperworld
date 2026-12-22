// Milestone 7: the class tree, bows and projectiles, poison, turrets, platforms.

import { describe, expect, it } from "vitest";
import {
  Button, CLASS_CARDS, CLASS_CARD_BASE, ClassId, DT_MS, HELD_SECONDARY, ITEMS, ItemId, Material, NO_WEAPON,
  ServerMsg, WEAPONS, WeaponId, type ItemIdT,
  LAST_CARD_AGE, isPerkCard,
} from "@upperworld/shared";
import { chooseUpgrade, grantAgeUp, reloadTicks, upgradeOptions } from "../src/progression.ts";
import { World, sweepCircle } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

const card = (name: string) => CLASS_CARD_BASE + CLASS_CARDS.findIndex((c) => c.name === name);

/** Puts a player at `age` with one point to spend there. */
function atAge(c: TestClient, age: number) {
  c.player.upgradeAge = age;
  c.player.upgradePoints = 1;
}

function duel() {
  const world = new World({ animals: false });
  const shooter = connect(world, "shooter");
  const target = connect(world, "target");
  const [x, y] = clearSpot(world, 500);
  shooter.player.x = x;
  shooter.player.y = y;
  target.player.x = x + 400;
  target.player.y = y;
  for (const c of [shooter, target]) {
    for (const m of [Material.Wood, Material.Stone, Material.Iron, Material.Coal]) c.player.materials[m] = 10000;
  }
  return { world, shooter, target, x, y };
}

function build(world: World, c: TestClient, item: ItemIdT, angle: number) {
  if (!c.player.items.includes(item)) c.player.items.push(item);
  c.conn.pendingSelect = item;
  c.conn.input = { move: 0, aim: angle, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: angle, buttons: 0 };
  world.tick(); // let go of the button, as a real click does
}

function shootOnce(world: World, c: TestClient, angle = 0) {
  c.conn.pendingSelect = HELD_SECONDARY;
  c.conn.input = { move: 0, aim: angle, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: angle, buttons: 0 };
}

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

describe("class tree", () => {
  it("offers Melee or Archer at age 3, then the other branch's weapon at age 6", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    atAge(c, 3);
    expect(upgradeOptions(c.player)).toEqual([card("Melee"), card("Archer")]);
    expect(chooseUpgrade(c.player, card("Archer"))).toBe(true);
    expect(c.player.cls).toBe(ClassId.Archer);
    expect(c.player.secondary).toBe(WeaponId.NormalBow);
    expect(c.player.primary).toBe(WeaponId.Fists);

    atAge(c, 6);
    expect(upgradeOptions(c.player)).toEqual([card("Sword")]);
    chooseUpgrade(c.player, card("Sword"));
    expect(c.player.primary).toBe(WeaponId.Sword);

    atAge(c, 10);
    expect(upgradeOptions(c.player)).toEqual([card("Huntsman"), card("Scout")]);
  });

  it("only offers your own branch's cards", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    atAge(c, 3);
    chooseUpgrade(c.player, card("Melee"));
    atAge(c, 10);
    expect(chooseUpgrade(c.player, card("Huntsman"))).toBe(false);
    expect(chooseUpgrade(c.player, card("Heavy Knight"))).toBe(true);
    expect(c.player.primary).toBe(WeaponId.BasicAxe);
  });

  it("gives the Heavy Knight 30% more health and keeps the health fraction", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    c.player.cls = ClassId.Melee;
    c.player.hp = 50;
    atAge(c, 10);
    chooseUpgrade(c.player, card("Heavy Knight"));
    expect(c.player.maxHp).toBe(130);
    expect(c.player.hp).toBe(65);
  });

  it("makes the Samurai swing faster", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    const normal = reloadTicks(c.player, WeaponId.Katana, DT_MS);
    c.player.cls = ClassId.Samurai;
    expect(reloadTicks(c.player, WeaponId.Katana, DT_MS)).toBeLessThan(normal);
  });

  it("offers the triple crossbow at 22 only to a Huntsman with the crossbow", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    c.player.cls = ClassId.Huntsman;
    c.player.secondary = WeaponId.LargeBow;
    atAge(c, 22);
    expect(upgradeOptions(c.player)).not.toContain(card("Triple crossbow"));
    c.player.secondary = WeaponId.Crossbow;
    expect(upgradeOptions(c.player)).toEqual([card("Triple crossbow")]);
  });

  it("drops age-up points past the last card age instead of hoarding them", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    c.player.upgradeAge = LAST_CARD_AGE + 1;
    c.player.upgradePoints = 2;
    grantAgeUp(c.player);
    expect(c.player.upgradePoints).toBe(0);
  });
});

describe("bows and projectiles", () => {
  it("cannot select a bow before the class tree gives one", () => {
    const { world, shooter } = duel();
    expect(shooter.player.secondary).toBe(NO_WEAPON);
    shootOnce(world, shooter);
    expect(shooter.player.held).not.toBe(HELD_SECONDARY);
    expect(world.projectiles.size).toBe(0);
  });

  it("fires an arrow that costs wood, flies, and hits the enemy", () => {
    const { world, shooter, target } = duel();
    shooter.player.secondary = WeaponId.NormalBow;
    shootOnce(world, shooter);
    expect(world.projectiles.size).toBe(1);
    expect(shooter.player.materials[Material.Wood]).toBe(10000 - 4);
    expect(target.received.some((m) => m.type === ServerMsg.ProjectileAdd)).toBe(true);
    run(world, 10);
    expect(target.player.hp).toBe(100 - WEAPONS[WeaponId.NormalBow].damage);
    expect(world.projectiles.size).toBe(0);
    const removed = shooter.received.find((m) => m.type === ServerMsg.ProjectileRemove);
    // It stopped at the target's body: 400 apart, minus both radii.
    expect(removed && removed.type === ServerMsg.ProjectileRemove && removed.traveled).toBeCloseTo(400 - 35 - 35, -1);
  });

  it("refuses to shoot without ammo and says why", () => {
    const { world, shooter } = duel();
    shooter.player.secondary = WeaponId.Crossbow;
    shooter.player.materials[Material.Iron] = 0;
    shootOnce(world, shooter);
    expect(world.projectiles.size).toBe(0);
    expect(shooter.received.some((m) => m.type === ServerMsg.Notice && m.text.startsWith("Not enough"))).toBe(true);
  });

  it("keeps shooting with auto attack", () => {
    const { world, shooter } = duel();
    shooter.player.secondary = WeaponId.NormalBow;
    shooter.conn.pendingSelect = HELD_SECONDARY;
    shooter.conn.input = { move: 0, aim: Math.PI / 2, buttons: Button.AutoAttack };
    run(world, 40); // 600 ms reload = 12 ticks
    expect(10000 - shooter.player.materials[Material.Wood]).toBe(4 * 4);
  });

  it("fires three bolts from the triple crossbow", () => {
    const { world, shooter } = duel();
    shooter.player.secondary = WeaponId.TripleCrossbow;
    shootOnce(world, shooter, Math.PI / 2);
    expect(world.projectiles.size).toBe(3);
    expect(shooter.player.materials[Material.Iron]).toBe(10000 - 1);
  });

  it("poisons with the poisonous bow", () => {
    const { world, shooter, target } = duel();
    shooter.player.secondary = WeaponId.PoisonousBow;
    shootOnce(world, shooter);
    run(world, 10);
    expect(target.player.hp).toBe(100 - WEAPONS[WeaponId.PoisonousBow].damage);
    run(world, 4 * 20);
    expect(target.player.hp).toBe(100 - WEAPONS[WeaponId.PoisonousBow].damage - 5 * 4);
  });

  it("is stopped by an enemy wall, which takes the damage", () => {
    const { world, shooter, target } = duel();
    build(world, target, ItemId.WoodWall, Math.PI); // between the two
    shooter.player.secondary = WeaponId.NormalBow;
    shootOnce(world, shooter);
    run(world, 10);
    expect(target.player.hp).toBe(100);
    expect([...world.structures.values()][0].hp).toBe(380 - WEAPONS[WeaponId.NormalBow].damage);
  });

  it("bounces off a stone wall: arrows only break wood", () => {
    const { world, shooter, target } = duel();
    build(world, target, ItemId.StoneWall, Math.PI);
    shooter.player.secondary = WeaponId.NormalBow;
    shootOnce(world, shooter);
    run(world, 10);
    expect(target.player.hp).toBe(100);
    expect([...world.structures.values()][0].hp).toBe(900);
  });

  it("is stopped by your own wall too, without hurting it (moomoo)", () => {
    const { world, shooter, target } = duel();
    build(world, shooter, ItemId.WoodWall, 0);
    shooter.player.secondary = WeaponId.NormalBow;
    shootOnce(world, shooter);
    run(world, 10);
    expect(target.player.hp).toBe(100);
    expect([...world.structures.values()][0].hp).toBe(380);
  });

  it("flies over enemy walls when fired from a platform", () => {
    const { world, shooter, target } = duel();
    build(world, target, ItemId.WoodWall, Math.PI);
    build(world, shooter, ItemId.Platform, Math.PI);
    const platform = [...world.structures.values()].find((s) => s.item === ItemId.Platform)!;
    shooter.player.x = platform.x;
    shooter.player.y = platform.y;
    world.tick();
    shooter.player.secondary = WeaponId.NormalBow;
    shootOnce(world, shooter);
    run(world, 12);
    expect(target.player.hp).toBe(100 - WEAPONS[WeaponId.NormalBow].damage);
  });
});

describe("turrets", () => {
  it("shoots the nearest enemy in range", () => {
    const { world, shooter: owner, target } = duel();
    build(world, owner, ItemId.Turret, 0);
    run(world, 10);
    expect(target.player.hp).toBe(100 - 25);
    expect(owner.player.hp).toBe(100);
  });

  it("burns a coal per shot and stays quiet without it", () => {
    const { world, shooter: owner, target } = duel();
    owner.player.materials[Material.Coal] = 1;
    build(world, owner, ItemId.Turret, 0);
    run(world, 100);
    expect(target.player.hp).toBe(75); // one shot, then out of coal
    expect(owner.player.materials[Material.Coal]).toBe(0);
  });

  it("waits for its reload", () => {
    const { world, shooter: owner, target } = duel();
    build(world, owner, ItemId.Turret, 0);
    run(world, 40); // 2.2 s reload = 44 ticks, so only one shot so far
    expect(target.player.hp).toBe(75);
  });
});

describe("sweepCircle", () => {
  it("finds the first touch along a segment", () => {
    expect(sweepCircle(0, 0, 100, 0, 60, 0, 10)).toBeCloseTo(0.5);
    expect(sweepCircle(0, 0, 100, 0, 60, 30, 10)).toBe(Infinity);
    expect(sweepCircle(0, 0, 100, 0, 200, 0, 10)).toBe(Infinity);
    expect(sweepCircle(55, 0, 100, 0, 60, 0, 10)).toBe(0);
  });
});

describe("hotbar counts", () => {
  it("tells you how many of each building group you have placed", () => {
    const { world, shooter: c } = duel();
    build(world, c, ItemId.WoodWall, 0);
    const stats = c.received.filter((m) => m.type === ServerMsg.Stats).at(-1);
    expect(stats?.type === ServerMsg.Stats && stats.placed[ITEMS[ItemId.WoodWall].group]).toBe(1);
  });
});

describe("using an item", () => {
  it("does not swing the weapon while the placing click is still held", () => {
    const { world, shooter: c } = duel();
    c.conn.pendingSelect = ItemId.WoodWall;
    c.conn.input = { move: 0, aim: Math.PI / 2, buttons: Button.Attack };
    world.tick(); // places the wall
    expect(world.structures.size).toBe(1);
    const swung = () => c.player.reloadPrimary > 0;
    for (let i = 0; i < 5; i++) world.tick(); // button still held
    expect(swung()).toBe(false);
    c.conn.input = { move: 0, aim: Math.PI / 2, buttons: 0 };
    world.tick();
    c.conn.input = { move: 0, aim: Math.PI / 2, buttons: Button.Attack };
    world.tick(); // a fresh click swings
    expect(swung()).toBe(true);
  });
});
