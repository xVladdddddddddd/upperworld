// Milestone 9b: moomoo's hat shop.

import { describe, expect, it } from "vitest";
import {
  Button, HATS, HatAction, HatId, Material, PLAYER_RADIUS, ServerMsg, TICK_RATE, WeaponId, type ServerMessage,
} from "@upperworld/shared";
import { World } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};
const hat = (world: World, c: TestClient, action: number, id: number) => {
  c.conn.pendingHat.push({ action, hat: id });
  world.tick();
};
/** Buys (with enough gold) and wears a hat. */
const wear = (world: World, c: TestClient, id: number) => {
  c.player.materials[Material.Gold] += 100000;
  hat(world, c, HatAction.Buy, id);
  hat(world, c, HatAction.Equip, id);
};
const last = <T extends ServerMessage["type"]>(c: TestClient, type: T) =>
  c.received.filter((m) => m.type === type).at(-1) as Extract<ServerMessage, { type: T }> | undefined;

function setup(names = ["Vlad"]) {
  const world = new World({ animals: false });
  const clients = names.map((n) => connect(world, n));
  const [x, y] = clearSpot(world, 500);
  clients.forEach((c, i) => {
    c.player.x = x + i * 80;
    c.player.y = y;
  });
  return { world, clients, c: clients[0] };
}

describe("hat shop", () => {
  it("buying costs gold once, free hats are owned from the start, and you can only wear what you own", () => {
    const { world, c } = setup();
    expect(last(c, ServerMsg.Hats)?.owned).toContain(HatId.MooCap);
    hat(world, c, HatAction.Equip, HatId.BoosterHat);
    expect(c.player.hat).toBe(HatId.None);

    const price = HATS[HatId.BoosterHat].price;
    hat(world, c, HatAction.Buy, HatId.BoosterHat);
    expect(last(c, ServerMsg.Notice)?.text).toBe(`Booster Hat costs ${price} gold`);
    c.player.materials[Material.Gold] = price + 1000;
    hat(world, c, HatAction.Buy, HatId.BoosterHat);
    expect(c.player.materials[Material.Gold]).toBe(1000);
    hat(world, c, HatAction.Buy, HatId.BoosterHat); // already yours: free
    expect(c.player.materials[Material.Gold]).toBe(1000);
    hat(world, c, HatAction.Equip, HatId.BoosterHat);
    expect(c.player.hat).toBe(HatId.BoosterHat);
    expect(last(c, ServerMsg.Hats)).toMatchObject({ equipped: HatId.BoosterHat });
  });

  it("dying keeps your hats and the one you wore", () => {
    const { world, c } = setup();
    wear(world, c, HatId.SoldierHelmet);
    c.player.hp = 0;
    run(world, 2);
    c.conn.pendingJoin = { name: "Vlad", skin: 0 };
    world.tick();
    expect(c.conn.player!.hat).toBe(HatId.SoldierHelmet);
    expect(last(c, ServerMsg.Hats)?.owned).toContain(HatId.SoldierHelmet);
  });

  it("Booster Hat walks faster, Soldier Helmet takes less damage", () => {
    const { world, clients: [a, b] } = setup(["A", "B"]);
    b.player.x += 2000;
    wear(world, a, HatId.BoosterHat);
    const x0 = a.player.x, x1 = b.player.x;
    a.conn.input = b.conn.input = { move: 8, aim: 0, buttons: 0 }; // right
    run(world, TICK_RATE);
    expect(a.player.x - x0).toBeGreaterThan((b.player.x - x1) * 1.1);

    a.conn.input = b.conn.input = { move: 0, aim: 0, buttons: 0 };
    run(world, 10);
    wear(world, b, HatId.SoldierHelmet);
    // Hit B with a sword from right next to them.
    a.player.x = b.player.x - 80;
    a.player.y = b.player.y;
    a.player.primary = WeaponId.Sword;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(b.player.hp).toBeCloseTo(100 - 35 * 0.75);
  });

  it("Bull Helmet hits harder and drains health, but never kills by itself", () => {
    const { world, clients: [a, b] } = setup(["A", "B"]);
    wear(world, a, HatId.BullHelmet);
    a.player.primary = WeaponId.Sword;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(b.player.hp).toBeCloseTo(100 - 35 * 1.5);
    a.conn.input = { move: 0, aim: Math.PI, buttons: 0 };
    a.player.hp = 3;
    run(world, TICK_RATE * 3);
    expect(a.player.hp).toBe(1);
  });

  it("Spike Gear sends damage back, Dark Knight heals from it", () => {
    const { world, clients: [a, b] } = setup(["A", "B"]);
    wear(world, a, HatId.DarkKnight);
    wear(world, b, HatId.SpikeGear);
    a.player.hp = 50;
    a.player.primary = WeaponId.Sword;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    // A dealt 35, healed 40% of it (14), and took 45% of it back (15.75).
    expect(b.player.hp).toBeCloseTo(65);
    expect(a.player.hp).toBeCloseTo(50 + 14 - 15.75);
  });

  it("Miners Helmet gathers one more per hit", () => {
    const { world, c } = setup();
    wear(world, c, HatId.MinersHelmet);
    const tree = world.resources.find((r) => r.kind === 0)!;
    c.player.x = tree.x - tree.size - PLAYER_RADIUS - 5;
    c.player.y = tree.y;
    const before = c.player.materials[Material.Wood];
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(c.player.materials[Material.Wood] - before).toBe(2); // fists gather 1
  });

  it("Windmill Hat pays gold every second and Medic Gear heals", () => {
    const { world, c } = setup();
    wear(world, c, HatId.WindmillHat);
    const g = c.player.materials[Material.Gold];
    run(world, TICK_RATE * 2);
    expect(c.player.materials[Material.Gold] - g).toBeCloseTo(3);
    wear(world, c, HatId.MedicGear);
    c.player.hp = 50;
    run(world, TICK_RATE * 2);
    expect(c.player.hp).toBe(56);
  });
});
