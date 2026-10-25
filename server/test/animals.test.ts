// Milestone 8a: animals that wander, flee, charge, drop food, and follow a lead.

import { describe, expect, it } from "vitest";
import {
  ANIMALS, AnimalKind, Biome, Button, ClientMsg, ITEMS, ItemId, Material, PLAYER_RADIUS, ServerMsg, TICK_RATE,
  WeaponId, biomeAt, decodeClientMessage, encodeLead, BinaryWriter,
} from "@upperworld/shared";
import { AnimalState } from "../src/entities.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

function arena() {
  const world = new World({ animals: false });
  const c = connect(world);
  const [x, y] = clearSpot(world, 500);
  c.player.x = x;
  c.player.y = y;
  return { world, c, x, y };
}

describe("spawning", () => {
  it("fills the map with every kind, each in its own biome", () => {
    const world = new World();
    const counts = new Map<number, number>();
    for (const a of world.animals.values()) {
      counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
      const biome = biomeAt(a.y);
      expect(biome).toBe(ANIMALS[a.kind].biome);
    }
    ANIMALS.forEach((def, kind) => expect(counts.get(kind)).toBe(def.count));
  });

  it("can be switched off", () => {
    expect(new World({ animals: false }).animals.size).toBe(0);
  });
});

describe("behaviour", () => {
  it("a bull charges a nearby player and hurts them", () => {
    const { world, c, x, y } = arena();
    world.spawnAnimal(AnimalKind.Bull, x + 300, y);
    run(world, 3 * TICK_RATE);
    expect(c.player.hp).toBeLessThan(100);
    expect(c.player.lastHitBy).toBe("a bull");
  });

  it("a chicken runs away when you walk up to it", () => {
    const { world, x, y } = arena();
    const chicken = world.spawnAnimal(AnimalKind.Chicken, x + 150, y);
    run(world, TICK_RATE);
    expect(chicken.state).toBe(AnimalState.Flee);
    expect(chicken.x).toBeGreaterThan(x + 250);
  });

  it("a scorpion's sting poisons", () => {
    const { world, c, x } = arena();
    c.player.y = 13000; // the desert
    world.spawnAnimal(AnimalKind.Scorpion, x + 100, 13000);
    run(world, TICK_RATE);
    expect(c.player.poisonTicks).toBeGreaterThan(0);
  });
});

describe("hunting", () => {
  it("killing a cow gives its food and XP to the killer", () => {
    const { world, c, x, y } = arena();
    c.player.primary = WeaponId.Sword;
    const cow = world.spawnAnimal(AnimalKind.Cow, x + PLAYER_RADIUS + 50 + 20, y);
    const food = c.player.materials[Material.Food];
    const xp = c.player.xp;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    for (let i = 0; i < 20 * TICK_RATE && world.animals.has(cow.id); i++) {
      // Keep facing it: a hurt cow runs.
      c.conn.input = { move: 0, aim: Math.atan2(cow.y - c.player.y, cow.x - c.player.x), buttons: Button.Attack };
      c.player.x = cow.x - Math.cos(c.conn.input.aim) * (PLAYER_RADIUS + 50 + 10);
      c.player.y = cow.y - Math.sin(c.conn.input.aim) * (PLAYER_RADIUS + 50 + 10);
      world.tick();
    }
    expect(world.animals.has(cow.id)).toBe(false);
    expect(c.player.materials[Material.Food]).toBe(food + ANIMALS[AnimalKind.Cow].food);
    expect(c.player.xp + c.player.age * 1000).toBeGreaterThan(xp + 1000);
  });

  it("arrows hit animals", () => {
    const { world, c, x, y } = arena();
    c.player.secondary = WeaponId.NormalBow;
    c.player.materials[Material.Wood] = 100;
    const pig = world.spawnAnimal(AnimalKind.Pig, x + 400, y);
    pig.timer = 1000; // keep it standing still
    c.conn.pendingSelect = 254;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    run(world, 10);
    expect(pig.hp).toBe(ANIMALS[AnimalKind.Pig].hp - 25);
  });

  it("spikes hurt animals and credit the spike's owner", () => {
    const { world, c, x, y } = arena();
    c.player.materials[Material.Wood] = 100;
    c.player.materials[Material.Stone] = 100;
    c.conn.pendingSelect = ItemId.Spikes;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    const spike = [...world.structures.values()][0];
    const cow = world.spawnAnimal(AnimalKind.Cow, spike.x + 60, spike.y);
    world.tick();
    expect(cow.hp).toBe(ANIMALS[AnimalKind.Cow].hp - ITEMS[ItemId.Spikes].damage!);
  });

  it("killed animals come back after a while", () => {
    const { world, c, x, y } = arena();
    const chicken = world.spawnAnimal(AnimalKind.Chicken, x + 300, y);
    chicken.hp = 1;
    chicken.timer = 1000;
    c.player.secondary = WeaponId.NormalBow;
    c.player.materials[Material.Wood] = 100;
    c.conn.pendingSelect = 254;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 8);
    expect(world.animals.size).toBe(0);
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    run(world, 31 * TICK_RATE);
    expect(world.animals.size).toBe(1);
  });
});

describe("leading", () => {
  it("F puts a cow on a lead; it follows; taking damage snaps the rope", () => {
    const { world, c, x, y } = arena();
    const cow = world.spawnAnimal(AnimalKind.Cow, x + 120, y);
    c.conn.pendingLead = true;
    world.tick();
    expect(cow.leaderId).toBe(c.player.id);
    expect(c.player.leading).toBe(cow.id);

    c.conn.input = { move: 4, aim: Math.PI, buttons: 0 }; // walk left
    run(world, 2 * TICK_RATE);
    expect(cow.x).toBeLessThan(x);

    world.spawnAnimal(AnimalKind.Bull, c.player.x - 150, c.player.y);
    run(world, 2 * TICK_RATE);
    expect(c.player.hp).toBeLessThan(100);
    expect(cow.leaderId).toBe(0);
    expect(c.player.leading).toBe(0);
  });

  it("only friendly animals can be led", () => {
    const { world, c, x, y } = arena();
    world.spawnAnimal(AnimalKind.Rabbit, x + 100, y).timer = 1000;
    c.conn.pendingLead = true;
    world.tick();
    expect(c.player.leading).toBe(0);
    expect(c.received.some((m) => m.type === ServerMsg.Notice)).toBe(true);
  });

  it("the Lead message round-trips", () => {
    expect(decodeClientMessage(encodeLead(new BinaryWriter(8)))).toEqual({ type: ClientMsg.Lead });
  });
});

describe("network", () => {
  it("sends animals in view with their health and leader", () => {
    const { world, c, x, y } = arena();
    world.spawnAnimal(AnimalKind.Pig, x + 300, y);
    world.tick();
    const snap = c.received.filter((m) => m.type === ServerMsg.Snapshot).at(-1);
    expect(snap?.type === ServerMsg.Snapshot && snap.animals).toEqual([
      expect.objectContaining({ kind: AnimalKind.Pig, hpPercent: 100, leaderId: 0 }),
    ]);
    expect(Biome.Grassland).toBe(biomeAt(y));
  });
});
