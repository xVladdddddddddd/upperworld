// Milestone 8c: the settlement add-on. Posts joined by segments, rooms with
// roofs, and furniture that only works inside a closed room.

import { describe, expect, it } from "vitest";
import {
  Button, ChestAction, HELD_SECONDARY, ITEMS, ItemId, Material, PLAYER_RADIUS, SNOW_END, ServerMsg, TICK_RATE, WeaponId,
  type ItemIdT,
  RULES,
} from "@upperworld/shared";
import type { Structure } from "../src/entities.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect, type TestClient } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

function setup(names = ["builder"]) {
  const world = new World({ animals: false });
  const clients = names.map((n) => connect(world, n));
  const [x, y] = clearSpot(world, 500);
  clients.forEach((c, i) => {
    // Others start out of the way, so nobody shoves the builder.
    c.player.x = x + i * 1500;
    c.player.y = y;
    c.player.age = 13;
    for (const m of [Material.Wood, Material.Stone, Material.Food, Material.Iron, Material.Coal]) c.player.materials[m] = 10000;
  });
  return { world, clients, c: clients[0], x, y };
}

/** Clicks once with `item` in hand, aiming at `angle`. */
function use(world: World, c: TestClient, item: number, angle = 0) {
  c.conn.pendingSelect = item;
  c.conn.input = { move: 0, aim: angle, buttons: Button.Attack };
  world.tick();
  c.conn.input = { move: 0, aim: angle, buttons: 0 };
  world.tick();
}

const newest = (world: World) => [...world.structures.values()].at(-1)!;

/** Puts a post at (x, y) by standing just left of it. */
function post(world: World, c: TestClient, x: number, y: number): Structure {
  c.player.x = x - (PLAYER_RADIUS + ITEMS[ItemId.Post].scale! + 5);
  c.player.y = y;
  use(world, c, ItemId.Post);
  const s = newest(world);
  expect(s.item).toBe(ItemId.Post);
  return s;
}

function join(world: World, c: TestClient, a: Structure, b: Structure, item: ItemIdT = ItemId.WoodWallSegment) {
  c.player.x = (a.x + b.x) / 2;
  c.player.y = (a.y + b.y) / 2 + 120;
  c.conn.pendingSegment = { item, a: a.id, b: b.id };
  world.tick();
}

/** A square room 340 wide centred on (cx, cy): 8 posts, 8 segments. `kinds` picks each side's segment. */
function room(world: World, c: TestClient, cx: number, cy: number, kinds: ItemIdT[] = []) {
  const h = 170;
  const ring: [number, number][] = [[-h, -h], [0, -h], [h, -h], [h, 0], [h, h], [0, h], [-h, h], [-h, 0]];
  const posts = ring.map(([dx, dy]) => post(world, c, cx + dx, cy + dy));
  const segs = posts.map((p, i) => {
    join(world, c, p, posts[(i + 1) % posts.length], kinds[i] ?? ItemId.WoodWallSegment);
    return newest(world);
  });
  c.player.x = cx;
  c.player.y = cy;
  world.tick();
  return { posts, segs };
}

describe("segments", () => {
  it("join two nearby posts at any angle, cost wood, and block players", () => {
    const { world, c, x, y } = setup();
    const a = post(world, c, x, y);
    const b = post(world, c, x + 120, y + 90);
    const wood = c.player.materials[Material.Wood];
    join(world, c, a, b);
    const s = newest(world);
    expect(s.seg).toMatchObject({ a: a.id, b: b.id });
    expect(c.player.materials[Material.Wood]).toBe(wood - 25);

    // Walk straight at the middle of it: you slide along it but never cross.
    c.player.x = s.x;
    c.player.y = s.y + 150;
    c.conn.input = { move: 1, aim: 0, buttons: 0 }; // up
    const side = () => Math.sign((b.x - a.x) * (c.player.y - a.y) - (b.y - a.y) * (c.player.x - a.x));
    const before = side();
    run(world, TICK_RATE);
    expect(side()).toBe(before);
  });

  it("refuse posts too far apart, and crossing another segment", () => {
    const { world, c, x, y } = setup();
    const a = post(world, c, x, y);
    const far = post(world, c, x + 400, y);
    join(world, c, a, far);
    expect(newest(world)).toBe(far);
    // 250 apart (206 between their edges) is within the longer gap.
    const near = post(world, c, x, y + 250);
    join(world, c, a, near);
    expect(newest(world).seg).toMatchObject({ a: a.id, b: near.id });

    const b = post(world, c, x + 150, y);
    const up = post(world, c, x + 75, y - 80);
    const down = post(world, c, x + 75, y + 80);
    join(world, c, a, b);
    const wall = newest(world);
    join(world, c, up, down);
    expect(newest(world)).toBe(wall);
  });

  it("moomoo walls work as posts, and losing a post takes its segments", () => {
    const { world, c, x, y } = setup();
    c.player.x = x - 90;
    c.player.y = y;
    use(world, c, ItemId.WoodWall);
    const wall = newest(world);
    const p = post(world, c, x + 140, y);
    join(world, c, wall, p);
    expect(newest(world).seg).not.toBeNull();
    c.player.x = p.x - 90;
    c.player.y = p.y;
    p.hp = 1;
    c.player.primary = WeaponId.Sword;
    use(world, c, 255, 0);
    expect([...world.structures.values()].some((s) => s.seg)).toBe(false);
  });

  it("doors let you through but not strangers", () => {
    const { world, clients: [c, enemy], x, y } = setup(["owner", "enemy"]);
    const a = post(world, c, x, y);
    const b = post(world, c, x + 150, y);
    join(world, c, a, b, ItemId.Door);
    const door = newest(world);
    for (const [who, dx] of [[c, -38], [enemy, 38]] as const) {
      who.player.x = door.x + dx;
      who.player.y = door.y + 100;
      who.conn.input = { move: 1, aim: 0, buttons: 0 };
    }
    run(world, TICK_RATE);
    expect(c.player.y).toBeLessThan(door.y - PLAYER_RADIUS);
    expect(enemy.player.y).toBeGreaterThan(door.y);
  });

  it("arrows fly over fences but not walls", () => {
    for (const [item, passes] of [[ItemId.Fence, true], [ItemId.WoodWallSegment, false]] as const) {
      const { world, clients: [shooter, target], x, y } = setup(["shooter", "target"]);
      const a = post(world, target, x + 200, y - 75);
      const b = post(world, target, x + 200, y + 75);
      join(world, target, a, b, item);
      shooter.player.x = x;
      shooter.player.y = y;
      target.player.x = x + 400;
      target.player.y = y;
      shooter.player.secondary = WeaponId.NormalBow;
      use(world, shooter, HELD_SECONDARY, 0);
      run(world, 10);
      expect(target.player.hp < 100).toBe(passes);
    }
  });
});

describe("rooms", () => {
  it("a closed loop becomes a roofed room; breaking a segment opens it", () => {
    const { world, c, x, y } = setup();
    const { segs } = room(world, c, x, y);
    const add = c.received.find((m) => m.type === ServerMsg.RoomAdd);
    expect(add?.type === ServerMsg.RoomAdd && add.roofed).toBe(true);
    expect(world.settlements.rooms.size).toBe(1);

    c.player.x = segs[0].x;
    c.player.y = segs[0].y + 90;
    segs[0].hp = 1;
    c.player.primary = WeaponId.Sword;
    use(world, c, 255, -Math.PI / 2);
    expect(world.settlements.rooms.size).toBe(0);
    expect(c.received.some((m) => m.type === ServerMsg.RoomRemove)).toBe(true);
  });

  it("a fence loop is a pen with no roof", () => {
    const { world, c, x, y } = setup();
    room(world, c, x, y, Array(8).fill(ItemId.Fence));
    expect([...world.settlements.rooms.values()][0].roofed).toBe(false);
  });

  it("new players learn about rooms that already exist", () => {
    const { world, c, x, y } = setup();
    room(world, c, x, y);
    const late = connect(world, "late");
    expect(late.received.some((m) => m.type === ServerMsg.RoomAdd)).toBe(true);
  });
});

describe("furniture", () => {
  it("only goes inside your closed room", () => {
    const { world, c, x, y } = setup();
    use(world, c, ItemId.Bed);
    expect(world.structures.size).toBe(0);
    expect(c.received.some((m) => m.type === ServerMsg.Notice && m.text.includes("closed room"))).toBe(true);
    room(world, c, x, y);
    use(world, c, ItemId.Bed);
    expect(newest(world).item).toBe(ItemId.Bed);
  });

  it("a bed heals you while the room is closed, and stops when it is broken open", () => {
    const { world, c, x, y } = setup();
    const { segs } = room(world, c, x, y);
    use(world, c, ItemId.Bed);
    const bed = newest(world);
    c.player.hp = 50;
    c.player.x = bed.x;
    c.player.y = bed.y;
    run(world, TICK_RATE);
    expect(c.player.hp).toBeCloseTo(60, 0);

    c.player.x = segs[2].x - 90;
    c.player.y = segs[2].y;
    segs[2].hp = 1;
    c.player.primary = WeaponId.Sword;
    use(world, c, 255, 0);
    expect(bed.roomId).toBe(0);
    c.player.hp = 50;
    c.player.x = bed.x;
    c.player.y = bed.y;
    run(world, TICK_RATE);
    expect(c.player.hp).toBeLessThan(52);
  });

  it("a chest opens with F, stores what you pick in 300-slots, and a raider gets half", () => {
    const { world, clients: [c, raider], x, y } = setup(["owner", "raider"]);
    room(world, c, x, y);
    use(world, c, ItemId.Chest);
    const chest = newest(world);
    const slots = chest.slots!;
    expect(slots).toHaveLength(6);
    c.player.materials.fill(0);
    c.player.materials[Material.Wood] = 700;
    c.player.materials[Material.Stone] = 100;
    c.player.materials[Material.Gold] = 100;
    c.player.x = chest.x - 75;
    c.player.y = chest.y;

    // Nothing happens until it is open.
    c.conn.pendingChest.push({ action: ChestAction.Store, index: Material.Wood, amount: 300 });
    world.tick();
    expect(c.player.materials[Material.Wood]).toBe(700);

    c.conn.pendingLead = true; // F
    world.tick();
    expect(c.player.openChest).toBe(chest.id);
    const views = () => c.received.filter((m) => m.type === ServerMsg.Chest);
    expect(views().at(-1)).toMatchObject({ id: chest.id });

    // 650 wood fills two slots and part of a third; stone gets its own slot; gold never goes in.
    c.conn.pendingChest.push(
      { action: ChestAction.Store, index: Material.Wood, amount: 300 },
      { action: ChestAction.Store, index: Material.Wood, amount: 350 },
      { action: ChestAction.Store, index: Material.Stone, amount: 9999 },
      { action: ChestAction.Store, index: Material.Gold, amount: 100 },
    );
    world.tick();
    expect(slots.map((sl) => sl.amount)).toEqual([300, 300, 50, 100, 0, 0]);
    expect(slots[3].material).toBe(Material.Stone);
    expect(c.player.materials[Material.Wood]).toBe(50);
    expect(c.player.materials[Material.Stone]).toBe(0);
    expect(c.player.materials[Material.Gold]).toBe(100);

    // Topping up fills the part-full wood slot before an empty one.
    c.conn.pendingChest.push({ action: ChestAction.Store, index: Material.Wood, amount: 50 });
    world.tick();
    expect(slots[2].amount).toBe(100);

    c.conn.pendingChest.push({ action: ChestAction.Take, index: 0, amount: 0 });
    world.tick();
    expect(c.player.materials[Material.Wood]).toBe(300);
    expect(slots[0].amount).toBe(0);

    // Walking away closes it.
    c.player.x -= 1000;
    world.tick();
    expect(c.player.openChest).toBe(-1);
    expect(views().at(-1)).toMatchObject({ slots: [] });

    // Someone else's F at your chest does not open it.
    raider.player.materials.fill(0);
    raider.player.x = chest.x - 75;
    raider.player.y = chest.y;
    raider.conn.pendingLead = true;
    world.tick();
    expect(raider.player.openChest).toBe(-1);

    // Breaking it pays the raider half of every slot: (300 + 100) / 2 wood, 100 / 2 stone.
    chest.hp = 1;
    raider.player.primary = WeaponId.Sword;
    use(world, raider, 255, 0);
    expect(world.structures.has(chest.id)).toBe(false);
    // ... and the usual share of what the chest itself cost.
    expect(raider.player.materials[Material.Wood]).toBe(200 + Math.floor(60 * RULES.raid.refundShare));
    expect(raider.player.materials[Material.Stone]).toBe(50);
  });

  it("iron wall segments need a working workbench nearby", () => {
    const { world, c, x, y } = setup();
    const a = post(world, c, x + 400, y);
    const b = post(world, c, x + 400, y + 150);
    join(world, c, a, b, ItemId.IronWallSegment);
    expect(newest(world)).toBe(b);
    room(world, c, x, y);
    use(world, c, ItemId.Workbench);
    join(world, c, a, b, ItemId.IronWallSegment);
    expect(newest(world).item).toBe(ItemId.IronWallSegment);
  });

  it("a furnace takes away the snow slowdown nearby", () => {
    const { world, c } = setup();
    // A clear spot in the snow.
    let x = 0;
    const y = SNOW_END - 450;
    for (let tx = 600; tx < 13000 && !x; tx += 50) {
      if (world.resources.every((r) => (r.x - tx) ** 2 + (r.y - y) ** 2 > 330 ** 2 && (r.x - tx - 2000) ** 2 + (r.y - y) ** 2 > 300 ** 2)) x = tx;
    }
    expect(x).toBeGreaterThan(0);
    room(world, c, x, y);
    expect(world.settlements.rooms.size).toBe(1);
    use(world, c, ItemId.Furnace);
    expect(newest(world).roomId).not.toBe(0);
    c.player.x = x - 60;
    c.player.y = y;
    c.conn.input = { move: 2, aim: 0, buttons: 0 };
    const y0 = c.player.y;
    run(world, 4);
    const warm = c.player.y - y0;

    c.player.x = x + 2000;
    c.player.y = y;
    c.player.vx = c.player.vy = 0;
    run(world, 4);
    const cold = c.player.y - y;
    expect(warm).toBeGreaterThan(cold * 1.2);
  });
});

describe("unlocking", () => {
  it("settlement pieces are never cards and unlock by age alone", () => {
    const { world, c } = setup();
    c.player.age = 3;
    c.conn.pendingSelect = ItemId.Post;
    world.tick();
    expect(c.player.held).not.toBe(ItemId.Post);
    c.player.age = 4;
    c.conn.pendingSelect = ItemId.Post;
    world.tick();
    expect(c.player.held).toBe(ItemId.Post);
    expect(ITEMS.filter((d) => d.settlement).every((d) => d.age >= 4)).toBe(true);
  });

  it("the stone wall segment needs the stone wall", () => {
    const { world, c } = setup();
    c.conn.pendingSelect = ItemId.StoneWallSegment;
    world.tick();
    expect(c.player.held).not.toBe(ItemId.StoneWallSegment);
    c.player.items[c.player.items.indexOf(ItemId.WoodWall)] = ItemId.StoneWall;
    c.conn.pendingSelect = ItemId.StoneWallSegment;
    world.tick();
    expect(c.player.held).toBe(ItemId.StoneWallSegment);
  });
});
