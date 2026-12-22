// Gameplay tests: build a World, plug in fake connections, run ticks, and check
// what happened. No sockets, no timers: the World is a pure simulation.

import { describe, expect, it } from "vitest";
import {
  Button, HELD_WEAPON, ItemId, Material, Move, PLAYER_RADIUS, PlayerFlag, RESOURCES, ResourceKind, ServerMsg, TICK_RATE,
} from "@upperworld/shared";
import type { Resource } from "../src/entities.ts";
import { World } from "../src/world.ts";
import { clearSpot, connect } from "./helpers.ts";

/** Puts a player right next to a resource, facing it. */
function standNextTo(p: { x: number; y: number }, r: Resource): number {
  p.x = r.x - r.radius - PLAYER_RADIUS - 5;
  p.y = r.y;
  return 0; // facing +x
}

const firstOf = (world: World, kind: number) => world.resources.find((r) => r.kind === kind)!;

describe("World", () => {
  it("spawns a player and greets them", () => {
    const world = new World({ animals: false });
    const { received, player } = connect(world, "Vlad");
    expect(player.name).toBe("Vlad");
    expect(received.find((m) => m.type === ServerMsg.Welcome)).toMatchObject({ type: ServerMsg.Welcome, playerId: player.id });
    expect(received.some((m) => m.type === ServerMsg.Snapshot)).toBe(true);
  });

  it("strips control characters and falls back to 'unknown'", () => {
    const world = new World({ animals: false });
    expect(connect(world, "\u0000\u0007 ").player.name).toBe("unknown");
  });

  it("moves at about walking speed in grassland", () => {
    const world = new World({ animals: false });
    const { conn, player } = connect(world);
    player.x = 7000;
    player.y = 4000;
    conn.input = { move: Move.Right, aim: 0, buttons: 0 };
    const x0 = player.x;
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    // Up to 300 units in a second, minus the acceleration ramp, unless a tree is in the way.
    expect(player.x - x0).toBeGreaterThan(100);
    expect(player.x - x0).toBeLessThanOrEqual(300);
  });

  it("gathers wood with fists and earns XP", () => {
    const world = new World({ animals: false });
    const { conn, player } = connect(world);
    const tree = firstOf(world, ResourceKind.Tree);
    conn.input = { move: 0, aim: standNextTo(player, tree), buttons: Button.Attack };
    for (let i = 0; i < TICK_RATE; i++) world.tick(); // 1 s = 4 swings at 250 ms
    expect(player.materials[Material.Wood]).toBe(4);
    expect(player.xp).toBe(4 * RESOURCES[ResourceKind.Tree].xp);
  });

  it("bounces off ore that needs a better tool", () => {
    const world = new World({ animals: false });
    const { conn, player, received } = connect(world);
    const ore = firstOf(world, ResourceKind.IronOre);
    conn.input = { move: 0, aim: standNextTo(player, ore), buttons: Button.Attack };
    for (let i = 0; i < 10; i++) world.tick();
    expect(player.materials[Material.Iron]).toBe(0);
    expect(received.some((m) => m.type === ServerMsg.StaticHit && m.id === ore.id && m.blocked)).toBe(true);
  });

  it("pushes players out of rocks", () => {
    const world = new World({ animals: false });
    const { player } = connect(world);
    const rock = firstOf(world, ResourceKind.Stone);
    player.x = rock.x + 1;
    player.y = rock.y;
    world.tick();
    expect(Math.hypot(player.x - rock.x, player.y - rock.y)).toBeGreaterThanOrEqual(rock.radius + PLAYER_RADIUS - 0.01);
  });

  it("eats an apple: 10 food for 20 health", () => {
    const world = new World({ animals: false });
    const { conn, player } = connect(world);
    player.hp = 50;
    player.materials[Material.Food] = 15;
    conn.pendingSelect = ItemId.Apple;
    conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    expect(player.hp).toBe(70);
    expect(player.materials[Material.Food]).toBe(5);
    expect(player.held).toBe(HELD_WEAPON);
  });

  it("lets players punch each other to death, then resets them", () => {
    const world = new World({ animals: false });
    const a = connect(world, "attacker");
    const b = connect(world, "victim");
    a.player.x = b.player.x - PLAYER_RADIUS * 2 - 10;
    a.player.y = b.player.y;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    // 100 hp / 25 per punch = 4 punches, 6 ticks apart. Knockback pushes the
    // victim away, so keep them in reach.
    for (let i = 0; i < 60 && b.conn.player; i++) {
      b.player.x = a.player.x + PLAYER_RADIUS * 2 + 10;
      b.player.y = a.player.y;
      world.tick();
    }
    expect(b.conn.player).toBeNull();
    expect(a.player.kills).toBe(1);
    expect(b.received.some((m) => m.type === ServerMsg.Died && m.killer === "attacker")).toBe(true);
    expect(world.players.has(b.player.id)).toBe(false);
  });

  it("only sends static objects once, then removes them when out of view", () => {
    const world = new World({ animals: false });
    const { player, received } = connect(world);
    const adds = () => received.flatMap((m) => (m.type === ServerMsg.Snapshot ? m.staticAdds.map((s) => s.id) : []));
    const removes = () => received.flatMap((m) => (m.type === ServerMsg.Snapshot ? m.staticRemoves : []));
    world.tick();
    world.tick();
    const seen = adds();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen).size).toBe(seen.length); // no duplicates across ticks
    player.x = player.x < 7200 ? 13000 : 1000; // teleport far away
    world.tick();
    expect(new Set(removes())).toEqual(new Set(seen));
  });
});

describe("what a swing tells the clients", () => {
  /** The attacker's flags in the snapshot of its next swing, facing +x from a clear spot. */
  const swingFlags = (targetDx: number | null): number => {
    const world = new World();
    const a = connect(world, "a"), b = connect(world, "b");
    [a.player.x, a.player.y] = clearSpot(world);
    [b.player.x, b.player.y] = targetDx === null ? [a.player.x, a.player.y + 1200] : [a.player.x + targetDx, a.player.y];
    a.received.length = 0;
    a.conn.input = { move: 0, aim: 0, buttons: Button.Attack };
    world.tick();
    for (const m of a.received) if (m.type === ServerMsg.Snapshot) return m.players.find((p) => p.id === a.player.id)!.flags;
    throw new Error("no snapshot");
  };

  it("a swing that lands is a hit", () => {
    expect(swingFlags(80) & (PlayerFlag.Swing | PlayerFlag.SwingHit)).toBe(PlayerFlag.Swing | PlayerFlag.SwingHit);
  });

  it("a swing at nothing, or at somebody behind you, is a miss", () => {
    expect(swingFlags(null) & (PlayerFlag.Swing | PlayerFlag.SwingHit)).toBe(PlayerFlag.Swing);
    expect(swingFlags(-80) & (PlayerFlag.Swing | PlayerFlag.SwingHit)).toBe(PlayerFlag.Swing);
  });
});

describe("auto attack (E)", () => {
  it("keeps swinging with a weapon without the button held", () => {
    const world = new World({ animals: false });
    const { conn, player } = connect(world);
    const tree = firstOf(world, ResourceKind.Tree);
    conn.input = { move: 0, aim: standNextTo(player, tree), buttons: Button.AutoAttack };
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    expect(player.materials[Material.Wood]).toBe(4);
  });

  it("never eats or swings while holding food", () => {
    const world = new World({ animals: false });
    const { conn, player } = connect(world);
    const tree = firstOf(world, ResourceKind.Tree);
    player.hp = 50;
    player.materials[Material.Food] = 100;
    conn.pendingSelect = ItemId.Apple;
    conn.input = { move: 0, aim: standNextTo(player, tree), buttons: Button.AutoAttack };
    for (let i = 0; i < TICK_RATE; i++) world.tick();
    expect(player.hp).toBe(50);
    expect(player.materials[Material.Food]).toBe(100);
    expect(player.materials[Material.Wood]).toBe(0);
    expect(player.held).toBe(ItemId.Apple);
  });
});
