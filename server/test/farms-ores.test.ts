// Milestone 8b: farm plots, ore weapon skins, coal, gems on the leaderboard.

import { describe, expect, it } from "vitest";
import {
  Button, HELD_SECONDARY, ITEMS, ItemId, Material, SKINS, STRUCTURE_KIND_BASE, ServerMsg,
  TICK_RATE, WEAPONS, WeaponId, WeaponSkin,
} from "@upperworld/shared";
import { World } from "../src/world.ts";
import { clearSpot, connect } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

function setup() {
  const world = new World({ animals: false });
  const c = connect(world);
  const [x, y] = clearSpot(world);
  c.player.x = x;
  c.player.y = y;
  for (const m of [Material.Wood, Material.Food, Material.Stone]) c.player.materials[m] = 1000;
  return { world, c, x, y };
}

describe("farm plots", () => {
  it("grow through their stages and give 60 food when hit ripe, then regrow", () => {
    const { world, c } = setup();
    c.player.items.push(ItemId.FarmPlot);
    c.conn.pendingSelect = ItemId.FarmPlot;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    world.tick();
    const plot = [...world.structures.values()][0];
    expect(plot.item).toBe(ItemId.FarmPlot);
    const farm = ITEMS[ItemId.FarmPlot].farm!;

    // Not ripe: hitting does nothing.
    const food = c.player.materials[Material.Food];
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 10);
    expect(c.player.materials[Material.Food]).toBe(food);
    c.conn.input = { move: 0, aim: 0, buttons: 0 };

    run(world, farm.stages * farm.stageSeconds * TICK_RATE);
    expect(plot.state).toBe(farm.stages);
    // Clients were sent the plot again with its new stage.
    const adds = c.received.flatMap((m) => (m.type === ServerMsg.Snapshot ? m.staticAdds : []))
      .filter((s) => s.kind === STRUCTURE_KIND_BASE + ItemId.FarmPlot);
    expect(adds.map((a) => a.state)).toEqual([0, 1, 2, 3]);

    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(c.player.materials[Material.Food]).toBe(food + farm.food);
    expect(plot.state).toBe(0);
  });
});

/** Places an anvil straight ahead (aim 0) and returns it. */
function placeAnvil(world: World, c: ReturnType<typeof connect>) {
  c.player.materials[Material.Iron] = 1000;
  c.player.items.push(ItemId.Anvil);
  c.conn.pendingSelect = ItemId.Anvil;
  c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: 0, buttons: 0 };
  world.tick();
  return [...world.structures.values()].find((s) => s.item === ItemId.Anvil)!;
}

/** One swing at aim 0, then let go. */
function hit(world: World, c: ReturnType<typeof connect>) {
  c.player.reloadPrimary = 0;
  c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: 0, buttons: 0 };
  world.tick();
}

describe("anvil and ore weapon skins", () => {
  it("is an age 11 card offered to everyone, whatever they picked before", () => {
    expect(ITEMS[ItemId.Anvil].age).toBe(11);
    expect(ITEMS[ItemId.Anvil].pre).toBeUndefined();
    expect(ITEMS.filter((d) => d.age === 11 && !d.settlement)).toHaveLength(1);
  });

  it("hitting your anvil forges the next ore stage and pays its ore, one stage at a time", () => {
    const { world, c } = setup();
    const anvil = placeAnvil(world, c);
    c.player.materials[Material.Silver] = SKINS[WeaponSkin.Silver].cost;
    c.player.materials[Material.Sapphire] = 1000;
    hit(world, c);
    expect(c.player.weaponSkin).toBe(WeaponSkin.Silver);
    expect(c.player.materials[Material.Silver]).toBe(0);
    expect(anvil.hp).toBe(ITEMS[ItemId.Anvil].hp); // yours: no damage
    hit(world, c);
    expect(c.player.weaponSkin).toBe(WeaponSkin.Sapphire);
    hit(world, c); // no ruby
    expect(c.player.weaponSkin).toBe(WeaponSkin.Sapphire);
    expect(c.received.some((m) => m.type === ServerMsg.Notice && m.text === "Ruby needs 100 ruby")).toBe(true);
  });

  it("forges only the weapon you hit it with; shoot it to forge your bow", () => {
    const { world, c } = setup();
    c.player.primary = WeaponId.Sword;
    c.player.secondary = WeaponId.NormalBow;
    const anvil = placeAnvil(world, c);
    c.player.materials[Material.Silver] = 1000;
    hit(world, c);
    expect(c.player.skins[WeaponId.Sword]).toBe(WeaponSkin.Silver);
    expect(c.player.skins[WeaponId.NormalBow]).toBe(0);

    c.player.x -= 200; // step back so the arrow has room
    c.conn.pendingSelect = HELD_SECONDARY;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    run(world, 10);
    expect(c.player.skins[WeaponId.NormalBow]).toBe(WeaponSkin.Silver);
    expect(c.player.skins[WeaponId.Sword]).toBe(WeaponSkin.Silver);
    expect(anvil.hp).toBe(ITEMS[ItemId.Anvil].hp);

    // A new weapon from the class tree starts plain.
    c.player.primary = WeaponId.Katana;
    expect(c.player.skins[WeaponId.Katana]).toBe(0);
  });

  it("forged skins raise damage", () => {
    const { world, c, x, y } = setup();
    c.player.primary = WeaponId.Katana;
    c.player.skins[WeaponId.Katana] = WeaponSkin.Diamond;
    const victim = connect(world, "victim");
    victim.player.x = x + 100;
    victim.player.y = y;
    hit(world, c);
    expect(100 - victim.player.hp).toBeCloseTo(WEAPONS[WeaponId.Katana].damage * 1.12);
  });

  it("an enemy's anvil is just a building to break", () => {
    const { world, c, x, y } = setup();
    const anvil = placeAnvil(world, c);
    const enemy = connect(world, "enemy");
    enemy.player.x = x;
    enemy.player.y = y;
    c.player.x -= 1000;
    enemy.player.materials[Material.Silver] = 1000;
    hit(world, enemy);
    expect(enemy.player.weaponSkin).toBe(0);
    expect(anvil.hp).toBeLessThan(ITEMS[ItemId.Anvil].hp!);
  });

  it("ruby makes hits bleed", () => {
    const { world, c, x, y } = setup();
    c.player.skins[c.player.primary] = WeaponSkin.Ruby;
    const victim = connect(world, "victim");
    victim.player.x = x + 80;
    victim.player.y = y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(victim.player.poisonTicks).toBeGreaterThan(0);
  });
});

describe("costs and score", () => {
  it("the power mill needs coal", () => {
    expect(ITEMS[ItemId.PowerMill].cost.some((c) => c.material === Material.Coal)).toBe(true);
  });

  it("gems count toward the leaderboard score", () => {
    const { c } = setup();
    c.player.earn(Material.Gold, 10);
    c.player.earn(Material.Diamond, 2);
    c.player.materials[Material.Gold] = 0; // spending doesn't take points away
    expect(c.player.score).toBe(10 + 2 * 5);
  });

  it("every ItemId has its row in ITEMS", () => {
    for (const [name, id] of Object.entries(ItemId)) {
      expect(ITEMS[id].name.replace(/\s/g, "").toLowerCase()).toBe(name.toLowerCase());
    }
  });
});
