// Milestone 6: moomoo's classic buildings, placed and fought over.

import { describe, expect, it } from "vitest";
import {
  Button, CLASS_CARD_BASE, HELD_WEAPON, ITEMS, ItemId, Material, PLAYER_RADIUS, RIVER_Y, ServerMsg,
  TICK_RATE, type ItemIdT,
} from "@upperworld/shared";
import { chooseUpgrade, grantAgeUp, upgradeOptions } from "../src/progression.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

const rich = (c: TestClient) => {
  c.player.materials[Material.Wood] = 10000;
  c.player.materials[Material.Stone] = 10000;
  c.player.materials[Material.Food] = 10000;
};

/** Selects an item and clicks once, aiming at `angle`. */
function build(world: World, c: TestClient, item: ItemIdT, angle = 0) {
  c.conn.pendingSelect = item;
  c.conn.input = { move: 0, aim: angle, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: angle, buttons: 0 };
  world.tick(); // let go of the button, as a real click does
}

function setup(names = ["builder"]) {
  const world = new World({ animals: false });
  const clients = names.map((n) => connect(world, n));
  const [x, y] = clearSpot(world);
  clients.forEach((c, i) => {
    c.player.x = x + i * 400;
    c.player.y = y;
    rich(c);
  });
  return { world, clients, x, y };
}

describe("placing buildings", () => {
  it("puts a wall in front of you, charges for it, and puts the item away", () => {
    const { world, clients: [c], x, y } = setup();
    build(world, c, ItemId.WoodWall);
    const walls = [...world.structures.values()];
    expect(walls).toHaveLength(1);
    expect(walls[0].x).toBeCloseTo(x + PLAYER_RADIUS + 50 + 5, 0);
    expect(walls[0].y).toBeCloseTo(y, 0);
    expect(c.player.materials[Material.Wood]).toBe(10000 - 10);
    expect(c.player.held).toBe(HELD_WEAPON);
  });

  it("refuses without resources and says why", () => {
    const { world, clients: [c] } = setup();
    c.player.materials[Material.Wood] = 5;
    build(world, c, ItemId.WoodWall);
    expect(world.structures.size).toBe(0);
    expect(c.received.some((m) => m.type === ServerMsg.Notice && m.text === "Not enough resources")).toBe(true);
  });

  it("refuses overlapping buildings", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.WoodWall);
    build(world, c, ItemId.Spikes);
    expect(world.structures.size).toBe(1);
  });

  it("snaps a wall placed slightly into another so the two touch, with no gap", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.WoodWall, 0);
    build(world, c, ItemId.WoodWall, (40 * Math.PI) / 180); // straight ahead would overlap the first
    const [a, b] = [...world.structures.values()];
    expect(b).toBeDefined();
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    expect(d).toBeGreaterThanOrEqual(a.size + b.size);
    expect(d).toBeLessThan(a.size + b.size + 8);
  });

  it("refuses to build in the river", () => {
    const { world, clients: [c] } = setup();
    c.player.y = RIVER_Y;
    build(world, c, ItemId.WoodWall);
    expect(world.structures.size).toBe(0);
  });

  it("enforces moomoo's per-group limit (7 windmills)", () => {
    const { world, clients: [c] } = setup();
    for (let i = 0; i < 9; i++) {
      c.player.x += 150;
      build(world, c, ItemId.Windmill, Math.PI / 2);
    }
    expect(world.structures.size).toBe(7);
    expect(c.received.some((m) => m.type === ServerMsg.Notice && m.text.includes("limit reached"))).toBe(true);
  });

  it("ignores items the player does not own", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.CastleWall);
    expect(world.structures.size).toBe(0);
  });
});

describe("what buildings do", () => {
  it("walls block movement", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.WoodWall);
    const wall = [...world.structures.values()][0];
    c.conn.input = { move: 8 /* right */, aim: 0, buttons: 0 };
    for (let i = 0; i < 40; i++) world.tick();
    expect(Math.hypot(c.player.x - wall.x, c.player.y - wall.y)).toBeGreaterThanOrEqual(wall.radius + PLAYER_RADIUS - 0.5);
  });

  it("break after enough enemy hits and disappear from snapshots", () => {
    const { world, clients: [c, enemy] } = setup(["builder", "enemy"]);
    build(world, c, ItemId.WoodWall);
    const wall = [...world.structures.values()][0];
    world.tick();
    enemy.player.x = wall.x + wall.radius + PLAYER_RADIUS + 5;
    enemy.player.y = wall.y;
    enemy.conn.input = { move: 0, aim: Math.PI, buttons: Button.Attack };
    // 380 hp, and a punch does 15 x 0.5 to buildings: 51 punches.
    for (let i = 0; i < 51 * 5 + 5 && world.structures.size; i++) world.tick();
    world.tick();
    expect(world.structures.size).toBe(0);
    const removed = c.received.flatMap((m) => (m.type === ServerMsg.Snapshot ? m.staticRemoves : []));
    expect(removed).toContain(wall.id);
  });

  it("spikes hurt enemies but not their owner", () => {
    const { world, clients: [owner, enemy] } = setup(["owner", "enemy"]);
    build(world, owner, ItemId.Spikes);
    const spike = [...world.structures.values()][0];
    // Walk the owner into it: no damage.
    owner.conn.input = { move: 8, aim: 0, buttons: 0 };
    for (let i = 0; i < 20; i++) world.tick();
    expect(owner.player.hp).toBe(100);
    // Drop the enemy onto it.
    enemy.player.x = spike.x + 10;
    enemy.player.y = spike.y;
    world.tick();
    expect(enemy.player.hp).toBe(100 - ITEMS[ItemId.Spikes].damage!);
  });

  it("windmills pay their owner 1 gold per second", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.Windmill);
    build(world, c, ItemId.Windmill, Math.PI);
    for (let i = 0; i < TICK_RATE * 3; i++) world.tick();
    expect(c.player.materials[Material.Gold]).toBeGreaterThanOrEqual(5);
    expect(c.player.materials[Material.Gold]).toBeLessThanOrEqual(6);
  });

  it("buildings outlive their owner's death but not their leaving", () => {
    const { world, clients: [c] } = setup();
    build(world, c, ItemId.WoodWall);
    c.player.hp = 1;
    c.player.poisonDps = 5;
    c.player.poisonTicks = TICK_RATE;
    for (let i = 0; i < TICK_RATE + 2; i++) world.tick();
    expect(c.conn.player).toBeNull();
    expect(world.structures.size).toBe(1);
    world.removeConnection(c.conn);
    expect(world.structures.size).toBe(0);
  });

  it("respawns you on your spawn pad", () => {
    const { world, clients: [c] } = setup();
    c.player.items.push(ItemId.SpawnPad);
    build(world, c, ItemId.SpawnPad);
    const pad = [...world.structures.values()][0];
    world.players.delete(c.player.id); // simulate death without the death screen
    c.conn.player = null;
    c.conn.pendingJoin = { name: "again", skin: 0 };
    world.tick();
    expect(c.conn.player!.x).toBeCloseTo(pad.x, 0);
  });
});

describe("pit traps", () => {
  it("are hidden from enemies, catch them, then show to everyone", () => {
    const { world, clients: [owner, enemy] } = setup(["owner", "enemy"]);
    owner.player.items.push(ItemId.PitTrap);
    build(world, owner, ItemId.PitTrap);
    const trap = [...world.structures.values()][0];
    enemy.player.x = trap.x - 300;
    enemy.player.y = trap.y;
    world.tick();
    const seen = (c: TestClient) =>
      c.received.some((m) => m.type === ServerMsg.Snapshot && m.staticAdds.some((s) => s.id === trap.id));
    expect(seen(owner)).toBe(true);
    expect(seen(enemy)).toBe(false);

    enemy.player.x = trap.x;
    world.tick();
    world.tick();
    expect(enemy.player.trappedBy).toBe(trap.id);
    expect(seen(enemy)).toBe(true);
    const x = enemy.player.x;
    enemy.conn.input = { move: 4, aim: 0, buttons: 0 };
    for (let i = 0; i < 10; i++) world.tick();
    expect(enemy.player.x).toBe(x);
  });
});

describe("blockers and mines", () => {
  it("a boost pad launches you as soon as you touch its edge", () => {
    const { world, clients: [c] } = setup();
    c.player.items.push(ItemId.BoostPad);
    build(world, c, ItemId.BoostPad, 0); // points +x
    const pad = [...world.structures.values()][0];
    // Stand just touching its left edge.
    c.player.x = pad.x - pad.size - PLAYER_RADIUS + 5;
    c.player.y = pad.y;
    const x0 = c.player.x;
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    expect(c.player.x - x0).toBeGreaterThan(400);
  });

  it("an enemy blocker stops you building nearby", () => {
    const { world, clients: [owner, enemy] } = setup(["owner", "enemy"]);
    owner.player.items.push(ItemId.Blocker);
    build(world, owner, ItemId.Blocker);
    enemy.player.x = owner.player.x + 250;
    enemy.player.y = owner.player.y + 120;
    build(world, enemy, ItemId.WoodWall);
    expect(world.structures.size).toBe(1);
  });

  it("a mine gives stone when hit and cannot be broken", () => {
    const { world, clients: [c] } = setup();
    c.player.items.push(ItemId.Mine);
    build(world, c, ItemId.Mine);
    const stone = c.player.materials[Material.Stone];
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    for (let i = 0; i < 200; i++) world.tick(); // 10 s at one swing per 6 ticks
    expect(c.player.materials[Material.Stone]).toBe(stone + Math.ceil(200 / 6));
    expect(world.structures.size).toBe(1);
  });
});

describe("age-up cards", () => {
  it("offers age 2 cards, and a pick replaces the old item in its slot", () => {
    const { world, clients: [c] } = setup();
    c.player.xp = c.player.maxXp - 1;
    c.player.materials[Material.Wood] = 0;
    const tree = world.resources.find((r) => r.kind === 0)!;
    c.player.x = tree.x - tree.radius - PLAYER_RADIUS - 5;
    c.player.y = tree.y;
    c.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(c.player.age).toBe(2);
    expect(upgradeOptions(c.player).sort()).toEqual([ItemId.Cookie, ItemId.StoneWall].sort());
    expect(c.received.some((m) => m.type === ServerMsg.Upgrades && m.options.length === 2)).toBe(true);

    c.conn.pendingUpgrade = ItemId.StoneWall;
    world.tick();
    expect(c.player.items).toContain(ItemId.StoneWall);
    expect(c.player.items).not.toContain(ItemId.WoodWall);
    expect(upgradeOptions(c.player)).toEqual([]);
  });

  it("puts the class pick at age 3 between building picks", () => {
    const { clients: [c] } = setup();
    c.player.upgradePoints = 2; // ages 2 and 3 earned
    expect(chooseUpgrade(c.player, ItemId.Cookie)).toBe(true);
    expect(c.player.upgradeAge).toBe(3);
    expect(upgradeOptions(c.player)).toEqual([CLASS_CARD_BASE, CLASS_CARD_BASE + 1]); // Melee, Archer
    expect(chooseUpgrade(c.player, CLASS_CARD_BASE)).toBe(true);
    expect(c.player.upgradeAge).toBe(4);
    grantAgeUp(c.player); // reaching age 4
    expect(upgradeOptions(c.player).sort()).toEqual([ItemId.PitTrap, ItemId.BoostPad].sort());
  });

  it("rejects picks that are not on offer", () => {
    const { clients: [c] } = setup();
    c.player.upgradePoints = 1;
    expect(chooseUpgrade(c.player, ItemId.CastleWall)).toBe(false);
    expect(c.player.items).not.toContain(ItemId.CastleWall);
  });
});

