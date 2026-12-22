// Custom maps (maps/*.ts): the coast, placed buildings and nature, and the
// NPCs that live there.

import { describe, expect, it } from "vitest";
import {
  ClassId, HatId, ItemId, ResourceKind, RIVER_Y, ServerMsg, TICK_RATE, WeaponId, WeaponSkin,
  fence, house, inPolygon, row, wallRing,
  type MapDef, type NpcDef,
} from "@upperworld/shared";
import type { Player } from "../src/entities.ts";
import { World } from "../src/world.ts";
import island from "../../maps/island.ts";
import { connect } from "./helpers.ts";

const run = (world: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.tick();
};

/** A small square island in the southern grassland, empty unless told otherwise. */
const ISLAND: MapDef["coast"] = [[4000, 9000], [6000, 9000], [6000, 11000], [4000, 11000]];
const small = (extra: Partial<MapDef> = {}): MapDef => ({ name: "test", coast: ISLAND, nature: "none", spawn: { rect: [4800, 9800, 5200, 10200] }, ...extra });
const npc = (world: World, name: string) => [...world.players.values()].find((p) => p.name === name) as Player;

describe("map helpers", () => {
  it("builds a house from four posts and four segments, one of them the door", () => {
    const b = house([1000, 1000], { size: [200, 150], door: "east" });
    expect(b.filter((x) => "item" in x && x.item === ItemId.Post)).toHaveLength(4);
    const segs = b.filter((x) => "segment" in x);
    expect(segs).toHaveLength(4);
    expect(segs.filter((x) => "segment" in x && x.segment === ItemId.Door)).toHaveLength(1);
  });

  it("leaves gates in a wall ring", () => {
    const full = wallRing([0, 0], 500).filter((b) => "item" in b).length;
    const gated = wallRing([0, 0], 500, { gates: [0, 180], gateWidth: 200 }).filter((b) => "item" in b);
    expect(gated.length).toBeLessThan(full - 2);
    // Nothing right at the east gate.
    expect(gated.some((b) => "item" in b && Math.hypot(b.at[0] - 500, b.at[1]) < 60)).toBe(false);
  });

  it("knows inside from outside", () => {
    expect(inPolygon(ISLAND!, 5000, 10000)).toBe(true);
    expect(inPolygon(ISLAND!, 3000, 10000)).toBe(false);
  });
});

describe("custom map", () => {
  it("tells clients the coast, and the sea stops players", () => {
    const world = new World({ animals: false, map: small() });
    const c = connect(world);
    expect(c.received.find((m) => m.type === ServerMsg.MapInfo)).toEqual({ type: ServerMsg.MapInfo, coast: ISLAND!.flat(), features: 0 });
    expect(inPolygon(ISLAND!, c.player.x, c.player.y)).toBe(true);
    c.conn.input = { move: 8, aim: 0, buttons: 0 }; // walk east into the sea
    run(world, 15 * TICK_RATE);
    expect(c.player.x).toBeLessThan(6000);
    expect(c.player.x).toBeGreaterThan(5900);
  });

  it("places buildings that make rooms and can't be broken", () => {
    const world = new World({ animals: false, map: small({ buildings: [...house([5000, 9500])] }) });
    run(world, 2);
    expect([...world.structures.values()].filter((s) => s.item === ItemId.Post)).toHaveLength(4);
    expect(world.settlements.rooms.size).toBe(1);
    expect([...world.structures.values()].every((s) => s.hp === Infinity)).toBe(true);
  });

  it("fails loudly on a segment to a post that does not exist", () => {
    expect(() => new World({ animals: false, map: small({ buildings: [{ segment: ItemId.Fence, from: "a", to: "nope" }] }) })).toThrow(/unknown id/);
  });

  it("scatters nature on land, outside clear areas, the same every time", () => {
    const map = small({
      scatter: [{ area: { rect: [3000, 8000, 7000, 12000] }, kinds: [ResourceKind.Tree], density: 20 }],
      clear: [{ circle: [5000, 10000, 400] }],
      resources: [{ kind: ResourceKind.Stone, at: [4500, 9500], size: 200 }],
    });
    const a = new World({ animals: false, map }), b = new World({ animals: false, map });
    expect(a.resources.length).toBeGreaterThan(20);
    expect(a.resources.map((r) => [r.x, r.y])).toEqual(b.resources.map((r) => [r.x, r.y]));
    expect(a.resources[0]).toMatchObject({ kind: ResourceKind.Stone, size: 200 });
    for (const r of a.resources.slice(1)) {
      expect(inPolygon(ISLAND!, r.x, r.y)).toBe(true);
      expect(Math.hypot(r.x - 5000, r.y - 10000)).toBeGreaterThan(400);
    }
  });

  it("places animals where the map says", () => {
    const world = new World({ map: small({ animals: [{ kind: 3, at: [5000, 9500], count: 2 }] }) });
    expect(world.animals.size).toBe(2);
  });

  it("lets platforms in the river work as a bridge", () => {
    const world = new World({ animals: false, map: { name: "bridge", buildings: row(ItemId.Platform, [3000, RIVER_Y - 400], [3000, RIVER_Y + 400], 80) } });
    const c = connect(world);
    c.player.x = 3000;
    c.player.y = RIVER_Y - 300;
    c.conn.input = { move: 2, aim: 0, buttons: 0 }; // walk south across
    run(world, 3 * TICK_RATE);
    expect(Math.abs(c.player.x - 3000)).toBeLessThan(30);
    expect(c.player.y).toBeGreaterThan(RIVER_Y + 300);
    // Without the bridge the current carries you a long way downstream.
    const wet = new World({ animals: false });
    const d = connect(wet);
    d.player.x = 3000;
    d.player.y = RIVER_Y - 300;
    d.conn.input = { move: 2, aim: 0, buttons: 0 };
    run(wet, 4 * TICK_RATE);
    expect(d.player.x - 3000).toBeGreaterThan(200);
  });
});

describe("NPCs", () => {
  const withNpcs = (npcs: NpcDef[], extra: Partial<MapDef> = {}) => new World({ animals: false, map: small({ npcs, ...extra }) });

  it("spawn at home wearing their kit, and stay off the leaderboard", () => {
    const world = withNpcs([{ name: "Sam", home: [5000, 9500], kit: { class: ClassId.Samurai, weapon: WeaponId.Katana, ore: WeaponSkin.Ruby, hat: HatId.SamuraiArmor } }]);
    const c = connect(world, "me");
    run(world, 2 * TICK_RATE);
    const sam = npc(world, "Sam");
    expect(sam).toMatchObject({ cls: ClassId.Samurai, primary: WeaponId.Katana, hat: HatId.SamuraiArmor, npc: true });
    expect(sam.skins[WeaponId.Katana]).toBe(WeaponSkin.Ruby);
    expect(Math.hypot(sam.x - 5000, sam.y - 9500)).toBeLessThan(10);
    const board = c.received.filter((m) => m.type === ServerMsg.Leaderboard).at(-1);
    expect(board && "entries" in board && board.entries.map((e) => e.name)).toEqual(["me"]);
  });

  it("walk a patrol, then the next step, then start over", () => {
    const world = withNpcs([{ name: "Pat", home: [4500, 9500], routine: [{ patrol: [[5500, 9500], [5500, 10500]] }, { say: "done" }] }]);
    let reachedFirst = false, reachedSecond = false;
    for (let i = 0; i < 30 * TICK_RATE; i++) {
      world.tick();
      const p = npc(world, "Pat");
      if (Math.hypot(p.x - 5500, p.y - 9500) < 40) reachedFirst = true;
      if (reachedFirst && Math.hypot(p.x - 5500, p.y - 10500) < 40) reachedSecond = true;
    }
    expect(reachedFirst && reachedSecond).toBe(true);
  });

  it("gather from the resource at a spot", () => {
    const world = withNpcs([{ name: "Lumber", home: [4700, 9600], kit: { weapon: WeaponId.BasicAxe }, routine: [{ gather: [5000, 9600], seconds: 30 }] }],
      { resources: [{ kind: ResourceKind.Tree, at: [5000, 9600], size: 80 }] });
    run(world, 2);
    const p = npc(world, "Lumber");
    const wood = p.materials[0];
    run(world, 10 * TICK_RATE);
    expect(p.materials[0]).toBeGreaterThan(wood);
  });

  it("fight enemies from another tribe, and come back after dying", () => {
    const world = withNpcs([
      { name: "Red", tribe: "R", home: [4900, 10000], fight: "enemies", respawnSeconds: 2, kit: { weapon: WeaponId.Katana, ore: WeaponSkin.Diamond } },
      { name: "Blue", tribe: "B", home: [5100, 10000], fight: "enemies", respawnSeconds: 2, kit: { weapon: WeaponId.Fists } },
    ]);
    let blueDied = false;
    for (let i = 0; i < 40 * TICK_RATE && !blueDied; i++) {
      world.tick();
      if (!npc(world, "Blue")) blueDied = true;
    }
    expect(blueDied).toBe(true);
    let back = false;
    for (let i = 0; i < 4 * TICK_RATE && !back; i++) {
      world.tick();
      back = !!npc(world, "Blue");
    }
    expect(back).toBe(true);
  });

  it("leave people alone unless told to fight; 'back' NPCs hit back", () => {
    const world = withNpcs([
      { name: "Calm", home: [4800, 10000] },
      { name: "Proud", home: [5200, 10000], fight: "back" },
    ]);
    const c = connect(world, "me");
    c.player.x = 5000;
    c.player.y = 10000;
    run(world, 3 * TICK_RATE);
    expect(c.player.hp).toBe(c.player.maxHp);
    // Punch Proud: Proud comes after us.
    const proud = npc(world, "Proud");
    c.player.x = proud.x - 80;
    c.player.y = proud.y;
    c.conn.input = { move: 0, aim: 0, buttons: 2 };
    run(world, TICK_RATE);
    c.conn.input = { move: 4, aim: Math.PI, buttons: 0 }; // and run away
    run(world, 4 * TICK_RATE);
    expect(c.player.hp).toBeLessThan(c.player.maxHp);
  });

  it("tribemates are allies, and an NPC can own buildings", () => {
    const world = withNpcs([
      { name: "A", tribe: "T", home: [4800, 10000] },
      { name: "B", tribe: "T", home: [5200, 10000] },
    ], { buildings: fence([[4500, 9500], [4700, 9500], [4700, 9700]], false, "A") });
    run(world, 2);
    const a = npc(world, "A"), b = npc(world, "B");
    expect(world.tribes.allied(a.id, b.id)).toBe(true);
    expect([...world.structures.values()].every((s) => s.ownerId === a.id)).toBe(true);
    expect(() => withNpcs([], { buildings: [{ item: ItemId.Post, at: [5000, 10000], owner: "Ghost" }] })).toThrow(/not an NPC/);
  });
});

describe("the island map", () => {
  it("loads, and its people come to life", () => {
    const world = new World({ map: island });
    run(world, 3 * TICK_RATE);
    expect(world.npcs?.list.length).toBe(island.npcs!.length);
    // Most are alive (the ruins skirmish starts straight away, so a few may be down).
    expect(world.players.size).toBeGreaterThan(island.npcs!.length - 8);
    expect(world.settlements.rooms.size).toBeGreaterThan(20);
  });
});
