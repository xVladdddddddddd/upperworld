// Milestone 8b: farm plots, ore weapon skins, coal, gems on the leaderboard.

import { describe, expect, it } from "vitest";
import {
  Button, ITEMS, ItemId, Material, PLAYER_RADIUS, ResourceKind, SKINS, STRUCTURE_KIND_BASE, ServerMsg,
  TICK_RATE, WeaponId, WeaponSkin,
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

describe("ore weapon skins", () => {
  it("unlock by mining and raise damage", () => {
    const { world, c, x, y } = setup();
    c.player.primary = WeaponId.Katana;
    c.player.mined[Material.Diamond] = SKINS[WeaponSkin.Diamond].mined - 1;
    const diamond = world.resources.find((r) => r.kind === ResourceKind.DiamondOre)!;
    c.player.x = diamond.x - diamond.radius - PLAYER_RADIUS - 5;
    c.player.y = diamond.y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(c.player.weaponSkin).toBe(WeaponSkin.Diamond);

    // A hit on another player now does 12% more.
    const victim = connect(world, "victim");
    c.player.x = x;
    c.player.y = y;
    victim.player.x = x + 100;
    victim.player.y = y;
    c.player.reloadPrimary = 0;
    world.tick();
    expect(100 - victim.player.hp).toBeCloseTo(40 * 1.12);
  });

  it("ruby makes hits bleed", () => {
    const { world, c, x, y } = setup();
    c.player.mined[Material.Ruby] = 1000;
    c.player.weaponSkin = WeaponSkin.Ruby;
    const victim = connect(world, "victim");
    victim.player.x = x + 80;
    victim.player.y = y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(victim.player.poisonTicks).toBeGreaterThan(0);
  });

  it("send the skin and mining progress to the player", () => {
    const { world, c } = setup();
    c.player.mined[Material.Silver] = 42;
    c.player.statsDirty = true;
    world.tick();
    const stats = c.received.filter((m) => m.type === ServerMsg.Stats).at(-1);
    expect(stats?.type === ServerMsg.Stats && stats.mined[Material.Silver]).toBe(42);
  });
});

describe("costs and score", () => {
  it("the power mill needs coal", () => {
    expect(ITEMS[ItemId.PowerMill].cost.some((c) => c.material === Material.Coal)).toBe(true);
  });

  it("gems count toward the leaderboard score", () => {
    const { c } = setup();
    c.player.materials[Material.Gold] = 10;
    c.player.materials[Material.Diamond] = 2;
    expect(c.player.score).toBe(10 + 2 * 5);
  });

  it("every ItemId has its row in ITEMS", () => {
    for (const [name, id] of Object.entries(ItemId)) {
      expect(ITEMS[id].name.replace(/\s/g, "").toLowerCase()).toBe(name.toLowerCase());
    }
  });
});
