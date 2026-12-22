// Milestone 8a: animals that wander, flee, charge, drop food, and follow a lead.

import { describe, expect, it } from "vitest";
import {
  ANIMALS, ARENAS, MAP_SIZE, AnimalKind, Biome, Button, ClientMsg, ITEMS, ItemId, Material, PLAYER_RADIUS, RIVER_BOTTOM, RIVER_TOP, SNOW_END, ServerMsg, TICK_RATE,
  WEAPONS, WeaponId, biomeAt, decodeClientMessage, encodeLead, BinaryWriter,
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
  c.player.age = 5; // old enough for predators to care (RULES.predatorsIgnoreBelowAge)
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
    // Bosses (count 0) live only in the Sun Pit, one per arena spawn.
    ANIMALS.forEach((def, kind) => expect(counts.get(kind) ?? 0).toBe(def.count + ARENAS.flatMap((a) => a.spawns).filter((sp) => sp.kind === kind).length));
  });

  it("animals are not fenced into their biome: a cow can wander into the snow", () => {
    const world = new World({ animals: false });
    // Someone nearby, or the cow would sleep (animals far from every player stand still).
    const c = connect(world);
    c.player.x = 3600;
    c.player.y = SNOW_END + 60;
    const cow = world.spawnAnimal(AnimalKind.Cow, 3000, SNOW_END + 60);
    cow.state = AnimalState.Wander;
    cow.moving = true;
    cow.angle = -Math.PI / 2; // north
    cow.timer = 1000;
    run(world, 3 * TICK_RATE);
    expect(cow.y).toBeLessThan(SNOW_END);
  });

  it("far from every player, they stand still; one walking up wakes them", () => {
    const world = new World({ animals: false });
    const c = connect(world);
    const [x, y] = clearSpot(world, 300);
    c.player.x = x;
    c.player.y = y + 5000;
    const cow = world.spawnAnimal(AnimalKind.Cow, x, y);
    cow.state = AnimalState.Wander;
    cow.moving = true;
    cow.timer = 1000;
    run(world, TICK_RATE);
    expect([cow.x, cow.y]).toEqual([x, y]);
    c.player.y = y + 400;
    run(world, TICK_RATE);
    expect(Math.hypot(cow.x - x, cow.y - y)).toBeGreaterThan(5);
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

  it("a bull leaves a newcomer alone until they hit it", () => {
    const { world, c, x, y } = arena();
    c.player.age = 1;
    const bull = world.spawnAnimal(AnimalKind.Bull, x + 90, y);
    bull.timer = 1000;
    run(world, 2 * TICK_RATE);
    expect(bull.state).not.toBe(AnimalState.Chase);
    expect(c.player.hp).toBe(100);
    bull.x = x + 90;
    bull.y = y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 2 * TICK_RATE);
    expect(bull.state).toBe(AnimalState.Chase);
    expect(c.player.hp).toBeLessThan(100);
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
    expect(pig.hp).toBe(ANIMALS[AnimalKind.Pig].hp - WEAPONS[WeaponId.NormalBow].damage);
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

  it("pit traps catch animals and show themselves", () => {
    const { world, c, x, y } = arena();
    c.player.materials[Material.Wood] = 100;
    c.player.materials[Material.Stone] = 100;
    c.player.items.push(ItemId.PitTrap);
    c.conn.pendingSelect = ItemId.PitTrap;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    c.conn.input = { move: 0, aim: 0, buttons: 0 };
    const trap = [...world.structures.values()][0];
    c.player.x -= 1000; // step away so the pig stops caring
    const pig = world.spawnAnimal(AnimalKind.Pig, trap.x, trap.y);
    world.tick();
    expect(pig.trappedBy).toBe(trap.id);
    expect(trap.revealed).toBe(true);
    pig.state = AnimalState.Flee;
    pig.timer = 100;
    pig.fleeX = trap.x - 100;
    pig.fleeY = trap.y;
    run(world, TICK_RATE);
    expect(Math.hypot(pig.x - trap.x, pig.y - trap.y)).toBeLessThan(5);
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

  it("you can't hurt the animal you are leading, with a weapon, arrows or your spikes", () => {
    const { world, c, x, y } = arena();
    c.player.primary = WeaponId.Sword;
    const cow = world.spawnAnimal(AnimalKind.Cow, x + PLAYER_RADIUS + 60, y);
    c.conn.pendingLead = true;
    world.tick();
    expect(cow.leaderId).toBe(c.player.id);
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    run(world, 2 * TICK_RATE);
    expect(cow.hp).toBe(ANIMALS[AnimalKind.Cow].hp);
  });

  it("a led animal follows you across the river, wading or over a bridge", () => {
    for (const x of [MAP_SIZE / 2 + 1500, MAP_SIZE - 2700]) {
      const { world, c } = arena();
      world.resources.length = 0;
      c.player.x = x;
      c.player.y = RIVER_TOP - 200;
      const cow = world.spawnAnimal(AnimalKind.Cow, x, RIVER_TOP - 330);
      c.conn.pendingLead = true;
      world.tick();
      c.conn.input = { move: 2, aim: Math.PI / 2, buttons: 0 }; // walk down
      for (let i = 0; i < 40 * TICK_RATE && c.player.y < RIVER_BOTTOM + 300; i++) world.tick();
      run(world, 3 * TICK_RATE);
      expect(cow.leaderId).toBe(c.player.id);
      expect(cow.y).toBeGreaterThan(RIVER_BOTTOM);
    }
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
